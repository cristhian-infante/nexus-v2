import { api, type Pagina } from '@/nucleo/api'
import type { InformeGuardado } from '@/modulos/inventario/informe-tecnico/modelo'
import { ESTADO_DE_ACTA, TIPO_DE_ACTA } from '@/modulos/inventario/equipos/modelo'

export const API_ACTAS = '/api/inventario/actas'

export type EstadoActa = keyof typeof ESTADO_DE_ACTA
export type TipoActa = keyof typeof TIPO_DE_ACTA

/** Una fila de GET /api/inventario/actas (las de la persona) y de /todas (TI) */
export interface FilaActa {
  id: number
  codigo: string
  tipo: TipoActa
  estado: EstadoActa
  version: number
  etiqueta: string | null
  equipo: string | null
  persona: string | null
  creadaEn: string
  aprobadaEn: string | null
  aprobadaPor: string | null
  rechazadaPor: string | null
  firmaRecordadaEn: string | null
  firmaRecordatorios: number
  /** La persona no tiene usuario ni correo: el recordatorio no le llega */
  sinFormaDeAvisar: boolean
}

export type BandejaActas = Pagina<FilaActa>

export interface ConteosActas {
  pendientes: number
  aprobadas: number
  rechazadas: number
  total: number
  porRevisar: number
  anuladas: number
}

/** GET /api/inventario/actas/{id} (los datos del acta tal como se generó van en snapshot, en snake_case) */
export interface DetalleActa {
  id: number
  codigo: string
  tipo: TipoActa
  estado: EstadoActa
  version: number
  asignacionId: number
  snapshot: {
    equipo?: {
      etiqueta?: string | null
      tipo?: string | null
      fabricante?: string | null
      modelo?: string | null
      numero_serie?: string | null
      color?: string | null
      /** Las que se entregaron con el equipo */
      lineas?: { numero: string }[] | null
    } | null
    persona?: {
      nombres?: string | null
      apellidos?: string | null
      numero_documento?: string | null
    } | null
  } | null
  checklist: Record<string, boolean> | null
  observacionesAdmin: string | null
  observacionesUsuario: string | null
  motivoRechazo: string | null
  fechaRechazo: string | null
  rechazadoPor: string | null
  fechaAprobacion: string | null
  aprobadoPor: string | null
  motivoDevolucion: string | null
  estadoFisico: string | null
  accesorios: string[] | null
  causaAveria: 'FALLA_EQUIPO' | 'ERROR_USUARIO' | null
  /** Qué se paga si lo dañó la persona (vacío en las antiguas: la reparación) */
  resultadoAveria: 'REPARAR' | 'REPONER' | 'POR_COTIZAR' | null
  costoReparacion: number | null
  monedaReparacion: string | null
  /** En una devolución, el precio que la persona firmó al recibir el equipo */
  precioFirmado: PrecioFirmado | null
  precioVenta: number | null
  monedaVenta: string | null
  creadaEn: string | null
  creadaPor: string | null
  entregadoPor: string | null
  recibidoPor: string | null
  firmas: { id: number; tipo: string; firmante: string | null; firmadoEn: string | null }[]
  evidencias: { id: number; categoria: string; tipoEvento: string; notas: string | null }[]
  anterior: VersionActa | null
  posteriores: VersionActa[]
  /** Quien mira es la persona del acta (la firma ella) */
  esBeneficiario: boolean
  firmadaEnPapel: boolean
  motivoAnulacion: string | null
  fechaAnulacion: string | null
  anuladoPor: string | null
}

export interface PrecioFirmado {
  monto: number
  moneda: string
  /** El código de su acta de entrega */
  acta: string
}

export interface VersionActa {
  id: number
  codigo: string
  version: number
}

/** GET /{id}/informe-tecnico: el informe de una devolución por avería, visto desde el acta */
export interface InformeDelActa {
  informe: InformeGuardado | null
  /** Quien mira es el usuario del equipo (él valida el informe) */
  esUsuario: boolean
  /** Se devolvió por avería y TI aún no hace el informe: hasta entonces el acta no se firma */
  falta: boolean
  /** TI decidió seguir sin informe */
  sinInforme: boolean
}

export interface SeccionTerminos {
  titulo: string
  parrafos: string[]
}

export const consultaActa = (id: number) => ({
  queryKey: ['actas', 'detalle', id] as const,
  queryFn: () => api.get<DetalleActa>(`${API_ACTAS}/${id}`),
})

/** Las vistas de TI: una por estado del acta; "Todas" sin filtro; "Mías", las actas de quien mira */
export type VistaActas = 'PENDIENTE' | 'EN_REVISION' | 'RECHAZADO' | 'APROBADO' | 'TODAS' | 'MIAS'

