/** Tipos y textos del módulo de mantenimientos (contrato de /api/inventario/mantenimientos). */

export const API_MANTENIMIENTOS = '/api/inventario/mantenimientos';

export type EstadoProgramacion = 'PROGRAMADA' | 'EN_CURSO' | 'COMPLETADA' | 'CANCELADA';
export type EstadoInforme = 'PENDIENTE' | 'POR_FIRMAR' | 'FIRMADO' | 'RECHAZADO' | 'SIN_FIRMA' | 'CANCELADO';

export interface FilaProgramacion {
  id: number;
  codigo: string;
  nombre: string;
  tipo: string;
  fechaInicio: string;
  fechaFin: string;
  tecnico: string | null;
  tecnicoId: number | null;
  estado: EstadoProgramacion;
  equipos: number;
  terminados: number;
  porFirmar: number;
}

export interface OpcionesMantenimiento {
  tecnicos: { id: number; nombre: string }[];
  tipos: { valor: string; nombre: string }[];
  tareas: { clave: string; nombre: string }[];
}

export interface ItemProgramacion {
  mantenimientoId: number;
  equipoId: number;
  etiqueta: string;
  descripcion: string | null;
  sede: string | null;
  persona: string | null;
  fecha: string;
  estado: EstadoInforme;
  codigoInforme: string | null;
}

export interface DetalleProgramacion {
  id: number;
  codigo: string;
  nombre: string;
  tipo: string;
  fechaInicio: string;
  fechaFin: string;
  tecnicoId: number | null;
  tecnico: string | null;
  mensaje: string | null;
  estado: EstadoProgramacion;
  motivoCancelacion: string | null;
  creadoPor: string | null;
  creadoEn: string | null;
  puedeEditar: boolean;
  puedeAtender: boolean;
  equipos: ItemProgramacion[];
}

export interface GuardarProgramacion {
  nombre: string;
  tipo: string;
  fechaInicio: string;
  fechaFin: string;
  tecnicoId: number | null;
  mensaje: string;
  equipos: { equipoId: number; fecha: string }[];
}

export interface EvidenciaInforme {
  id: number;
  categoria: string;
  notas: string | null;
}

export interface DetalleInforme {
  id: number;
  codigo: string | null;
  programacionId: number;
  programacion: string;
  estado: EstadoInforme;
  tipo: string;
  fechaProgramada: string;
  fechaMantenimiento: string | null;
  equipo: { id: number; etiqueta: string; descripcion: string | null; numeroSerie: string | null; sede: string | null; empresa: string | null };
  cliente: { personaId: number; nombre: string; dni: string | null; cargo: string | null } | null;
  tecnicoId: number | null;
  tecnico: string | null;
  tareas: Record<string, boolean>;
  descripcion: string | null;
  accionesRealizadas: string | null;
  repuestosUtilizados: string | null;
  proximoMantenimiento: string | null;
  observacionesCliente: string | null;
  motivoRechazo: string | null;
  enviadoEn: string | null;
  firmadoEn: string | null;
  evidencias: EvidenciaInforme[];
  firmaTecnico: boolean;
  firmaCliente: boolean;
  puedeEditar: boolean;
  puedeFirmar: boolean;
}

export interface MiMantenimiento {
  id: number;
  codigo: string | null;
  programacion: string;
  etiqueta: string;
  descripcion: string | null;
  fechaProgramada: string;
  estado: EstadoInforme;
  tecnico: string | null;
}

/** Una fila del historial de mantenimientos en la ficha del equipo */
export interface MantenimientoDelEquipo {
  id: number;
  codigo: string | null;
  tipo: string;
  fecha: string;
  tecnico: string | null;
  estado: EstadoInforme;
  programacion: string;
}

export const TIPOS_MANTENIMIENTO: Record<string, string> = {
  PREVENTIVO: 'Preventivo',
  CORRECTIVO: 'Correctivo',
  PREDICTIVO: 'Predictivo',
};

