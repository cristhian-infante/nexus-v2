import type { Checklist } from '../../actas/actas.modelo';

/** Tipos y textos de asignaciones (los mismos de v1) */

export interface FilaAsignacion {
  id: number;
  etiqueta: string | null;
  equipo: string | null;
  tipoActivo: string | null;
  persona: string | null;
  dni: string | null;
  fechaAsignacion: string;
  fechaDevolucion: string | null;
  tipoAsignacion: string | null;
  creadoPor: string | null;
  estadoActaEntrega: string | null;
}

export interface EquipoAsignable {
  id: number;
  etiqueta: string;
  descripcion: string | null;
  estado: string;
  tipoActivoId: number | null;
  nombrePc: string | null;
  nombreUsuarioPc: string | null;
  checklistSugerido: Checklist;
  /** La de su tipo de activo: decide qué se pide al asignarlo */
  categoria: CategoriaActivo;
  /** Móvil o conectividad: se ofrece una línea */
  admiteLinea: boolean;
  /** Nunca se asignó: se sugiere entregarlo como nuevo */
  nuevo: boolean;
  /** Reservado para alguien: al elegir el equipo, esa persona queda elegida (se puede cambiar) */
  reservadoPara?: { personaId: number; nombre: string | null; documento: string | null } | null;
  /** El precio de reposición de su modelo: se propone al asignar (la asignación guarda su copia) */
  precioModelo: PrecioDelModelo | null;
}

/** Precio de reposición de un modelo, con cuándo se revisó y si ya pasó el año para revisarlo */
export interface PrecioDelModelo {
  precio: number;
  moneda: 'PEN' | 'USD';
  actualizadoEn: string | null;
  porRevisar: boolean;
}

/** El precio de reposición escrito en el formulario de asignar */
export interface PrecioEscrito {
  precio: number | null;
  moneda: string;
}

/** ¿Lo escrito es el precio del modelo? */
export function esPrecioDelModelo(escrito: PrecioEscrito, modelo: PrecioDelModelo | null): boolean {
  return modelo !== null && escrito.precio === modelo.precio && escrito.moneda === modelo.moneda;
}

/**
 * Al elegir otro equipo, el precio que va en el formulario: el de su modelo si no se escribió otro a mano (vacío o
 * igual al que se propuso antes); si se escribió otro, se respeta.
 */
export function precioAlElegirEquipo(
  escrito: PrecioEscrito,
  propuestoAntes: PrecioDelModelo | null,
  delNuevoEquipo: PrecioDelModelo | null,
): PrecioEscrito {
  const sinTocar = escrito.precio === null || esPrecioDelModelo(escrito, propuestoAntes);

  return sinTocar
    ? { precio: delNuevoEquipo?.precio ?? null, moneda: delNuevoEquipo?.moneda ?? 'PEN' }
    : escrito;
}

/** Qué se pide al asignar un equipo del tipo (nombre del PC y checklist en cómputo; línea en móvil y conectividad) */
export type CategoriaActivo = 'COMPUTO' | 'MOVIL' | 'CONECTIVIDAD' | 'PERIFERICO';

export const CATEGORIAS_ACTIVO: Record<CategoriaActivo, { nombre: string; detalle: string }> = {
  COMPUTO: {
    nombre: 'Cómputo',
    detalle: 'Laptop, PC, servidor: nombre y usuario del PC y checklist de configuración',
  },
  MOVIL: {
    nombre: 'Móvil',
    detalle: 'Celular, tablet: se le asigna una línea y su checklist de configuración',
  },
  CONECTIVIDAD: { nombre: 'Conectividad', detalle: 'Módem: se le asigna una línea' },
  PERIFERICO: {
    nombre: 'Periférico',
    detalle: 'Monitor, impresora, accesorio: solo los datos de la asignación',
  },
};

export const CONDICIONES_EQUIPO: Record<'NUEVO' | 'USADO', string> = {
  NUEVO: 'Nuevo',
  USADO: 'Usado',
};

export type { Checklist };

export const TIPOS_ASIGNACION: Record<string, string> = {
  ASIGNACION_DIRECTA: 'Asignación directa',
  PRESTAMO_TEMPORAL: 'Préstamo temporal',
  CAMBIO_EQUIPO: 'Cambio de equipo',
  VENTA: 'Venta',
};

export const MOTIVOS_DEVOLUCION: Record<string, string> = {
  AVERIA: 'Avería',
  CESE: 'Cese',
  ACTUALIZACION: 'Actualización de equipo',
  PRESTAMO: 'Fin de préstamo',
  OTRO: 'Otro',
};

export const ESTADOS_FISICOS: Record<string, string> = {
  BUENO: 'Bueno',
  REGULAR: 'Regular',
  DAÑADO: 'Dañado',
};

export const ESTADOS_ACTA: Record<string, { nombre: string; clase: string }> = {
  PENDIENTE: {
    nombre: 'Pendiente de firma',
    clase: 'bg-amber-100 text-amber-800 dark:bg-amber-950 dark:text-amber-300',
  },
  APROBADO: {
    nombre: 'Firmada',
    clase: 'bg-emerald-100 text-emerald-800 dark:bg-emerald-950 dark:text-emerald-300',
  },
  RECHAZADO: {
    nombre: 'Rechazada',
    clase: 'bg-red-100 text-red-800 dark:bg-red-950 dark:text-red-300',
  },
  EN_REVISION: {
    nombre: 'En papel · por revisar',
    clase: 'bg-violet-100 text-violet-800 dark:bg-violet-950 dark:text-violet-300',
  },
  SIN_FIRMA: {
    nombre: 'Cerrada sin firma',
    clase: 'bg-zinc-200 text-zinc-700 dark:bg-zinc-800 dark:text-zinc-300',
  },
  ANULADO: {
    nombre: 'Anulada',
    clase: 'bg-slate-200 text-slate-700 dark:bg-slate-800 dark:text-slate-300',
  },
};

/** Para enviar "datos" como parte JSON de un multipart */
export function parteJson(valor: unknown): Blob {
  return new Blob([JSON.stringify(valor)], { type: 'application/json' });
}

/** "2026-10-23T09:30" (datetime-local) con la hora actual de Lima */
export function ahoraLocal(): string {
  const ahora = new Date();
  const dos = (n: number) => String(n).padStart(2, '0');

  return `${ahora.getFullYear()}-${dos(ahora.getMonth() + 1)}-${dos(ahora.getDate())}T${dos(ahora.getHours())}:${dos(ahora.getMinutes())}`;
}
