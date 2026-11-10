import { Injectable, computed, inject, signal } from '@angular/core';
import { ApiService } from '../nucleo/api.service';
import { PuntoNovedad, VERSIONES, VersionNovedades } from './novedades.datos';

/** Lo que responde GET /api/novedades */
export interface EstadoNovedades {
  /** La versión que corre (p. ej. 2.1.0) */
  version: string;
  /** La última cuyo aviso vio el usuario; null si nunca vio uno */
  versionVista: string | null;
}

/** Cuánto dura la etiqueta "Nuevo" del menú desde la fecha de la versión */
export const DIAS_ETIQUETA_NUEVO = 30;

/** Puntos que salen en el aviso "¿Qué hay de nuevo?" */
export const MAXIMO_EN_EL_AVISO = 6;

const CLAVE_RUTAS_VISTAS = 'novedades.rutas-vistas';

type Puede = (permiso?: string | null) => boolean;

/** "2.1.3" → "2.1": las correcciones no cambian las novedades */
export function versionMenor(version: string | null | undefined): string | null {
  const partes = /^v?(\d+)\.(\d+)/.exec(version ?? '');

  return partes ? `${partes[1]}.${partes[2]}` : null;
}

/** Las novedades de la versión que corre; sin versión reconocible (desarrollo), la más reciente */
/** "2.7.3" de "2.7.3", "v2.7.3" o "2.7.3-SNAPSHOT"; null si no hay versión */
export function versionExacta(version: string | null | undefined): string | null {
  const partes = /^v?(\d+\.\d+(?:\.\d+)?)/.exec(version ?? '');
  return partes ? partes[1] : null;
}

export function novedadesDe(version: string | null | undefined, versiones: VersionNovedades[] = VERSIONES): VersionNovedades | null {
  const menor = versionMenor(version);
  if (!menor) {
    return versiones[0] ?? null;
  }

  return versiones.find((v) => v.version === menor) ?? null;
}

/** Solo los puntos que el usuario puede usar según sus permisos */
export function puntosVisibles(puntos: PuntoNovedad[] | undefined, puede: Puede): PuntoNovedad[] {
  return (puntos ?? []).filter((punto) => puede(punto.permiso));
}

/** Una versión con solo lo que el usuario puede usar (secciones vacías quedan vacías) */
export function versionParaElUsuario(version: VersionNovedades, puede: Puede): VersionNovedades {
  return {
    ...version,
    nuevo: puntosVisibles(version.nuevo, puede),
    mejorado: puntosVisibles(version.mejorado, puede),
    corregido: puntosVisibles(version.corregido, puede),
    movido: puntosVisibles(version.movido, puede),
  };
}

/** Lo principal de la versión para el aviso: los puntos destacados que el usuario puede usar, hasta 6 */
export function puntosDelAviso(version: VersionNovedades, puede: Puede): PuntoNovedad[] {
  const secciones = [version.nuevo, version.mejorado, version.corregido, version.movido];

  return secciones
    .flatMap((puntos) => puntosVisibles(puntos, puede))
    .filter((punto) => punto.destacado)
    .slice(0, MAXIMO_EN_EL_AVISO);
}

/** El aviso sale si el usuario no vio esta versión (mayor.menor) y hay algo destacado para él */
export function debeMostrarAviso(estado: EstadoNovedades, puede: Puede, versiones: VersionNovedades[] = VERSIONES): boolean {
  const actual = versionMenor(estado.version);
  if (!actual || actual === versionMenor(estado.versionVista)) {
    return false;
  }
  const version = novedadesDe(estado.version, versiones);

  return !!version && puntosDelAviso(version, puede).length > 0;
}

/**
 * La etiqueta "Nuevo" junto a un ítem del menú: si la versión lo marca como nuevo, el usuario aún no
 * entró a esa pantalla (en este dispositivo) y no pasaron 30 días desde la fecha de la versión.
 */