export const VISTAS: { id: VistaActas; titulo: string; cuenta?: (c: ConteosActas) => number }[] = [
  { id: 'PENDIENTE', titulo: 'Por firmar', cuenta: (c) => c.pendientes },
  { id: 'EN_REVISION', titulo: 'Por revisar', cuenta: (c) => c.porRevisar },
  { id: 'RECHAZADO', titulo: 'Rechazadas', cuenta: (c) => c.rechazadas },
  { id: 'APROBADO', titulo: 'Firmadas' },
  { id: 'TODAS', titulo: 'Todas' },
]

export interface BusquedaActas {
  vista?: VistaActas
  tipo?: TipoActa
  q?: string
  pagina?: number
  /** El acta abierta al lado */
  a?: number
  /** Desde el correo: abre la firma con la guía para comprobar el número de serie */
  guia?: true
}

export function validarBusquedaActas(b: Record<string, unknown>): BusquedaActas {
  const numero = (v: unknown) => {
    const n = Number(v)
    return Number.isInteger(n) && n > 0 ? n : undefined
  }
  return {
    vista:
      b.vista === 'MIAS' || VISTAS.some((v) => v.id === b.vista)
        ? (b.vista as VistaActas)
        : undefined,
    tipo: typeof b.tipo === 'string' && b.tipo in TIPO_DE_ACTA ? (b.tipo as TipoActa) : undefined,
    q: typeof b.q === 'string' && b.q ? b.q : undefined,
    pagina: numero(b.pagina),
    a: numero(b.a),
    guia: b.guia ? true : undefined,
  }
}

/** El estado en la bandeja: corto y con su color */
export const ESTADOS: Record<EstadoActa, { titulo: string; tono: string }> = {
  PENDIENTE: { titulo: 'Por firmar', tono: 'bg-amber-500/15 text-amber-800 dark:text-amber-300' },
  EN_REVISION: {
    titulo: 'Por revisar',
    tono: 'bg-violet-500/15 text-violet-800 dark:text-violet-300',
  },
  RECHAZADO: { titulo: 'Rechazada', tono: 'bg-destructive/10 text-destructive' },
  APROBADO: {
    titulo: 'Firmada',
    tono: 'bg-emerald-500/12 text-emerald-700 dark:text-emerald-400',
  },
  SIN_FIRMA: { titulo: 'Cerrada sin firma', tono: 'bg-muted text-muted-foreground' },
  ANULADO: { titulo: 'Anulada', tono: 'bg-muted text-muted-foreground' },
}

/** Lo que se dice debajo del estado en la fila de TI: cuántas veces se recordó o que no hay cómo avisarle */
export function seguimientoDeFila(f: FilaActa): string | null {
  if (f.estado !== 'PENDIENTE') return null
  if (f.sinFormaDeAvisar) return 'Sin cómo avisarle'
  if (f.firmaRecordatorios > 0) {
    return `Recordada ${f.firmaRecordatorios} ${f.firmaRecordatorios === 1 ? 'vez' : 'veces'}`
  }
  return null
}

/** "María Quispe" desde el snapshot */
export function personaDelActa(a: DetalleActa): string | null {
  const p = a.snapshot?.persona
  const nombre = [p?.nombres, p?.apellidos].filter(Boolean).join(' ').trim()
  return nombre || null
}

/** "OSFCMP0158 · HP ENVY x360" desde el snapshot */
export function equipoDelActa(a: DetalleActa): string | null {
  const e = a.snapshot?.equipo
  if (!e) return null
  const descripcion = [e.fabricante, e.modelo].filter(Boolean).join(' ')
  return [e.etiqueta, descripcion || e.tipo].filter(Boolean).join(' · ') || null
}

/** "HP ENVY x360": sin el código de inventario, que la persona no conoce */
export function equipoParaLaPersona(a: DetalleActa): string | null {
  const e = a.snapshot?.equipo
  return [e?.fabricante, e?.modelo].filter(Boolean).join(' ') || e?.tipo || null
}

/**
 * Qué puede hacer TI con el acta según su estado (las mismas reglas que valida el servidor): así solo se ofrece lo
 * que de verdad se puede hacer.
 */
export function accionesDeTi(
  a: Pick<DetalleActa, 'estado' | 'tipo' | 'firmadaEnPapel' | 'firmas'>,
) {
  const venta = a.tipo === 'VENTA'
  const pendiente = a.estado === 'PENDIENTE'
  return {
    recordar: pendiente,
    subirEnPapel: pendiente && !venta,
    editar: pendiente && !venta,
    cerrarSinFirma: pendiente && !venta,
    anularVenta: pendiente && venta,
    revisarPapel: a.estado === 'EN_REVISION',
    corregirYReenviar: a.estado === 'RECHAZADO' && !venta,
    pedirFirmaDeNuevo:
      a.estado === 'APROBADO' && !venta && !a.firmadaEnPapel && a.firmas.length > 0,
    anular: a.estado === 'APROBADO' && !venta,
    reabrir: a.estado === 'SIN_FIRMA',
    eliminar: (pendiente && !venta) || a.estado === 'RECHAZADO',
  }
}
