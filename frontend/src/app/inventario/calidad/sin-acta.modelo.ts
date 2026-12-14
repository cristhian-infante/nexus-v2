/** Una asignación vigente sin acta de entrega firmada (tabla de Calidad de datos). */
export interface SinActaFirmada {
  id: number;
  equipo: string;
  persona: string | null;
  fechaAsignacion: string;
  /** Estado de su última acta (PENDIENTE o RECHAZADO), o null si nunca tuvo */
  acta: string | null;
  codigoActa: string | null;
  actaId: number | null;
  tipoAsignacion: string | null;
  precioReposicion: number | null;
  monedaReposicion: string | null;
  /** Precio de compra del equipo: en soles o, si no hay, en dólares */
  precioCompra: number | null;
  monedaCompra: string | null;
  /** Precio de reposición del modelo del equipo (se propone antes que el de compra) */
  precioModelo: number | null;
  monedaModelo: string | null;
}

/** De dónde sale el precio propuesto */
export type OrigenPrecio = 'ASIGNACION' | 'MODELO' | 'COMPRA' | null;

export interface ActaGenerada {
  asignacionId: number;
  actaId: number;
  codigo: string;
}

export interface ResultadoBloque {
  generadas: ActaGenerada[];
  omitidas: { asignacionId: number; equipo: string | null; motivo: string }[];
}

export type Moneda = 'PEN' | 'USD';

/** Tipos que se eligen al generar el acta (la venta tiene su propio flujo) */
export const TIPOS_PARA_ACTA: { valor: string; nombre: string }[] = [
  { valor: 'ASIGNACION_DIRECTA', nombre: 'Asignación directa' },
  { valor: 'PRESTAMO_TEMPORAL', nombre: 'Préstamo temporal' },
  { valor: 'CAMBIO_EQUIPO', nombre: 'Cambio de equipo' },
];

/** Cómo se ve la columna Acta: "Por firmar" no es lo mismo que no tener acta. */
export function estadoActa(fila: SinActaFirmada): { texto: string; clase: string } {
  if (fila.acta === 'PENDIENTE') {
    return { texto: `Por firmar · ${fila.codigoActa}`, clase: 'text-sky-700 dark:text-sky-400' };
  }
  if (fila.acta === 'RECHAZADO') {
    return { texto: `Rechazada · ${fila.codigoActa}`, clase: 'text-red-700 dark:text-red-400' };
  }

  return { texto: 'Sin acta', clase: 'text-amber-700 dark:text-amber-400' };
}

/**
 * Lo que se propone en el diálogo: el tipo que ya tiene (o asignación directa) y el precio de reposición que ya
 * tiene la asignación; si no, el del modelo del equipo; y si tampoco, el de compra.
 */
export function propuestaDeActa(fila: SinActaFirmada): {
  tipo: string;
  precio: number | null;
  moneda: Moneda;
  origen: OrigenPrecio;
} {
  const tipo = TIPOS_PARA_ACTA.some((t) => t.valor === fila.tipoAsignacion) ? fila.tipoAsignacion! : 'ASIGNACION_DIRECTA';
  const moneda = (valor: string | null): Moneda => (valor === 'USD' ? 'USD' : 'PEN');
  if (fila.precioReposicion !== null) {
    return { tipo, precio: fila.precioReposicion, moneda: moneda(fila.monedaReposicion), origen: 'ASIGNACION' };
  }
  if (fila.precioModelo !== null) {
    return { tipo, precio: fila.precioModelo, moneda: moneda(fila.monedaModelo), origen: 'MODELO' };
  }
  if (fila.precioCompra !== null) {
    return { tipo, precio: fila.precioCompra, moneda: moneda(fila.monedaCompra), origen: 'COMPRA' };
  }

  return { tipo, precio: null, moneda: 'PEN', origen: null };
}

/** "3 actas generadas · 1 omitida" */
export function resumenBloque(resultado: ResultadoBloque): string {
  const generadas = resultado.generadas.length;
  const omitidas = resultado.omitidas.length;
  const texto = `${generadas} ${generadas === 1 ? 'acta generada' : 'actas generadas'}`;

  return omitidas ? `${texto} · ${omitidas} ${omitidas === 1 ? 'omitida' : 'omitidas'}` : texto;
}

/** Fecha de hoy (yyyy-MM-dd) en la hora local */
export function hoyLocal(): string {
  const hoy = new Date();
  const dos = (n: number) => String(n).padStart(2, '0');

  return `${hoy.getFullYear()}-${dos(hoy.getMonth() + 1)}-${dos(hoy.getDate())}`;
}