export function llevaEtiquetaNuevo(ruta: string | undefined, version: VersionNovedades | null, rutasVistas: ReadonlySet<string>, ahora: Date = new Date()): boolean {
  if (!ruta || !version?.nuevasEnElMenu?.includes(ruta) || rutasVistas.has(ruta)) {
    return false;
  }
  const vence = new Date(`${version.fecha}T00:00:00`);
  vence.setDate(vence.getDate() + DIAS_ETIQUETA_NUEVO);

  return ahora < vence;
}

function leerRutasVistas(): Set<string> {
  try {
    const valor = JSON.parse(localStorage.getItem(CLAVE_RUTAS_VISTAS) ?? '[]');

    return new Set(Array.isArray(valor) ? valor.filter((ruta) => typeof ruta === 'string') : []);
  } catch {
    return new Set();
  }
}

/**
 * Versión de Nexus y novedades del usuario: si ya abrió las novedades de la versión (se guarda en la base, para
 * todos sus dispositivos) y la etiqueta "Nuevo" del menú (por dispositivo). Las novedades no salen solas en una
 * ventana: se ven al pulsar la versión en el menú.
 */
@Injectable({ providedIn: 'root' })
export class NovedadesService {
  private readonly api = inject(ApiService);

  private readonly estadoActual = signal<EstadoNovedades | null>(null);
  readonly estado = this.estadoActual.asReadonly();

  /** Las novedades de la versión que corre (mientras carga, la más reciente) */
  readonly actual = computed(() => novedadesDe(this.estadoActual()?.version ?? null));

  /** Para el pie del menú: "2.1" */
  readonly versionCorta = computed(() => versionMenor(this.estadoActual()?.version) ?? VERSIONES[0]?.version ?? '');

  /** La versión exacta que corre, para el pie del menú: "2.7.3" (sin "-SNAPSHOT" ni otros sufijos) */
  readonly versionCompleta = computed(() => versionExacta(this.estadoActual()?.version) ?? this.versionCorta());

  /** La versión que corre trae novedades que el usuario aún no abrió (un punto junto a la versión del menú) */
  readonly hayNovedadSinVer = computed(() => {
    const estado = this.estadoActual();
    return !!estado && !!versionMenor(estado.version) && versionMenor(estado.version) !== versionMenor(estado.versionVista);
  });

  /** Pantallas nuevas del menú a las que ya se entró en este dispositivo */
  readonly rutasVistas = signal<ReadonlySet<string>>(leerRutasVistas());

  async cargar(): Promise<EstadoNovedades | null> {
    try {
      const estado = await this.api.get<EstadoNovedades>('/api/novedades');
      this.estadoActual.set(estado);

      return estado;
    } catch {
      // Sin la versión no pasa nada: el aviso saldrá en la próxima visita
      return null;
    }
  }

  /** El usuario ya vio las novedades de esta versión: el aviso no vuelve a salir en ningún dispositivo */
  async marcarVista(): Promise<void> {
    const estado = this.estadoActual();
    if (estado) {
      this.estadoActual.set({ ...estado, versionVista: estado.version });
    }
    try {
      this.estadoActual.set(await this.api.put<EstadoNovedades>('/api/novedades/vista', {}));
    } catch {
      // Si falla, en esta visita ya no sale; en la próxima se vuelve a intentar
    }
  }

  /** Se entró a una pantalla nueva del menú: su etiqueta "Nuevo" desaparece */
  marcarRutaVista(ruta: string): void {
    if (this.rutasVistas().has(ruta) || !this.actual()?.nuevasEnElMenu?.includes(ruta)) {
      return;
    }
    const rutas = new Set(this.rutasVistas()).add(ruta);
    this.rutasVistas.set(rutas);
    try {
      localStorage.setItem(CLAVE_RUTAS_VISTAS, JSON.stringify([...rutas]));
    } catch {
      // Sin almacenamiento: la etiqueta vuelve en la próxima visita
    }
  }

  llevaEtiquetaNuevo(ruta: string | undefined): boolean {
    return llevaEtiquetaNuevo(ruta, this.actual(), this.rutasVistas());
  }
}
