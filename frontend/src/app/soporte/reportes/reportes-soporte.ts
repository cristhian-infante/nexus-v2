import { Component, OnInit, computed, inject, signal } from '@angular/core';
import { HlmButtonImports } from '@spartan-ng/helm/button';
import { HlmInputImports } from '@spartan-ng/helm/input';
import { HlmTableImports } from '@spartan-ng/helm/table';
import { ApiService } from '../../nucleo/api.service';
import { avisos } from '../../nucleo/avisos';
import { CONFIGURACION } from '../../nucleo/configuracion';
import { BarraPorcentaje, BarrasHorizontales, PuntoSerie, SerieTickets, duracion } from './graficos';
import { SelectorBuscable } from '../../compartido/selector-buscable';

const API = '/api/soporte/reportes';

interface Kpis {
  creados: number;
  resueltos: number;
  abiertos: number;
  vencidos: number;
  sinAsignar: number;
  cumplimientoResolucion: number | null;
  cumplimientoRespuesta: number | null;
  promPrimeraRespuestaMin: number | null;
  promResolucionMin: number | null;
  reabiertos: number;
  cerradosSilencio: number;
}

interface Conteo {
  nombre: string;
  total: number;
}

interface PorTecnico {
  id: number;
  nombre: string;
  asignados: number;
  resueltos: number;
  abiertos: number;
  cumplimiento: number | null;
  promResolucionMin: number | null;
}

interface Reporte {
  periodo: { desde: string; hasta: string };
  kpis: Kpis;
  serie: { agrupacion: 'dia' | 'semana'; puntos: PuntoSerie[] };
  porCategoria: Conteo[];
  porPrioridad: (Conteo & { prioridad: string })[];
  porZona: Conteo[];
  porTecnico: PorTecnico[];
  solicitudes: {
    creadas: number;
    completadas: number;
    rechazadas: number;
    porAprobar: number;
    porAtender: number;
    promAprobacionMin: number | null;
    promAtencionMin: number | null;
    porBloque: Conteo[];
    /** Cuánto tarda cada paso del recorrido, en horas de oficina */
    porPaso: { paso: string; veces: number; horasPromedio: number | null }[];
    /** Quién aprueba, cuánto tarda y cuántas tiene pendientes hoy */
    aprobadores: { nombre: string; aprobadas: number; horasPromedio: number | null; pendientes: number; diasMasAntigua: number | null }[];
  };
}

interface Filtros {
  desde: string;
  hasta: string;
  grupo: string | null;
}

interface Respuesta {
  reporte: Reporte;
  filtros: Filtros;
  grupos: { value: string; label: string }[];
}

type Tono = 'neutro' | 'bien' | 'alerta' | 'mal';

/** Fecha local en formato YYYY-MM-DD */
function iso(fecha: Date): string {
  return `${fecha.getFullYear()}-${String(fecha.getMonth() + 1).padStart(2, '0')}-${String(fecha.getDate()).padStart(2, '0')}`;
}

/** Rangos rápidos, como v1 */
function rango(clave: string): { desde: string; hasta: string } {
  const hoy = new Date();
  const hace = (dias: number) => new Date(hoy.getFullYear(), hoy.getMonth(), hoy.getDate() - dias);

  switch (clave) {
    case '7':
      return { desde: iso(hace(6)), hasta: iso(hoy) };
    case '90':
      return { desde: iso(hace(89)), hasta: iso(hoy) };
    case 'mes':
      return { desde: iso(new Date(hoy.getFullYear(), hoy.getMonth(), 1)), hasta: iso(hoy) };
    case 'mes_anterior':
      return { desde: iso(new Date(hoy.getFullYear(), hoy.getMonth() - 1, 1)), hasta: iso(new Date(hoy.getFullYear(), hoy.getMonth(), 0)) };
    default:
      return { desde: iso(hace(29)), hasta: iso(hoy) };
  }
}

/** Reportes de la mesa de ayuda (soporte.reportes.ver): cuánto se pide, cuánto se resuelve y si se atiende a tiempo. */
@Component({
  selector: 'nx-reportes-soporte',
  imports: [SelectorBuscable, HlmButtonImports, HlmInputImports, HlmTableImports, SerieTickets, BarrasHorizontales, BarraPorcentaje],
  templateUrl: './reportes-soporte.html',
})
export class ReportesSoporte implements OnInit {
  private readonly http = inject(ApiService);
  private readonly apiUrl = inject(CONFIGURACION).apiUrl;

  readonly respuesta = signal<Respuesta | null>(null);
  readonly cargando = signal(false);
  readonly desde = signal('');
  readonly hasta = signal('');
  readonly duracion = duracion;

  readonly rangos = [
    { clave: '7', texto: '7 días' },
    { clave: '30', texto: '30 días' },
    { clave: '90', texto: '90 días' },
    { clave: 'mes', texto: 'Este mes' },
    { clave: 'mes_anterior', texto: 'Mes anterior' },
  ].map((r) => ({ ...r, ...rango(r.clave) }));

  /** Descarga directa (GET con la sesión) con los filtros aplicados */
  readonly urlExcel = computed(() => {
    const filtros = this.respuesta()?.filtros;
    const parametros = new URLSearchParams(
      Object.entries(filtros ?? {}).filter((par): par is [string, string] => typeof par[1] === 'string' && par[1] !== ''),
    ).toString();

    return `${this.apiUrl}${API}/excel${parametros ? '?' + parametros : ''}`;
  });

  readonly maxResueltos = computed(() => Math.max(1, ...(this.respuesta()?.reporte.porTecnico ?? []).map((t) => t.resueltos)));

