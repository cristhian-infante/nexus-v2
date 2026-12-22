/** Líneas móviles (LineaController): el chip con su plan, su contrato y quién la tiene o para quién está reservada */
export const API_LINEAS = '/api/inventario/lineas'

export type EstadoLinea =
  'DISPONIBLE' | 'ASIGNADA' | 'RESERVADA' | 'POR_TRASLADAR' | 'SUSPENDIDA' | 'BAJA'

export interface ReservaLinea {
  personaId: number
  persona: string
  personaDocumento: string | null
  paraQue: string
  paraQueTexto: string
  detalle: string | null
  hasta: string | null
  vencida: boolean
  /** El celular con el que irá, si ya se sabe */
  equipoId: number | null
  equipo: string | null
  reservadoPor: string | null
  reservadoEn: string
}

export interface Linea {
  id: number
  numero: string
  operadorId: number
  operador: string
  operadorLogoUrl: string | null
  planId: number
  plan: string
  /** Lo que se paga al mes (con descuento, si aplica) */
  cargo: number
  moneda: string
  aplicaDescuento: boolean
  empresaId: number | null
  empresa: string | null
  estado: EstadoLinea
  contratoId: number | null
  contrato: string | null
  venceContrato: string | null
  equipoId: number | null
  equipo: string | null
  personaId: number | null
  persona: string | null
  personaDocumento: string | null
  iccid: string | null
  fechaActivacion: string | null
  observaciones: string | null
  reserva: ReservaLinea | null
}

export interface HistorialLinea {
  id: number
  persona: string
  equipo: string | null
  fechaAsignacion: string
  fechaDevolucion: string | null
  motivoDevolucion: string | null
  forzada: boolean
  motivoForzada: string | null
  observaciones: string | null
}

export interface DetalleLinea {
  linea: Linea
  historial: HistorialLinea[]
}

export interface ResumenLineas {
  total: number
  porEstado: Partial<Record<EstadoLinea, number>>
  gasto: { operadorId: number; operador: string; moneda: string; lineas: number; monto: number }[]
}

export interface OpcionesLineas {
  empresas: { id: number; nombre: string }[]
  operadores: { id: number; nombre: string }[]
  planes: {
    id: number
    operadorId: number
    operador: string
    nombre: string
    cargoFijo: number
    cargoConDescuento: number | null
    moneda: string
  }[]
  contratos: { id: number; operadorId: number; codigo: string; fechaFin: string | null }[]
}

export const ESTADOS_LINEA: Record<EstadoLinea, { nombre: string; plural: string; tono: string }> =
  {
    ASIGNADA: {
      nombre: 'Asignada',
      plural: 'Asignadas',
      tono: 'bg-emerald-500/15 text-emerald-700 dark:text-emerald-400',
    },
    RESERVADA: {
      nombre: 'Reservada',
      plural: 'Reservadas',
      tono: 'bg-violet-500/15 text-violet-700 dark:text-violet-300',
    },
    DISPONIBLE: {
      nombre: 'Disponible',
      plural: 'Disponibles',
      tono: 'bg-sky-500/15 text-sky-700 dark:text-sky-300',
    },
    POR_TRASLADAR: {
      nombre: 'Por trasladar',
      plural: 'Por trasladar',
      tono: 'bg-amber-500/15 text-amber-800 dark:text-amber-300',
    },
    SUSPENDIDA: {
      nombre: 'Suspendida',
      plural: 'Suspendidas',
      tono: 'bg-muted text-muted-foreground',
    },
    BAJA: { nombre: 'De baja', plural: 'De baja', tono: 'bg-destructive/10 text-destructive' },
  }

/** Los que se ponen a mano: asignar, devolver, reservar y liberar ponen los demás */
export const ESTADOS_MANUALES: EstadoLinea[] = ['DISPONIBLE', 'POR_TRASLADAR', 'SUSPENDIDA', 'BAJA']

