/** Un caso de garantía con el proveedor (GET /api/inventario/garantias y /equipos/{etiqueta}/garantias) */
export interface CasoGarantia {
  id: number;
  etiqueta: string;
  equipo: string | null;
  persona: string | null;
  proveedor: string;
  contacto: string | null;
  numeroCaso: string | null;
  falla: string;
  fechaReporte: string;
  fechaEnvio: string | null;
  fechaDevolucion: string | null;
  etapa: 'REPORTADO' | 'ENVIADO' | 'CERRADO';
  resultado: 'REPARADO' | 'REEMPLAZADO' | 'RECHAZADO' | null;
  detalleResultado: string | null;
  equipoReemplazo: string | null;
  diasFuera: number;
  /** Más de 15 días con el proveedor sin volver */
  demorado: boolean;
  abiertoPor: string | null;
  cerradoPor: string | null;
  /** Ya se subió el formato de garantía del proveedor (PDF) */
  tieneFormato: boolean;
}

/** Lo que se propone al abrir: el proveedor y la garantía de la última compra del equipo */
export interface PropuestaGarantia {
  proveedor: string | null;
  contacto: string | null;
  garantiaHasta: string | null;
  garantiaVigente: boolean | null;
  compra: string | null;
}

/** Respuesta al cerrar: si el proveedor lo reemplazó, el equipo nuevo y a quién asignarlo */
export interface CierreGarantia {
  caso: CasoGarantia;
  equipoNuevo: string | null;
  personaId: number | null;
  personaBusqueda: string | null;
}

export const ETAPAS: Record<CasoGarantia['etapa'], string> = {
  REPORTADO: 'Esperando al proveedor',
  ENVIADO: 'Con el proveedor',
  CERRADO: 'Cerrado',
};

export const RESULTADOS: {
  valor: NonNullable<CasoGarantia['resultado']>;
  titulo: string;
  ayuda: string;
}[] = [
  {
    valor: 'REPARADO',
    titulo: 'Reparado',
    ayuda: 'Sigue en uso; si se lo llevaron, vuelve a asignado o disponible.',
  },
  {
    valor: 'REEMPLAZADO',
    titulo: 'Reemplazado',
    ayuda: 'Se registra el equipo nuevo y este pasa a inactivo.',
  },
  {
    valor: 'RECHAZADO',
    titulo: 'Rechazado',
    ayuda: 'No lo cubrió la garantía; si se lo llevaron, vuelve inoperativo.',
  },
];

/** Color de la etapa o del resultado del caso */
export function claseCaso(caso: CasoGarantia): string {
  if (caso.etapa !== 'CERRADO') {
    return caso.demorado
      ? 'bg-red-100 text-red-800 dark:bg-red-950 dark:text-red-300'
      : 'bg-amber-100 text-amber-800 dark:bg-amber-950 dark:text-amber-300';
  }

  return caso.resultado === 'RECHAZADO'
    ? 'bg-muted text-muted-foreground'
    : 'bg-emerald-100 text-emerald-800 dark:bg-emerald-950 dark:text-emerald-300';
}

/** "Con el proveedor", "Reportado" o el resultado al cerrar */
export function etiquetaCaso(caso: CasoGarantia): string {
  if (caso.etapa === 'CERRADO') {
    return RESULTADOS.find((r) => r.valor === caso.resultado)?.titulo ?? 'Cerrado';
  }

  return ETAPAS[caso.etapa];
}

/** Hoy en la zona del navegador, para inputs date: 2026-11-11 */
export function hoy(): string {
  const d = new Date();
  d.setMinutes(d.getMinutes() - d.getTimezoneOffset());
  return d.toISOString().slice(0, 10);
}
