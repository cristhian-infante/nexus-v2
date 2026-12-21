import { api } from '@/nucleo/api'

export const API_MANTENIMIENTOS = '/api/inventario/mantenimientos'

export type EstadoProgramacion = 'PROGRAMADA' | 'EN_CURSO' | 'COMPLETADA' | 'CANCELADA'
export type EstadoInforme =
  'PENDIENTE' | 'POR_FIRMAR' | 'FIRMADO' | 'RECHAZADO' | 'SIN_FIRMA' | 'CANCELADO'

/** GET /api/inventario/mantenimientos (MantenimientoConsultas.FilaProgramacion) */
export interface FilaProgramacion {
  id: number
  codigo: string
  nombre: string
  tipo: string
  fechaInicio: string
  fechaFin: string
  tecnico: string
  tecnicoId: number
  estado: EstadoProgramacion
  equipos: number
  terminados: number
  porFirmar: number
}

export interface ItemProgramacion {
  mantenimientoId: number
  equipoId: number
  etiqueta: string
  descripcion: string | null
  sede: string | null
  persona: string | null
  fecha: string
  estado: EstadoInforme
  codigoInforme: string | null
}

export interface DetalleProgramacion {
  id: number
  codigo: string
  nombre: string
  tipo: string
  fechaInicio: string
  fechaFin: string
  tecnicoId: number
  tecnico: string
  mensaje: string | null
  estado: EstadoProgramacion
  motivoCancelacion: string | null
  creadoPor: string | null
  creadoEn: string
  puedeEditar: boolean
  puedeAtender: boolean
  equipos: ItemProgramacion[]
}

export interface OpcionesMantenimiento {
  tecnicos: { id: number; nombre: string }[]
  tipos: { valor: string; nombre: string }[]
  tareas: { clave: string; nombre: string }[]
}

export interface Candidato {
  id: number
  etiqueta: string
  descripcion: string | null
  sedeId: number | null
  sede: string | null
  persona: string | null
}

export interface GuardarProgramacion {
  nombre: string
  tipo: string
  fechaInicio: string
  fechaFin: string
  tecnicoId: number | null
  mensaje: string
  equipos: { equipoId: number; fecha: string }[]
}

export interface DetalleInforme {
  id: number
  codigo: string | null
  programacionId: number
  programacion: string
  estado: EstadoInforme
  tipo: string
  fechaProgramada: string
  fechaMantenimiento: string | null
  equipo: {
    id: number
    etiqueta: string
    descripcion: string | null
    numeroSerie: string | null
    sede: string | null
    empresa: string | null
  }
  cliente: { personaId: number; nombre: string; dni: string | null; cargo: string | null } | null
  tecnicoId: number | null
  tecnico: string | null
  tareas: Record<string, boolean>
  descripcion: string | null
  accionesRealizadas: string | null
  repuestosUtilizados: string | null
  proximoMantenimiento: string | null
  observacionesCliente: string | null
  motivoRechazo: string | null
  enviadoEn: string | null
  firmadoEn: string | null
  evidencias: { id: number; categoria: string | null; notas: string | null }[]
  firmaTecnico: boolean
  firmaCliente: boolean
  puedeEditar: boolean
  puedeFirmar: boolean
}

/** GET /mios: los informes de quien mira, como usuario del equipo */
export interface MiInforme {
  id: number
  codigo: string | null
  programacion: string
  etiqueta: string
  descripcion: string | null
  fechaProgramada: string
  estado: EstadoInforme
  tecnico: string | null
}

export type VistaMantenimientos = 'ACTIVAS' | 'COMPLETADA' | 'CANCELADA' | 'MIOS'

export interface BusquedaMantenimientos {
  vista?: VistaMantenimientos
  q?: string
  pagina?: number
  /** La programación abierta al lado */
  p?: number
  /** El informe abierto (dentro de la programación o de "Mis mantenimientos") */
  i?: number
}

const VISTAS: VistaMantenimientos[] = ['ACTIVAS', 'COMPLETADA', 'CANCELADA', 'MIOS']

const entero = (valor: unknown) => {
  const n = Number(valor)
  return Number.isInteger(n) && n > 0 ? n : undefined
}

