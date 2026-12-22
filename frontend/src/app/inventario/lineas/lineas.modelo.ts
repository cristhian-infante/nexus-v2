/** Tipos y textos de las líneas móviles */

export type EstadoLinea = 'DISPONIBLE' | 'ASIGNADA' | 'RESERVADA' | 'POR_TRASLADAR' | 'SUSPENDIDA' | 'BAJA';

export const ESTADOS_LINEA: Record<EstadoLinea, { nombre: string; clase: string }> = {
  DISPONIBLE: { nombre: 'Disponible', clase: 'bg-emerald-100 text-emerald-800 dark:bg-emerald-950 dark:text-emerald-300' },
  ASIGNADA: { nombre: 'Asignada', clase: 'bg-sky-100 text-sky-800 dark:bg-sky-950 dark:text-sky-300' },
  RESERVADA: { nombre: 'Reservada', clase: 'bg-violet-100 text-violet-800 dark:bg-violet-950 dark:text-violet-300' },
  POR_TRASLADAR: { nombre: 'Por trasladar', clase: 'bg-amber-100 text-amber-800 dark:bg-amber-950 dark:text-amber-300' },
  SUSPENDIDA: { nombre: 'Suspendida', clase: 'bg-zinc-200 text-zinc-700 dark:bg-zinc-800 dark:text-zinc-300' },
  BAJA: { nombre: 'De baja', clase: 'bg-red-100 text-red-800 dark:bg-red-950 dark:text-red-300' },
};

/** Los que se ponen a mano (ASIGNADA es asignándola) */
export const ESTADOS_MANUALES: EstadoLinea[] = ['DISPONIBLE', 'POR_TRASLADAR', 'SUSPENDIDA', 'BAJA'];

export const MOTIVOS_DEVOLUCION_LINEA: Record<string, string> = {
  CESE: 'Cese',
  CAMBIO_DE_LINEA: 'Cambio de línea',
  TRASLADO: 'Traslado a otra empresa',
  PORTABILIDAD: 'Portabilidad',
  OTRO: 'Otro',
  // Los que pone el sistema
  DEVOLUCION_EQUIPO: 'Devolvió el equipo',
  CAMBIO_DE_EQUIPO: 'Pasó a otro equipo',
  FORZADA: 'Asignada a otra persona (forzado)',
};

export interface Linea {
  id: number;
  numero: string;
  operadorId: number;
  operador: string;
  /** El logo del operador (Claro, Entel…); null si no tiene */
  operadorLogoUrl: string | null;
  planId: number;
  plan: string;
  /** Lo que paga al mes (con descuento si aplica) */
  cargo: number;
  moneda: 'PEN' | 'USD';
  aplicaDescuento: boolean;
  empresaId: number | null;
  empresa: string | null;
  estado: EstadoLinea;
  contratoId: number | null;
  contrato: string | null;
  venceContrato: string | null;
  equipoId: number | null;
  equipo: string | null;
  personaId: number | null;
  persona: string | null;
  personaDocumento: string | null;
  iccid: string | null;
  fechaActivacion: string | null;
  observaciones: string | null;
  actualizadoEn: string | null;
}

export interface HistorialLinea {
  id: number;
  personaId: number | null;
  persona: string;
  personaDocumento: string | null;
  equipoId: number | null;
  equipo: string | null;
  asignacionId: number | null;
  fechaAsignacion: string;
  fechaDevolucion: string | null;
  entregadoPor: string | null;
  recibidoPor: string | null;
  motivoDevolucion: string | null;
  forzada: boolean;
  motivoForzada: string | null;
  observaciones: string | null;
}

/**
 * Una línea en el buscador de "Asignar". situacion: LIBRE, EN_OTRO_EQUIPO (el chip está en otro equipo: se
 * mueve), ASIGNADA (la tiene otra persona: solo forzando) o NO_DISPONIBLE.
 */
export interface OpcionLinea {
  id: number;
  numero: string;
  operador: string;
  plan: string;
  cargo: number;
  moneda: 'PEN' | 'USD';
  estado: EstadoLinea;
  situacion: 'LIBRE' | 'EN_OTRO_EQUIPO' | 'ASIGNADA' | 'NO_DISPONIBLE';
  equipoId: number | null;
  equipo: string | null;
  equipoEstado: string | null;
  personaId: number | null;
  persona: string | null;
  personaDesde: string | null;
}

/** Una línea elegida para entregar con el equipo (o sola) */
export interface LineaElegida {
  opcion: OpcionLinea;
  forzar: boolean;
  motivoForzar: string;
}

/** "987 654 321" */
export function numeroLegible(numero: string | null | undefined): string {
  return numero && /^\d{9}$/.test(numero) ? `${numero.slice(0, 3)} ${numero.slice(3, 6)} ${numero.slice(6)}` : (numero ?? '');
}

/** Máximo de líneas por equipo (doble SIM) */
export const MAXIMO_LINEAS_POR_EQUIPO = 2;
