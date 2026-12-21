import { AppWindow, Bot, Database, Laptop, Mail, type LucideIcon } from 'lucide-react'
import { api } from '@/nucleo/api'
import type { Pagina } from '@/nucleo/pagina'

/** Base de la API de solicitudes (SolicitudController) */
export const API_SOLICITUDES = '/api/soporte/solicitudes'

export interface Opcion {
  valor: string
  etiqueta: string
}

export type EstadoSolicitud =
  | 'requiere_atencion'
  | 'pend_filtro'
  | 'pend_jefe'
  | 'pend_gerencia'
  | 'aprobada'
  | 'en_atencion'
  | 'pend_completar'
  | 'completada'
  | 'rechazada'
  | 'cancelada'

/** Las bandejas (SolicitudConsultas.VISTAS); esperan, sin_aprobador, ti, en_atencion y todas son de TI */
export type VistaSolicitudes =
  | 'mias'
  | 'por_aprobar'
  | 'completadas'
  | 'esperan'
  | 'sin_aprobador'
  | 'ti'
  | 'en_atencion'
  | 'todas'

export type Bloque = 'correo' | 'siga' | 'sap' | 'ia' | 'equipo'

/** Una fila de la bandeja (SolicitudConsultas.Fila) */
export interface FilaSolicitud {
  id: number
  codigo: string
  personaNombre: string
  solicitante: string | null
  area: string | null
  estado: EstadoSolicitud
  estadoEtiqueta: string
  resumen: string
  aprobadorActual: string | null
  filtro: string | null
  jefe: string | null
  gerente: string | null
  tecnico: string | null
  creadaEn: string
  esperaDesde: string | null
  /** Minutos de oficina que lleva esperando (lunes a viernes, 8:00 a 18:00) */
  minutosEspera: number | null
  puedoAprobar: boolean
  paraQuien: 'para_mi' | 'ingreso_nuevo'
}

export interface Bandeja {
  solicitudes: Pagina<FilaSolicitud>
  vista: VistaSolicitudes
  esTi: boolean
  resumen: {
    porAprobar: number
    miasActivas: number
    completadas: number
    esperanAprobacion: number | null
    esperanAtrasadas: number | null
    sinAprobador: number | null
    tiSinTomar: number | null
    tiEnAtencion: number | null
    enAtencionMias: number | null
    todas: number | null
  }
}

/** Una tarea de TI al atender: una por cada cosa pedida (SolicitudConsultas.Tarea) */
export interface TareaSolicitud {
  id: number
  bloque: Bloque
  titulo: string
  hecha: boolean
  hechaPor: string | null
  hechaEn: string | null
  item: string | null
  /** Se hace eligiendo un equipo del inventario (se marca sola) */
  conEquipo: boolean
  tipoActivoId: number | null
  tipoEquipo: string | null
  asignacionId: number | null
  equipo: string | null
  equipoDescripcion: string | null
  actaId: number | null
  actaCodigo: string | null
  actaEstado: string | null
  entregada: boolean
  porLlegarFecha: string | null
  porLlegarNota: string | null
}

export interface Bloques {
  correo: { tipo: string; licencias: string[]; detalle: string | null } | null
  siga: {
    empresas: string[]
    accesos: { modulo: string | null; permiso: string }[]
    detalle: string | null
  } | null
  sap: { empresas: string[]; modo: string; detalle: string | null } | null
  ia: { items: string[]; detalle: string | null } | null
  equipo: { items: string[]; detalle: string | null } | null
}

export interface HistorialSolicitud {
  id: number
  accion: string
  detalle: string | null
  usuario: string | null
  creadaEn: string
}

/** La solicitud completa (SolicitudConsultas.Detalle) */
export interface DetalleSolicitud extends Omit<FilaSolicitud, 'puedoAprobar'> {
  paraQuienEtiqueta: string
  fechaIngreso: string | null
  documento: string | null
  cargo: string | null
  empresa: string | null
  sede: string | null
  supervisor: string | null
  contacto: string | null
  solicitanteCorreo: string | null
  aprobadaFiltroEn: string | null
  aprobadaJefeEn: string | null
  aprobadaGerenteEn: string | null
  autoaprobada: boolean
  rechazadaPor: string | null
  motivoRechazo: string | null
  enAtencionEn: string | null
  completadaEn: string | null
  notasAtencion: string | null
  bloques: Bloques
  pideEquipos: boolean
  historial: HistorialSolicitud[]
  puede: {
    aprobar: boolean
    cancelar: boolean
    atender: boolean
    completar: boolean
    redirigir: boolean
    reabrir: boolean
    asignar: boolean
  }
  tecnicos: { id: number; nombre: string }[]
  areasParaRedirigir: { id: number; nombre: string }[]
  personaId: number | null
  tareas: TareaSolicitud[]
}

