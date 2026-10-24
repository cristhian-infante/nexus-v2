/** Tipos y textos de vacaciones (los mismos de v1) */

export interface FilaVacacion {
  id: number;
  codigo: string;
  estado: string;
  estadoEtiqueta: string;
  userId: number;
  colaborador: string;
  documento: string | null;
  fechaInicio: string;
  fechaFin: string;
  dias: number;
  observaciones: string | null;
  tieneFormato: boolean;
  firmado: boolean;
  registradoPor: string | null;
}

export const API_VACACIONES = '/api/operaciones/vacaciones';

export const CLASES_ESTADO: Record<string, string> = {
  creado: 'bg-zinc-200 text-zinc-700 dark:bg-zinc-800 dark:text-zinc-300',
  por_revisar: 'bg-amber-100 text-amber-800 dark:bg-amber-950 dark:text-amber-300',
  pendiente: 'bg-blue-100 text-blue-800 dark:bg-blue-950 dark:text-blue-300',
  gozando: 'bg-emerald-100 text-emerald-800 dark:bg-emerald-950 dark:text-emerald-300',
  gozado: 'bg-emerald-50 text-emerald-700 dark:bg-emerald-950/50 dark:text-emerald-400',
  liquidado: 'bg-violet-100 text-violet-800 dark:bg-violet-950 dark:text-violet-300',
  anulado: 'bg-red-100 text-red-800 dark:bg-red-950 dark:text-red-300',
  negras: 'bg-zinc-800 text-white dark:bg-zinc-200 dark:text-zinc-900',
};

export const ESTADOS_VACACION: Record<string, string> = {
  creado: 'Creado',
  por_revisar: 'Por revisar',
  pendiente: 'Pendiente',
  gozando: 'Gozando',
  gozado: 'Gozado',
  liquidado: 'Liquidado',
  anulado: 'Anulado',
  negras: 'Negras',
};

/** Días calendario de un período, contando el primero y el último (como el backend); null si falta una fecha o está al revés */
export function diasEntre(inicio: string, fin: string): number | null {
  if (!inicio || !fin) {
    return null;
  }
  const dias = Math.round((Date.parse(fin + 'T00:00:00Z') - Date.parse(inicio + 'T00:00:00Z')) / 86_400_000) + 1;

  return Number.isFinite(dias) && dias > 0 ? dias : null;
}

/** Código de unas vacaciones: año ISO y semana ISO de la fecha de inicio ("2025-21"), como el backend */
export function codigoSemana(inicio: string): string | null {
  if (!inicio) {
    return null;
  }
  const fecha = new Date(inicio + 'T00:00:00Z');
  if (Number.isNaN(fecha.getTime())) {
    return null;
  }
  // El jueves de esa semana decide el año ISO
  const dia = fecha.getUTCDay() || 7;
  fecha.setUTCDate(fecha.getUTCDate() + 4 - dia);
  const anio = fecha.getUTCFullYear();
  const semana = Math.ceil(((fecha.getTime() - Date.UTC(anio, 0, 1)) / 86_400_000 + 1) / 7);

  return `${anio}-${String(semana).padStart(2, '0')}`;
}

/** Lo que se muestra bajo las fechas al registrar o cambiarlas: "7 días · código 2025-21" o el aviso del tope */
export function resumenPeriodo(inicio: string, fin: string): { texto: string; excede: boolean } | null {
  const dias = diasEntre(inicio, fin);
  if (dias === null) {
    return null;
  }
  const excede = dias > 60;

  return { texto: excede ? `${dias} días: no pueden pasar de 60 días seguidos` : `${dias} ${dias === 1 ? 'día' : 'días'} · código ${codigoSemana(inicio)}`, excede };
}
