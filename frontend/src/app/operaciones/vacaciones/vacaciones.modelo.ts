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
