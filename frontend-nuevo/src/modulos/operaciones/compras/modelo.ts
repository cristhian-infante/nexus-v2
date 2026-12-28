import type {
  EquipoNuevo,
  Grupo,
  grupoParaEnviar,
} from '@/modulos/inventario/equipos/registro/modelo'

/** Compras y alquileres de equipos (CompraController) */
export const API_COMPRAS = '/api/operaciones/compras'

export type TipoCompra = 'COMPRA' | 'ALQUILER'
export type Moneda = 'PEN' | 'USD'

export interface CompraEnLista {
  id: number
  numeroDocumento: string
  tipoCompra: TipoCompra
  fechaCompra: string
  proveedor: string
  moneda: Moneda
  total: number | null
  items: number
  documentos: number
  sinGarantia: number
  /** Etiqueta, serie y modelo de sus equipos, para encontrarla por ellos */
  equipos: string | null
}

export interface Precios {
  precioCompraSoles: number | null
  precioCompraDolares: number | null
  precioAlquilerSoles: number | null
  precioAlquilerDolares: number | null
}

export interface ItemDetalle extends Precios {
  equipoId: number
  etiqueta: string | null
  equipo: string | null
  numeroSerie: string | null
  empresaId: number | null
  empresa: string | null
  garantiaMeses: number | null
  observaciones: string | null
  tipoActivo: string | null
  estado: string | null
  asignadoA: string | null
  reclamosGarantia: number
  reclamoAbierto: boolean
}

export interface DetalleCompra {
  id: number
  numeroDocumento: string
  tipoCompra: TipoCompra
  fechaCompra: string
  proveedor: string
  proveedorContacto: string | null
  proveedorTelefono: string | null
  moneda: Moneda
  subtotal: number | null
  igv: number | null
  total: number | null
  condicionesGarantia: string | null
  documentos: string[]
  items: ItemDetalle[]
  creadoPor: string | null
  creadoEn: string | null
}

export interface EquipoComprable {
  id: number
  etiqueta: string
  descripcion: string | null
  numeroSerie: string | null
  empresaId: number | null
  modeloId: number | null
}

/** Las compras migradas llegaron con "POR COMPLETAR" en vez del proveedor */
export const sinProveedor = (c: { proveedor: string | null }) =>
  !c.proveedor?.trim() || /^por completar$/i.test(c.proveedor.trim())

export type FiltroCompra = 'sin_proveedor' | 'sin_documento' | 'alquileres'

export const FILTROS: Record<
  FiltroCompra,
  { titulo: string; pasa: (c: CompraEnLista) => boolean }
> = {
  sin_proveedor: { titulo: 'Sin proveedor', pasa: sinProveedor },
  sin_documento: { titulo: 'Sin documento', pasa: (c) => c.documentos === 0 },
  alquileres: { titulo: 'Alquileres', pasa: (c) => c.tipoCompra === 'ALQUILER' },
}

export interface BusquedaCompras {
  q?: string
  t?: FiltroCompra
  c?: number
}

export function validarBusquedaCompras(search: Record<string, unknown>): BusquedaCompras {
  const c = Number(search.c)
  return {
    // Un número de documento escrito solo con dígitos llega como número
    q: search.q != null && String(search.q).trim() ? String(search.q) : undefined,
    t: Object.hasOwn(FILTROS, String(search.t)) ? (search.t as FiltroCompra) : undefined,
    c: Number.isInteger(c) && c > 0 ? c : undefined,
  }
}

/** Los proveedores ya usados, para no escribir el mismo de dos maneras */
export const proveedoresDe = (compras: CompraEnLista[]) =>
  [...new Set(compras.filter((c) => !sinProveedor(c)).map((c) => c.proveedor.trim()))].sort(
    (a, b) => a.localeCompare(b, 'es'),
  )

/** La columna de precio de cada equipo según el tipo y la moneda de la compra */
export const campoDePrecio = (tipo: TipoCompra, moneda: Moneda): keyof Precios =>
  `${tipo === 'ALQUILER' ? 'precioAlquiler' : 'precioCompra'}${moneda === 'USD' ? 'Dolares' : 'Soles'}`

export const precioDe = (
  item: Precios,
  compra: { tipoCompra: TipoCompra; moneda: Moneda },
): number | null => item[campoDePrecio(compra.tipoCompra, compra.moneda)]

/** En centavos: sumar decimales deja restos (0.1 + 0.2) y los avisos saltaban con montos iguales */
export const sumar = (montos: (number | null)[]) =>
  montos.reduce<number>((suma, m) => suma + Math.round((m ?? 0) * 100), 0) / 100

export const redondear = (monto: number) => Math.round(monto * 100) / 100

export const IGV = 0.18