  ngOnInit(): void {
    this.aplicar({});
  }

  async aplicar(cambios: Partial<Filtros>): Promise<void> {
    const actuales = this.respuesta()?.filtros;
    const filtros = { desde: actuales?.desde ?? null, hasta: actuales?.hasta ?? null, grupo: actuales?.grupo ?? null, ...cambios };

    this.cargando.set(true);
    try {
      const respuesta = await this.http.get<Respuesta>(API, filtros);
      this.respuesta.set(respuesta);
      this.desde.set(respuesta.filtros.desde);
      this.hasta.set(respuesta.filtros.hasta);
    } catch (error) {
      avisos.error(error);
    } finally {
      this.cargando.set(false);
    }
  }

  cambiarFecha(campo: 'desde' | 'hasta', valor: string): void {
    const filtros = this.respuesta()?.filtros;
    if (valor && filtros && valor !== filtros[campo]) {
      this.aplicar({ [campo]: valor });
    }
  }

  porcentaje(valor: number | null): string {
    return valor === null ? '—' : `${valor} %`;
  }

  tonoPorcentaje(valor: number | null): Tono {
    return valor === null ? 'neutro' : valor >= 90 ? 'bien' : valor >= 70 ? 'alerta' : 'mal';
  }

  colorTono(tono: Tono): string {
    return { neutro: 'text-foreground', bien: 'text-emerald-600 dark:text-emerald-400', alerta: 'text-amber-600 dark:text-amber-400', mal: 'text-red-600 dark:text-red-400' }[
      tono
    ];
  }

  /** Tarjetas de indicadores de tickets */
  readonly tarjetas = computed(() => {
    const k = this.respuesta()?.reporte.kpis;
    if (!k) {
      return [];
    }

    return [
      { titulo: 'Creados', valor: String(k.creados), detalle: null, tono: 'neutro' as Tono },
      { titulo: 'Resueltos', valor: String(k.resueltos), detalle: null, tono: 'neutro' as Tono },
      { titulo: 'Resueltos a tiempo', valor: this.porcentaje(k.cumplimientoResolucion), detalle: null, tono: this.tonoPorcentaje(k.cumplimientoResolucion) },
      {
        titulo: 'Primera respuesta',
        valor: duracion(k.promPrimeraRespuestaMin),
        detalle: k.cumplimientoRespuesta === null ? 'promedio' : `promedio · ${k.cumplimientoRespuesta} % a tiempo`,
        tono: 'neutro' as Tono,
      },
      { titulo: 'Resolución promedio', valor: duracion(k.promResolucionMin), detalle: 'sin tiempo en pausa', tono: 'neutro' as Tono },
      { titulo: 'En atención hoy', valor: String(k.abiertos), detalle: `${k.sinAsignar} sin asignar`, tono: (k.sinAsignar ? 'alerta' : 'neutro') as Tono },
      { titulo: 'Vencidos hoy', valor: String(k.vencidos), detalle: null, tono: (k.vencidos ? 'mal' : 'bien') as Tono },
      { titulo: 'Reabiertos', valor: String(k.reabiertos), detalle: `${k.cerradosSilencio} cerrados sin confirmar`, tono: (k.reabiertos ? 'alerta' : 'neutro') as Tono },
    ];
  });

  /** El paso más lento del período (para resaltarlo) */
  readonly pasoMasLento = computed(() => {
    const pasos = this.respuesta()?.reporte.solicitudes.porPaso ?? [];
    return pasos.reduce<number>((maximo, p) => Math.max(maximo, p.horasPromedio ?? 0), 0);
  });

  /** "4,5 h"; desde 10 h de oficina, en días: "1,5 días" */
  horasDeOficina(horas: number | null): string {
    if (horas === null) {
      return '—';
    }
    if (horas >= 10) {
      const dias = horas / 10;
      return `${dias.toLocaleString('es-PE', { maximumFractionDigits: 1 })} ${dias === 1 ? 'día' : 'días'}`;
    }
    return `${horas.toLocaleString('es-PE', { maximumFractionDigits: 1 })} h`;
  }

  anchoPaso(horas: number | null): number {
    return horas ? Math.max(2, (horas / Math.max(1, this.pasoMasLento())) * 85) : 0;
  }

  /** Tarjetas del bloque de solicitudes */
  readonly tarjetasSolicitudes = computed(() => {
    const s = this.respuesta()?.reporte.solicitudes;
    if (!s) {
      return [];
    }

    return [
      { titulo: 'Solicitudes creadas', valor: String(s.creadas), detalle: null, tono: 'neutro' as Tono },
      { titulo: 'Completadas', valor: String(s.completadas), detalle: null, tono: 'neutro' as Tono },
      { titulo: 'Rechazadas', valor: String(s.rechazadas), detalle: null, tono: 'neutro' as Tono },
      { titulo: 'Esperan aprobación hoy', valor: String(s.porAprobar), detalle: null, tono: (s.porAprobar ? 'alerta' : 'neutro') as Tono },
      { titulo: 'Aprobación promedio', valor: duracion(s.promAprobacionMin), detalle: 'del envío a la aprobación final · tiempo corrido', tono: 'neutro' as Tono },
      { titulo: 'Atención de TI promedio', valor: duracion(s.promAtencionMin), detalle: `tiempo corrido · ${s.porAtender} por atender hoy`, tono: 'neutro' as Tono },
    ];
  });

  anchoResueltos(resueltos: number): number {
    return Math.max(2, (resueltos / this.maxResueltos()) * 80);
  }
}