/** Lo que trae GET /formulario (SolicitudConsultas.Formulario) */
export interface FormularioSolicitud {
  areas: {
    id: number
    nombre: string
    filtro: string | null
    jefe: string | null
    gerente: string | null
  }[]
  areaSugerida: number | null
  empresas: {
    id: number
    razonSocial: string
    abreviatura: string | null
    aplicaSiga: boolean
    aplicaSap: boolean
  }[]
  sedes: { id: number; nombre: string }[]
  modulosSiga: { id: number; nombre: string }[]
  yo: {
    nombre: string
    documento: string | null
    cargo: string | null
    empresaId: number | null
    sedeId: number | null
    areaAd: string | null
    jefe: string | null
    gerente: string | null
    gerenteEnNexus: boolean
  }
  opciones: Record<
    | 'paraQuien'
    | 'tiposCorreo'
    | 'licencias'
    | 'permisosSiga'
    | 'modosSap'
    | 'herramientasIa'
    | 'equipos'
    | 'telefonia',
    Opcion[]
  >
}

export const consultaSolicitud = (id: number) => ({
  queryKey: ['solicitudes', 'detalle', id],
  queryFn: () => api.get<DetalleSolicitud>(`${API_SOLICITUDES}/${id}`),
})

export const BLOQUES: Record<Bloque, { titulo: string; descripcion: string; icono: LucideIcon }> = {
  correo: {
    titulo: 'Correo y licencias',
    descripcion: 'Cuenta, Power BI, Project, Visio',
    icono: Mail,
  },
  siga: { titulo: 'Accesos a SIGA', descripcion: 'Módulos y su permiso', icono: Database },
  sap: { titulo: 'Acceso a SAP', descripcion: 'Sociedades y modo', icono: AppWindow },
  ia: { titulo: 'Cuentas de IA', descripcion: 'Claude, ChatGPT, Gemini, Copilot', icono: Bot },
  equipo: {
    titulo: 'Equipos y telefonía',
    descripcion: 'Laptop, PC, celular, línea',
    icono: Laptop,
  },
}

export const LISTA_BLOQUES = Object.keys(BLOQUES) as Bloque[]

const AMBAR = 'bg-amber-500/15 text-amber-800 dark:text-amber-300'
const INDIGO = 'bg-indigo-500/12 text-indigo-700 dark:text-indigo-300'
const ROJO = 'bg-red-500/12 text-red-700 dark:text-red-300'

/** El estado en pocas palabras y su color */
export const ESTADOS: Record<EstadoSolicitud, { titulo: string; tono: string }> = {
  requiere_atencion: { titulo: 'Sin aprobador', tono: ROJO },
  pend_filtro: { titulo: 'Espera al filtro', tono: AMBAR },
  pend_jefe: { titulo: 'Espera al jefe', tono: AMBAR },
  pend_gerencia: { titulo: 'Espera al gerente', tono: AMBAR },
  aprobada: { titulo: 'Lista para TI', tono: 'bg-sky-500/12 text-sky-700 dark:text-sky-300' },
  en_atencion: { titulo: 'En atención', tono: INDIGO },
  pend_completar: { titulo: 'Por completar', tono: INDIGO },
  completada: {
    titulo: 'Completada',
    tono: 'bg-emerald-500/12 text-emerald-700 dark:text-emerald-300',
  },
  rechazada: { titulo: 'Rechazada', tono: ROJO },
  cancelada: { titulo: 'Cancelada', tono: 'bg-muted text-muted-foreground' },
}

export const ESPERA_APROBACION: readonly EstadoSolicitud[] = [
  'pend_filtro',
  'pend_jefe',
  'pend_gerencia',
]

/** Las vistas que se ofrecen: TI ve su cola; quien aprueba, lo suyo por aprobar; el resto, las suyas */
export function vistasDe(b: Pick<Bandeja, 'esTi' | 'resumen'>): {
  id: VistaSolicitudes
  titulo: string
  cuenta: number | null
}[] {
  const r = b.resumen
  const porAprobar = r.porAprobar
    ? [{ id: 'por_aprobar' as const, titulo: 'Por aprobar', cuenta: r.porAprobar }]
    : []
  const mias = { id: 'mias' as const, titulo: 'Mis solicitudes', cuenta: r.miasActivas }
  if (b.esTi) {
    return [
      { id: 'ti', titulo: 'Por atender', cuenta: r.tiSinTomar },
      ...(r.sinAprobador
        ? [{ id: 'sin_aprobador' as const, titulo: 'Sin aprobador', cuenta: r.sinAprobador }]
        : []),
      { id: 'en_atencion', titulo: 'En atención', cuenta: r.tiEnAtencion },
      { id: 'esperan', titulo: 'Esperan aprobación', cuenta: r.esperanAprobacion },
      ...porAprobar,
      mias,
      { id: 'todas', titulo: 'Todas', cuenta: r.todas },
    ]
  }
  return [...porAprobar, mias]
}