export function validarBusquedaMantenimientos(b: Record<string, unknown>): BusquedaMantenimientos {
  const pagina = entero(b.pagina)
  return {
    vista: VISTAS.includes(b.vista as VistaMantenimientos)
      ? (b.vista as VistaMantenimientos)
      : undefined,
    q: typeof b.q === 'string' && b.q.trim() ? b.q : undefined,
    pagina: pagina && pagina > 1 ? pagina : undefined,
    p: entero(b.p),
    i: entero(b.i),
  }
}

export const TIPOS: Record<string, string> = {
  PREVENTIVO: 'Preventivo',
  CORRECTIVO: 'Correctivo',
  PREDICTIVO: 'Predictivo',
}

export type Tono = 'ok' | 'atencion' | 'peligro' | 'neutro'

export const TONOS: Record<Tono, string> = {
  ok: 'bg-emerald-500/12 text-emerald-700 dark:text-emerald-400',
  atencion: 'bg-amber-500/12 text-amber-800 dark:text-amber-300',
  peligro: 'bg-destructive/10 text-destructive',
  neutro: 'bg-muted text-muted-foreground',
}

/** Color de la barrita de avance, por informe */
export const PUNTOS: Record<Tono, string> = {
  ok: 'bg-emerald-500',
  atencion: 'bg-amber-500',
  peligro: 'bg-red-500',
  neutro: 'bg-border',
}

export const ESTADOS_PROGRAMACION: Record<EstadoProgramacion, { nombre: string; tono: Tono }> = {
  PROGRAMADA: { nombre: 'Programada', tono: 'neutro' },
  EN_CURSO: { nombre: 'En curso', tono: 'atencion' },
  COMPLETADA: { nombre: 'Completada', tono: 'ok' },
  CANCELADA: { nombre: 'Cancelada', tono: 'neutro' },
}

export const ESTADOS_INFORME: Record<EstadoInforme, { nombre: string; tono: Tono }> = {
  PENDIENTE: { nombre: 'Pendiente', tono: 'neutro' },
  POR_FIRMAR: { nombre: 'Por firmar', tono: 'atencion' },
  FIRMADO: { nombre: 'Firmado', tono: 'ok' },
  RECHAZADO: { nombre: 'Rechazado', tono: 'peligro' },
  SIN_FIRMA: { nombre: 'Cerrado sin firma', tono: 'ok' },
  CANCELADO: { nombre: 'Cancelado', tono: 'neutro' },
}

/** "2026-01-05" → Date local (sin el corrimiento de zona de new Date("2026-01-05")) */
const dia = (texto: string) => {
  const [a, m, d] = texto.split('-').map(Number)
  return new Date(a, m - 1, d)
}

const iso = (f: Date) =>
  `${f.getFullYear()}-${String(f.getMonth() + 1).padStart(2, '0')}-${String(f.getDate()).padStart(2, '0')}`

/** Los días de lunes a viernes del periodo (todos, si el periodo es solo de fin de semana) */
export function diasHabiles(inicio: string, fin: string): string[] {
  if (!inicio || !fin || fin < inicio) return []
  const todos: string[] = []
  for (let f = dia(inicio); iso(f) <= fin; f.setDate(f.getDate() + 1)) todos.push(iso(f))
  const habiles = todos.filter((d) => {
    const semana = dia(d).getDay()
    return semana !== 0 && semana !== 6
  })
  return habiles.length ? habiles : todos
}

/** Reparte n equipos en los días hábiles del periodo, parejo y en orden (los primeros, primero) */
export function repartirFechas(inicio: string, fin: string, n: number): string[] {
  const dias = diasHabiles(inicio, fin)
  if (dias.length === 0) return Array.from({ length: n }, () => '')
  return Array.from({ length: n }, (_, i) => dias[Math.floor((i * dias.length) / n)])
}

/** Un informe terminado: firmado, cerrado sin firma o cancelado (así lo cuenta el servidor) */
export const terminado = (estado: EstadoInforme) =>
  estado === 'FIRMADO' || estado === 'SIN_FIRMA' || estado === 'CANCELADO'

/** Tipos, tareas y técnicos: cambian poco */
export const consultaOpciones = {
  queryKey: ['mantenimientos', 'opciones'],
  queryFn: () => api.get<OpcionesMantenimiento>(`${API_MANTENIMIENTOS}/opciones`),
  staleTime: 10 * 60_000,
}
