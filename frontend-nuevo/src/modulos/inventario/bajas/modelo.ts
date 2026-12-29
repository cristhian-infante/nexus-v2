export const API_BAJAS = '/api/inventario/bajas'

export type EstadoBaja = 'POR_FIRMAR' | 'FIRMADO' | 'RECHAZADO' | 'REGISTRADO' | 'ANULADO'

/** GET /api/inventario/bajas (InformesBaja.Resumen) */
export interface ResumenBaja {
  id: number
  codigo: string
  estado: EstadoBaja
  etiqueta: string
  equipo: string | null
  firmante: string | null
  fechaInforme: string
  firmadoEn: string | null
  creadoEn: string
}

export interface PasoBaja {
  accion: string
  comentario: string | null
  nombre: string | null
  fecha: string
}

/** GET /api/inventario/bajas/{id} (InformesBaja.Detalle) */
export interface DetalleBaja {
  id: number
  codigo: string
  estado: EstadoBaja
  etiqueta: string
  tipo: string | null
  modelo: string | null
  serie: string | null
  fechaInforme: string
  sucursal: string | null
  ubicacion: string | null
  unidadFuncional: string | null
  usuarioEquipo: string | null
  relacionSolicitud: string | null
  detalleRevision: string | null
  conceptoTecnico: string | null
  tecnico: string | null
  firmantePersonaId: number | null
  firmante: string | null
  firmanteDocumento: string | null
  creadoEn: string
  firmadoEn: string | null
  observacionesFirmante: string | null
  rechazadoEn: string | null
  motivoRechazo: string | null
  hash: string | null
  puedeFirmar: boolean
  firmaTecnico: boolean
  firmaGerente: boolean
  historial: PasoBaja[]
}

export type VistaBajas = 'TODOS' | 'POR_FIRMAR' | 'RECHAZADO' | 'FIRMADO' | 'REGISTRADO'

export interface BusquedaBajas {
  vista?: VistaBajas
  q?: string
  /** El informe abierto al lado */
  b?: number
}

const VISTAS: VistaBajas[] = ['TODOS', 'POR_FIRMAR', 'RECHAZADO', 'FIRMADO', 'REGISTRADO']

export function validarBusquedaBajas(b: Record<string, unknown>): BusquedaBajas {
  const id = Number(b.b)
  return {
    vista: VISTAS.includes(b.vista as VistaBajas) ? (b.vista as VistaBajas) : undefined,
    q: typeof b.q === 'string' && b.q.trim() ? b.q : undefined,
    b: Number.isInteger(id) && id > 0 ? id : undefined,
  }
}

export const ESTADOS_BAJA: Record<EstadoBaja, { nombre: string; tono: string }> = {
  POR_FIRMAR: {
    nombre: 'Por firmar',
    tono: 'bg-amber-500/12 text-amber-800 dark:text-amber-300',
  },
  FIRMADO: { nombre: 'Firmado', tono: 'bg-emerald-500/12 text-emerald-700 dark:text-emerald-400' },
  RECHAZADO: { nombre: 'Rechazado', tono: 'bg-destructive/10 text-destructive' },
  REGISTRADO: { nombre: 'Sin firma', tono: 'bg-muted text-muted-foreground' },
  ANULADO: { nombre: 'Anulado', tono: 'bg-muted text-muted-foreground line-through' },
}

const sinTildes = (t: string) =>
  t
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()

/** Los informes de la pestaña y la búsqueda (llegan todos de una vez: son pocos) */
export function bajasDeLaVista(lista: ResumenBaja[], vista: VistaBajas, q?: string) {
  const texto = sinTildes(q?.trim() ?? '')
  return lista.filter(
    (b) =>
      (vista === 'TODOS' || b.estado === vista) &&
      (!texto ||
        sinTildes(`${b.codigo} ${b.etiqueta} ${b.equipo ?? ''} ${b.firmante ?? ''}`).includes(
          texto,
        )),
  )
}

export function cuentasDeBajas(lista: ResumenBaja[]): Record<VistaBajas, number> {
  const cuenta = (e: EstadoBaja) => lista.filter((b) => b.estado === e).length
  return {
    TODOS: lista.length,
    POR_FIRMAR: cuenta('POR_FIRMAR'),
    RECHAZADO: cuenta('RECHAZADO'),
    FIRMADO: cuenta('FIRMADO'),
    REGISTRADO: cuenta('REGISTRADO'),
  }
}