export interface BusquedaSolicitudes {
  vista?: VistaSolicitudes
  q?: string
  pagina?: number
  /** La solicitud abierta al lado */
  s?: number
}

const VISTAS_VALIDAS: readonly string[] = [
  'mias',
  'por_aprobar',
  'completadas',
  'esperan',
  'sin_aprobador',
  'ti',
  'en_atencion',
  'todas',
]

export function validarBusquedaSolicitudes(b: Record<string, unknown>): BusquedaSolicitudes {
  const numero = (v: unknown) => {
    const n = Number(v)
    return Number.isInteger(n) && n > 0 ? n : undefined
  }
  return {
    vista:
      typeof b.vista === 'string' && VISTAS_VALIDAS.includes(b.vista)
        ? (b.vista as VistaSolicitudes)
        : undefined,
    q: typeof b.q === 'string' && b.q ? b.q : undefined,
    pagina: numero(b.pagina),
    s: numero(b.s),
  }
}

/** "2 h", "3 días": cuánto lleva esperando, en horas de oficina (10 h por día) */
export function espera(minutos: number | null): string | null {
  if (minutos === null) return null
  if (minutos < 60) return `${Math.max(1, minutos)} min`
  const horas = Math.round(minutos / 60)
  if (horas < 10) return `${horas} h`
  const dias = Math.round(minutos / 600)
  return dias === 1 ? '1 día' : `${dias} días`
}

export type EstadoPaso = 'aprobado' | 'ahora' | 'rechazado' | 'despues'

export interface PasoAprobacion {
  rol: 'Primer filtro' | 'Jefe' | 'Gerente'
  nombre: string
  estado: EstadoPaso
  /** Cuándo aprobó */
  en: string | null
}

/**
 * Los pasos de aprobación en orden (primer filtro, jefe, gerente), solo los que aplican: los que aprobaron, el de
 * turno y los que vienen. Un paso que se saltó (p. ej. el jefe que ya no aprueba) no se muestra.
 */
export function pasosDeAprobacion(
  d: Pick<
    DetalleSolicitud,
    | 'estado'
    | 'filtro'
    | 'jefe'
    | 'gerente'
    | 'aprobadaFiltroEn'
    | 'aprobadaJefeEn'
    | 'aprobadaGerenteEn'
    | 'rechazadaPor'
  >,
): PasoAprobacion[] {
  const turno: Partial<Record<EstadoSolicitud, number>> = {
    pend_filtro: 0,
    pend_jefe: 1,
    pend_gerencia: 2,
  }
  const actual = turno[d.estado] ?? -1
  const candidatos = [
    { rol: 'Primer filtro' as const, nombre: d.filtro, en: d.aprobadaFiltroEn },
    { rol: 'Jefe' as const, nombre: d.jefe, en: d.aprobadaJefeEn },
    { rol: 'Gerente' as const, nombre: d.gerente, en: d.aprobadaGerenteEn },
  ]
  const pasos: PasoAprobacion[] = []
  candidatos.forEach((c, i) => {
    if (!c.nombre) return
    if (c.en) pasos.push({ rol: c.rol, nombre: c.nombre, estado: 'aprobado', en: c.en })
    else if (d.estado === 'rechazada' && d.rechazadaPor === c.nombre) {
      pasos.push({ rol: c.rol, nombre: c.nombre, estado: 'rechazado', en: null })
    } else if (i === actual) pasos.push({ rol: c.rol, nombre: c.nombre, estado: 'ahora', en: null })
    else if (actual >= 0 && i > actual) {
      pasos.push({ rol: c.rol, nombre: c.nombre, estado: 'despues', en: null })
    }
  })
  return pasos
}

/** Lo pedido en etiquetas cortas: "Correo", "SIGA: Logística", "Laptop"… */
export function loPedido(d: Pick<DetalleSolicitud, 'bloques'>): string[] {
  const b = d.bloques
  const lista: string[] = []
  if (b.correo) {
    lista.push(b.correo.licencias.length ? `Correo + ${b.correo.licencias.join(', ')}` : 'Correo')
  }
  if (b.siga) {
    const modulos = b.siga.accesos.map((a) => a.modulo).filter(Boolean)
    lista.push(modulos.length ? `SIGA: ${modulos.join(', ')}` : 'SIGA')
  }
  if (b.sap) lista.push('SAP')
  if (b.ia) lista.push(...b.ia.items)
  if (b.equipo) lista.push(...b.equipo.items)
  return lista
}
