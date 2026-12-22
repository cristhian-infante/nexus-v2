/** Un campo que cambió, ya legible (los ids vienen traducidos a nombres desde el backend). null = vacío. */
export interface CambioAuditado {
  campo: string;
  etiqueta: string;
  antes: string | null;
  despues: string | null;
  /** Valor secreto (la clave de una licencia): solo se sabe que cambió */
  oculto: boolean;
}

export type AccionAuditoria = 'CREO' | 'EDITO' | 'ELIMINO' | 'RESTAURO' | 'DESCARGO';

/** Un registro de la auditoría (GET /api/auditoria y /api/inventario/equipos/{etiqueta}/cambios) */
export interface MovimientoAuditoria {
  id: number;
  fecha: string;
  accion: AccionAuditoria;
  /** null = Sistema (tareas programadas, cargas, scripts) */
  usuarioId: number | null;
  usuario: string;
  tabla: string;
  tablaNombre: string;
  registroId: number;
  registro: string;
  /** Pantalla del registro, si tiene y todavía existe */
  enlace: string | null;
  cambios: CambioAuditado[];
  /** Qué se hizo, en una frase ("Ubicación: Oficina General (PIURA)", "Cargó imagen") */
  descripcion: string | null;
}

export interface OpcionesAuditoria {
  tablas: { valor: string; nombre: string }[];
  /** id 0 = Sistema */
  usuarios: { id: number; nombre: string }[];
}

export const ACCIONES: Record<AccionAuditoria, { nombre: string; clase: string; punto: string }> = {
  CREO: { nombre: 'Creó', clase: 'bg-emerald-100 text-emerald-800 dark:bg-emerald-950 dark:text-emerald-300', punto: 'bg-emerald-500' },
  EDITO: { nombre: 'Editó', clase: 'bg-sky-100 text-sky-800 dark:bg-sky-950 dark:text-sky-300', punto: 'bg-primary' },
  ELIMINO: { nombre: 'Eliminó', clase: 'bg-red-100 text-red-800 dark:bg-red-950 dark:text-red-300', punto: 'bg-red-500' },
  RESTAURO: { nombre: 'Restauró', clase: 'bg-amber-100 text-amber-800 dark:bg-amber-950 dark:text-amber-300', punto: 'bg-amber-500' },
  DESCARGO: { nombre: 'Descargó', clase: 'bg-slate-100 text-slate-800 dark:bg-slate-800 dark:text-slate-300', punto: 'bg-slate-500' },
};

/** "—" para lo vacío */
export function valorVisible(valor: string | null): string {
  return valor === null || valor.trim() === '' ? '—' : valor;
}