export const PARA_QUE_LINEA = [
  { valor: 'INGRESO', texto: 'Ingreso de personal' },
  { valor: 'REEMPLAZO', texto: 'Reemplazo de línea' },
  { valor: 'PRESTAMO', texto: 'Préstamo' },
  { valor: 'OTRO', texto: 'Otro' },
]

/** Los motivos que se eligen al devolver */
export const MOTIVOS_DEVOLUCION = [
  { valor: 'CESE', titulo: 'Cese' },
  { valor: 'CAMBIO_DE_LINEA', titulo: 'Cambio de línea' },
  { valor: 'TRASLADO', titulo: 'Traslado a otra empresa' },
  { valor: 'PORTABILIDAD', titulo: 'Portabilidad' },
  { valor: 'OTRO', titulo: 'Otro' },
]

const MOTIVOS_DEL_SISTEMA: Record<string, string> = {
  DEVOLUCION_EQUIPO: 'Devolvió el equipo',
  CAMBIO_DE_EQUIPO: 'Pasó a otro equipo',
  FORZADA: 'Se asignó a otra persona',
}

export const motivoDevolucion = (motivo: string | null) =>
  motivo
    ? (MOTIVOS_DEVOLUCION.find((m) => m.valor === motivo)?.titulo ??
      MOTIVOS_DEL_SISTEMA[motivo] ??
      motivo)
    : null

/** "987 654 321" */
export const numeroLegible = (numero: string) =>
  /^\d{9}$/.test(numero) ? numero.replace(/(\d{3})(?=\d)/g, '$1 ') : numero

/** "S/ 69.90" */
export const dinero = (monto: number, moneda: string) =>
  `${moneda === 'USD' ? 'US$' : 'S/'} ${monto.toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`

/** Lo que se paga al mes en total, por moneda (no se suman soles con dólares) */
export function gastoTotal(gasto: ResumenLineas['gasto']): { moneda: string; monto: number }[] {
  const porMoneda = new Map<string, number>()
  for (const g of gasto) porMoneda.set(g.moneda, (porMoneda.get(g.moneda) ?? 0) + g.monto)
  return [...porMoneda].map(([moneda, monto]) => ({ moneda, monto }))
}

/** Desde cuántos días antes se avisa que el contrato vence */
const DIAS_DE_AVISO = 60

/** Cómo está el contrato: no tiene, ya venció, vence pronto o está al día */
export function estadoDelContrato(
  linea: Pick<Linea, 'contratoId' | 'venceContrato'>,
  hoy: string,
): 'sin' | 'vencido' | 'pronto' | 'al-dia' {
  if (!linea.contratoId) return 'sin'
  if (!linea.venceContrato) return 'al-dia'
  const dias = (Date.parse(linea.venceContrato) - Date.parse(hoy)) / 86_400_000
  return dias < 0 ? 'vencido' : dias <= DIAS_DE_AVISO ? 'pronto' : 'al-dia'
}

export interface BusquedaLineas {
  q?: string
  estado?: EstadoLinea
  operador?: number
  plan?: number
  empresa?: number
  contrato?: number
  pagina?: number
  /** La línea abierta */
  l?: number
}

export function validarBusquedaLineas(b: Record<string, unknown>): BusquedaLineas {
  const entero = (valor: unknown) => {
    const n = Number(valor)
    return Number.isInteger(n) && n > 0 ? n : undefined
  }
  const pagina = entero(b.pagina)
  return {
    q: b.q != null && String(b.q).trim() ? String(b.q) : undefined,
    estado: Object.hasOwn(ESTADOS_LINEA, String(b.estado)) ? (b.estado as EstadoLinea) : undefined,
    operador: entero(b.operador),
    plan: entero(b.plan),
    empresa: entero(b.empresa),
    contrato: entero(b.contrato),
    pagina: pagina && pagina > 1 ? pagina : undefined,
    l: entero(b.l),
  }
}