/** Las compras migradas llegaron solo con el total, sin separar el IGV */
export const soloTotal = (c: { subtotal: number | null; total: number | null }) =>
  !c.subtotal && !!c.total

/**
 * Cuánto les falta (positivo) o les sobra (negativo) a los equipos para sumar el subtotal (o el total, si es lo único
 * que hay); 0 si cuadran
 */
export const diferenciaConSubtotal = (c: DetalleCompra) =>
  redondear(
    ((soloTotal(c) ? c.total : c.subtotal) ?? 0) - sumar(c.items.map((i) => precioDe(i, c))),
  )

/** "2024-01-31" + 1 mes → "2024-02-29": si el mes no tiene ese día, su último */
export function sumarMeses(fecha: string, meses: number): string {
  const [a, m, d] = fecha.split('-').map(Number)
  const primero = new Date(Date.UTC(a, m - 1 + meses, 1))
  const ultimo = new Date(
    Date.UTC(primero.getUTCFullYear(), primero.getUTCMonth() + 1, 0),
  ).getUTCDate()
  primero.setUTCDate(Math.min(d, ultimo))
  return primero.toISOString().slice(0, 10)
}

export const mesesEnTexto = (meses: number) => `${meses} ${meses === 1 ? 'mes' : 'meses'}`

/** La garantía de la compra: la que vence antes entre sus equipos, y a cuántos les falta */
export function garantiaDe(c: DetalleCompra, hoy: string) {
  const meses = c.items.map((i) => i.garantiaMeses).filter((m): m is number => !!m)
  if (!meses.length) return null
  const menor = Math.min(...meses)
  const vence = sumarMeses(c.fechaCompra, menor)
  return {
    meses: menor,
    vence,
    vencida: vence < hoy,
    sinGarantia: c.items.length - meses.length,
    distintas: new Set(meses).size > 1,
  }
}

/** Los equipos por modelo, del que más tiene al que menos */
export function porModelo<T extends { equipo: string | null }>(items: T[]) {
  const grupos = new Map<string, T[]>()
  for (const item of items) {
    const modelo = item.equipo?.trim() || 'Sin modelo'
    grupos.set(modelo, [...(grupos.get(modelo) ?? []), item])
  }
  return [...grupos]
    .map(([modelo, suyos]) => ({ modelo, items: suyos }))
    .sort((a, b) => b.items.length - a.items.length || a.modelo.localeCompare(b.modelo, 'es'))
}

/** El valor que comparten todos (undefined si difieren) */
export const comun = <T>(valores: T[]): T | undefined =>
  valores.length && valores.every((v) => v === valores[0]) ? valores[0] : undefined

/** Lo que se va llenando de un equipo que no está registrado */
export interface BorradorDeEquipo {
  /** El de la lista que se corrige (null: uno más) */
  id: number | null
  serie: string
  /** La MAC WiFi o el IMEI 2 */
  segundo: string
  empresaId: string
  sedeId: string
  grupo: Grupo
}

/** Un equipo que se registra con la compra: lo que se llenó (para corregirlo) y lo que se envía */
export interface EquipoPorCrear {
  borrador: BorradorDeEquipo
  codigos: EquipoNuevo
  lote: ReturnType<typeof grupoParaEnviar>
}

/** Un equipo en el formulario: el precio es el de la columna que toca */
export interface ItemEnFormulario {
  /** Negativo mientras no está registrado */
  equipoId: number
  nuevo?: EquipoPorCrear
  etiqueta: string
  equipo: string | null
  numeroSerie: string | null
  empresaId: number | null
  precio: string
  garantia: string
  observaciones: string
  /** Las columnas como llegaron: si la compra no cambia de tipo ni moneda, las otras se conservan */
  original: Precios | null
}

const SIN_PRECIOS: Precios = {
  precioCompraSoles: null,
  precioCompraDolares: null,
  precioAlquilerSoles: null,
  precioAlquilerDolares: null,
}

export const aNumero = (texto: string): number | null => {
  const limpio = texto.trim().replace(',', '.')
  return limpio === '' || Number.isNaN(Number(limpio)) ? null : Number(limpio)
}

/** Lo que se envía de cada equipo */
export function itemParaGuardar(
  item: ItemEnFormulario,
  tipo: TipoCompra,
  moneda: Moneda,
  igualQueAntes: boolean,
) {
  return {
    equipoId: item.nuevo ? null : item.equipoId,
    empresaId: item.empresaId,
    // La empresa se puede cambiar en la fila después de llenarlo
    ...(item.nuevo && { nuevo: { ...item.nuevo.lote, empresaId: item.empresaId } }),
    ...SIN_PRECIOS,
    ...(igualQueAntes ? item.original : null),
    [campoDePrecio(tipo, moneda)]: aNumero(item.precio),
    garantiaMeses: aNumero(item.garantia),
    observaciones: item.observaciones.trim() || null,
  }
}
