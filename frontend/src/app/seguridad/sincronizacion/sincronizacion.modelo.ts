import { ErrorApi } from '../../nucleo/api.service';

/** Ruta de la API (SincronizacionEntraController). */
export const API_SINCRONIZACION = '/api/seguridad/usuarios/sincronizar-entra';

export type AccionSincronizacion = 'creado' | 'vinculado' | 'actualizado' | 'desactivado' | 'omitido' | 'error';

export interface TotalesSincronizacion {
  creados: number;
  vinculados: number;
  actualizados: number;
  desactivados: number;
  omitidos: number;
  sinCambios: number;
  errores: number;
}

export interface CambioSincronizacion {
  accion: AccionSincronizacion;
  nombre: string;
  correo: string;
  detalle: string;
}

export interface ResultadoSincronizacion {
  simulado: boolean;
  fecha: string;
  totales: TotalesSincronizacion;
  cambios: CambioSincronizacion[];
}

/** GET de la API: si Microsoft está configurado y la última sincronización aplicada. */
export interface EstadoSincronizacion {
  configurada: boolean;
  sincronizaRoles: boolean;
  ultima: { fecha: string; totales: TotalesSincronizacion } | null;
}

/** Etiqueta y colores de cada acción (como el diálogo de v1). */
export const ACCIONES: Record<AccionSincronizacion, { etiqueta: string; clase: string }> = {
  creado: { etiqueta: 'Nuevo', clase: 'bg-emerald-100 text-emerald-700 dark:bg-emerald-950 dark:text-emerald-300' },
  vinculado: { etiqueta: 'Vinculado', clase: 'bg-sky-100 text-sky-700 dark:bg-sky-950 dark:text-sky-300' },
  actualizado: { etiqueta: 'Actualizado', clase: 'bg-violet-100 text-violet-700 dark:bg-violet-950 dark:text-violet-300' },
  desactivado: { etiqueta: 'Desactivado', clase: 'bg-red-100 text-red-700 dark:bg-red-950 dark:text-red-300' },
  omitido: { etiqueta: 'Omitido', clase: 'bg-zinc-100 text-zinc-600 dark:bg-zinc-800 dark:text-zinc-300' },
  error: { etiqueta: 'Error', clase: 'bg-amber-100 text-amber-800 dark:bg-amber-950 dark:text-amber-300' },
};

/** Los contadores del resumen, en orden; con su acción, la tarjeta filtra la tabla (las cuentas sin cambios no se listan). */
export const TOTALES: { clave: keyof TotalesSincronizacion; etiqueta: string; accion?: AccionSincronizacion }[] = [
  { clave: 'creados', etiqueta: 'Nuevos', accion: 'creado' },
  { clave: 'vinculados', etiqueta: 'Vinculados', accion: 'vinculado' },
  { clave: 'actualizados', etiqueta: 'Actualizados', accion: 'actualizado' },
  { clave: 'desactivados', etiqueta: 'Desactivados', accion: 'desactivado' },
  { clave: 'omitidos', etiqueta: 'Omitidos', accion: 'omitido' },
  { clave: 'sinCambios', etiqueta: 'Sin cambios' },
  { clave: 'errores', etiqueta: 'Errores', accion: 'error' },
];

/**
 * ¿El error es el tope de seguridad (se desactivaría a demasiados usuarios)? La API lo marca con
 * forzable; se acepta también el texto, como v1.
 */
export function pideForzar(error: ErrorApi | null): boolean {
  if (!error) {
    return false;
  }

  return error.cuerpo['forzable'] === true || error.message.includes('forzar');
}

/** "Última sincronización con Microsoft: 23/10/2026 01:30 · 3 nuevos · 1 desactivado" */
export function resumenUltima(ultima: EstadoSincronizacion['ultima']): string | null {
  if (!ultima) {
    return null;
  }
  const fecha = new Date(ultima.fecha).toLocaleString('es-PE', { dateStyle: 'short', timeStyle: 'short', timeZone: 'America/Lima' });
  const { creados, desactivados } = ultima.totales;

  return `Última sincronización con Microsoft: ${fecha} · ${creados} ${creados === 1 ? 'nuevo' : 'nuevos'} · ${desactivados} ${desactivados === 1 ? 'desactivado' : 'desactivados'}`;
}
