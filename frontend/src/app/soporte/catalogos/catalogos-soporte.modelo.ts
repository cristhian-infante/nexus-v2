import { WritableSignal } from '@angular/core';
import {
  lucideAppWindow,
  lucideDatabase,
  lucideEllipsis,
  lucideGlobe,
  lucideHardDrive,
  lucideKeyRound,
  lucideLaptop,
  lucideMail,
  lucideMonitor,
  lucidePhone,
  lucidePrinter,
  lucideShield,
  lucideSmartphone,
  lucideTag,
  lucideWifi,
} from '@ng-icons/lucide';
import { ErrorApi } from '../../nucleo/api.service';
import { avisos } from '../../nucleo/avisos';

/** Ruta de la API de catálogos de la mesa de ayuda */
export const API_CATALOGOS = '/api/soporte/catalogos';

export interface Opcion {
  value: string;
  label: string;
}

export interface Categoria {
  id: number;
  nombre: string;
  descripcion: string | null;
  grupo: 'soporte' | 'apps';
  grupoEtiqueta: string;
  pregunta: 'modulo_siga' | 'aplicacion' | null;
  preguntaEtiqueta: string | null;
  prioridadDefecto: string;
  prioridadEtiqueta: string;
  icono: string;
  orden: number;
  estado: boolean;
  ticketsCount: number;
}

/** Técnico que recibe los tickets de una aplicación o de un módulo de SIGA */
export interface Responsable {
  id: number;
  nombre: string;
}

export interface Modulo {
  id: number;
  nombre: string;
  estado: boolean;
  ticketsCount: number;
  responsables: Responsable[];
}

/** Programa de acceso remoto (AnyDesk, RustDesk…); la clave es lo que se guarda en los equipos */
export interface Herramienta {
  id: number;
  clave: string;
  nombre: string;
  orden: number;
  estado: boolean;
  equiposCount: number;
  /** Dirección de su ícono (/api/...?v=...), o null si no tiene */
  icono: string | null;
}

export interface Aplicacion {
  id: number;
  nombre: string;
  descripcion: string | null;
  plataforma: 'web' | 'movil' | 'ambas';
  responsables: Responsable[];
  orden: number;
  estado: boolean;
  ticketsCount: number;
}

export interface Zona {
  id: number;
  nombre: string;
  sedesCount: number;
}

export interface SedeZona {
  id: number;
  nombre: string;
  zonaId: number | null;
}

export interface TecnicoCobertura {
  id: number;
  nombre: string;
  email: string | null;
  /** false = aún no tiene cobertura: no recibe tickets automáticos */
  configurado: boolean;
  disponible: boolean;
  zonas: number[];
  categorias: number[];
  carga: number;
}

export interface Sla {
  prioridad: string;
  etiqueta: string;
  horasRespuesta: number | null;
  horasResolucion: number | null;
}

export interface OpcionesCatalogo {
  grupos: Opcion[];
  preguntas: Opcion[];
  prioridades: Opcion[];
  iconos: string[];
  plataformas: Opcion[];
  responsables: Opcion[];
}

export interface CatalogosDatos {
  categorias: Categoria[];
  modulos: Modulo[];
  aplicaciones: Aplicacion[];
  zonas: Zona[];
  sedes: SedeZona[];
  tecnicos: TecnicoCobertura[];
  slas: Sla[];
  opciones: OpcionesCatalogo;
  herramientas: Herramienta[];
}

/** Íconos de lucide que puede tener una categoría (los mismos 15 de v1), por su nombre en la base. */
export const ICONOS_CATEGORIA: Record<string, string> = {
  laptop: 'lucideLaptop',
  monitor: 'lucideMonitor',
  printer: 'lucidePrinter',
  smartphone: 'lucideSmartphone',
  phone: 'lucidePhone',
  wifi: 'lucideWifi',
  globe: 'lucideGlobe',
  mail: 'lucideMail',
  'app-window': 'lucideAppWindow',
  database: 'lucideDatabase',
  'hard-drive': 'lucideHardDrive',
  'key-round': 'lucideKeyRound',
  shield: 'lucideShield',
  tag: 'lucideTag',
  ellipsis: 'lucideEllipsis',
};

/** Para provideIcons() de los componentes que muestran íconos de categoría */
export const ICONOS_LUCIDE = {
  lucideLaptop,
  lucideMonitor,
  lucidePrinter,
  lucideSmartphone,
  lucidePhone,
  lucideWifi,
  lucideGlobe,
  lucideMail,
  lucideAppWindow,
  lucideDatabase,
  lucideHardDrive,
  lucideKeyRound,
  lucideShield,
  lucideTag,
  lucideEllipsis,
};

/**
 * Ejecuta una acción de la API y muestra su mensaje (el toast de v1). Con 422 deja los errores
 * por campo en `errores` (si se indica) o los muestra como aviso. Devuelve true si salió bien.
 */
export async function ejecutarAccion(accion: () => Promise<{ message?: string } | void>, errores?: WritableSignal<Record<string, string>>): Promise<boolean> {
  errores?.set({});
  try {
    const respuesta = await accion();
    if (respuesta && respuesta.message) {
      avisos.exito(respuesta.message);
    }

    return true;
  } catch (error) {
    const errorApi = ErrorApi.desde(error);
    if (errorApi.estado === 422 && errores && Object.keys(errorApi.errores).some((campo) => campo !== 'eliminar')) {
      errores.set(errorApi.errores);
    } else {
      avisos.error(errorApi);
    }

    return false;
  }
}

/** "30" → "= 1 día 6 h", para leer las horas de un vistazo. */
export function horasLegibles(horas: number | null): string {
  if (!horas) {
    return '';
  }
  const dias = Math.floor(horas / 24);
  const resto = horas % 24;
  if (!dias) {
    return '';
  }

  return `= ${dias} ${dias === 1 ? 'día' : 'días'}${resto ? ` ${resto} h` : ''}`;
}