export const ESTADOS_PROGRAMACION: Record<EstadoProgramacion, { nombre: string; clase: string }> = {
  PROGRAMADA: { nombre: 'Programada', clase: 'bg-blue-100 text-blue-800 dark:bg-blue-950 dark:text-blue-300' },
  EN_CURSO: { nombre: 'En curso', clase: 'bg-amber-100 text-amber-800 dark:bg-amber-950 dark:text-amber-300' },
  COMPLETADA: { nombre: 'Completada', clase: 'bg-emerald-100 text-emerald-800 dark:bg-emerald-950 dark:text-emerald-300' },
  CANCELADA: { nombre: 'Cancelada', clase: 'bg-red-100 text-red-800 dark:bg-red-950 dark:text-red-300' },
};

export const ESTADOS_INFORME: Record<EstadoInforme, { nombre: string; clase: string }> = {
  PENDIENTE: { nombre: 'Pendiente', clase: 'bg-zinc-200 text-zinc-700 dark:bg-zinc-800 dark:text-zinc-300' },
  POR_FIRMAR: { nombre: 'Por firmar', clase: 'bg-amber-100 text-amber-800 dark:bg-amber-950 dark:text-amber-300' },
  FIRMADO: { nombre: 'Firmado', clase: 'bg-emerald-100 text-emerald-800 dark:bg-emerald-950 dark:text-emerald-300' },
  RECHAZADO: { nombre: 'Rechazado', clase: 'bg-red-100 text-red-800 dark:bg-red-950 dark:text-red-300' },
  SIN_FIRMA: { nombre: 'Cerrado sin firma', clase: 'bg-sky-100 text-sky-800 dark:bg-sky-950 dark:text-sky-300' },
  CANCELADO: { nombre: 'Cancelado', clase: 'bg-zinc-100 text-zinc-500 line-through dark:bg-zinc-900 dark:text-zinc-500' },
};

/** El informe ya se envió al menos una vez (tiene código y PDF) */
export function fueEnviado(estado: EstadoInforme): boolean {
  return estado === 'POR_FIRMAR' || estado === 'FIRMADO' || estado === 'RECHAZADO' || estado === 'SIN_FIRMA';
}

/** La programación ya no se puede editar ni cancelar */
export function programacionCerrada(estado: EstadoProgramacion): boolean {
  return estado === 'CANCELADA' || estado === 'COMPLETADA';
}

/**
 * Fecha de un equipo dentro del periodo: vacía o antes del inicio pasa al inicio; después del fin, al
 * fin. Sin fechas del periodo se deja como está.
 */
export function ajustarAlRango(fecha: string, inicio: string, fin: string): string {
  if (!fecha) {
    return inicio;
  }
  if (inicio && fecha < inicio) {
    return inicio;
  }
  if (fin && fecha > fin) {
    return fin;
  }

  return fecha;
}

/** Avance de una programación según los estados de sus equipos */
export function resumenAvance(estados: EstadoInforme[]): { total: number; terminados: number; porFirmar: number; porcentaje: number } {
  const total = estados.filter((estado) => estado !== 'CANCELADO').length;
  const terminados = estados.filter((estado) => estado === 'FIRMADO' || estado === 'SIN_FIRMA').length;
  const porFirmar = estados.filter((estado) => estado === 'POR_FIRMAR').length;

  return { total, terminados, porFirmar, porcentaje: porcentaje(terminados, total) };
}

/** Porcentaje entero (0 si no hay total) */
export function porcentaje(parte: number, total: number): number {
  return total > 0 ? Math.round((parte / total) * 100) : 0;
}

/** "limpieza_interna" → "Limpieza interna" (si no llegó el nombre de una tarea) */
export function nombreDeClave(clave: string): string {
  const texto = clave.replace(/[_-]+/g, ' ').toLowerCase().trim();

  return texto.charAt(0).toUpperCase() + texto.slice(1);
}
