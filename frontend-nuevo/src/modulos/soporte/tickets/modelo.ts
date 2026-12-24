import { queryOptions } from '@tanstack/react-query'
import { toast } from 'sonner'
import { api, ErrorApi } from '@/nucleo/api'
import type { Pagina } from '@/nucleo/pagina'
import {
  ArrowRightLeft,
  BellRing,
  CircleCheck,
  Flag,
  Laptop,
  Lock,
  RotateCcw,
  UserCheck,
  UserMinus,
  type LucideIcon,
} from 'lucide-react'

export const API_TICKETS = '/api/soporte/tickets'

export type EstadoTicket = 'nuevo' | 'en_progreso' | 'esperando_usuario' | 'resuelto' | 'cerrado'

/** Los estados en que el ticket sigue en atención */
export const ESTADOS_ABIERTOS: EstadoTicket[] = ['nuevo', 'en_progreso', 'esperando_usuario']

/** El plazo de resolución del ticket, como lo calcula el backend (Sla.Resolucion) */
export interface PlazoTicket {
  estado:
    'a_tiempo' | 'por_vencer' | 'vencida' | 'pausada' | 'sin_plazo' | 'cumplida' | 'incumplida'
  venceEn: string | null
}

export interface AdjuntoTicket {
  id: number
  nombre: string
  mime: string
  tamano: number
  esImagen: boolean
}

/** GET /api/soporte/tickets/{id}: el ticket, su conversación, su historial y lo que puede hacer quien lo mira */
export interface DetalleTicket {
  ticket: {
    id: number
    codigo: string
    titulo: string
    estado: EstadoTicket
    estadoEtiqueta: string
    prioridad: string
    prioridadEtiqueta: string
    grupo: 'soporte' | 'apps'
    grupoEtiqueta: string
    categoria: string | null
    categoriaIcono: string | null
    creador: string | null
    asignado: string | null
    asignadoId: number | null
    sede: string | null
    creadoEn: string
    moduloSiga: string | null
    actualizacionSiga: string | null
    aplicacion: string | null
    cierreAutomaticoEn: string | null
    descripcion: string | null
    problema: string | null
    solucion: string | null
    equipo: { id: number; etiqueta: string; tipo: string | null; modelo: string | null } | null
    resueltoEn: string | null
    cerradoEn: string | null
    sla: { resolucion: PlazoTicket | null } | null
    adjuntos: AdjuntoTicket[]
  }
  comentarios: {
    id: number
    cuerpo: string | null
    esInterno: boolean
    autor: string | null
    esMio: boolean
    esDeQuienReporto: boolean
    creadoEn: string
    adjuntos: AdjuntoTicket[]
  }[]
  historial: {
    id: number
    campo: string
    valorAnterior: string | null
    valorNuevo: string | null
    usuario: string | null
    creadoEn: string
  }[]
  puede: Partial<Record<AccionTicket, boolean>>
  tecnicos: { id: number; name: string }[]
  limitesAdjuntos: { maxArchivos: number; maxKb: number; extensiones: string[] } | null
  /** El equipo del ticket con sus accesos remotos (solo TI y el responsable) */
  conexionRemota: {
    id: number
    etiqueta: string
    descripcion: string | null
    nombrePc: string | null
    ip: string | null
    accesos: { herramienta: string; codigo: string }[]
  } | null
}

export type AccionTicket =
  | 'gestionar'
  | 'tomar'
  | 'asignar'
  | 'cerrar'
  | 'comentar'
  | 'notaInterna'
  | 'verNotasInternas'
  | 'confirmar'
  | 'reabrir'

/** El detalle de un ticket: lo comparten la vista rápida y, más adelante, la bandeja */
export const consultaTicket = (id: string) => ({
  queryKey: ['tickets', 'detalle', id],
  queryFn: () => api.get<DetalleTicket>(`${API_TICKETS}/${encodeURIComponent(id)}`),
})

/** Cuánto falta (o cuánto pasó): "3 h", "2 días", "15 min" */
function lapso(milisegundos: number): string {
  const minutos = Math.max(1, Math.round(Math.abs(milisegundos) / 60_000))
  if (minutos < 60) return `${minutos} min`
  const horas = Math.round(minutos / 60)
  if (horas < 48) return `${horas} h`
  const dias = Math.round(horas / 24)
  return `${dias} ${dias === 1 ? 'día' : 'días'}`
}

/** El plazo de resolución de un ticket abierto, para mostrarlo: vencido, por vencer, a tiempo o en pausa */
export function plazoDelTicket(
  sla: PlazoTicket | null | undefined,
  ahora = new Date(),
): { texto: string; tono: 'vencido' | 'alerta' | 'normal' } | null {
  if (!sla) return null
  if (sla.estado === 'pausada') return { texto: 'Plazo en pausa', tono: 'normal' }
  if (!sla.venceEn || !['a_tiempo', 'por_vencer', 'vencida'].includes(sla.estado)) return null
  const resta = new Date(sla.venceEn).getTime() - ahora.getTime()
  if (sla.estado === 'vencida' || resta <= 0) {
    return { texto: `Vencido hace ${lapso(resta)}`, tono: 'vencido' }
  }
  return {
    texto: `Vence en ${lapso(resta)}`,
    tono: sla.estado === 'por_vencer' ? 'alerta' : 'normal',
  }
}

const primerNombre = (nombre: string | null) => nombre?.split(' ')[0] ?? 'Alguien'

/**
 * Un hito del historial en palabras simples, para la conversación. Los cambios de estado automáticos (al responder, el
 * ticket pasa solo a "Esperando usuario" o "En atención") no se muestran: el estado ya se ve arriba.
 */
export function hitoDelTicket(
  h: DetalleTicket['historial'][number],
): { icono: LucideIcon; texto: string } | null {
  const quien = primerNombre(h.usuario)
  switch (h.campo) {
    case 'asignado':
      if (!h.valorNuevo) return { icono: UserMinus, texto: 'Se quitó el responsable' }
      return h.valorNuevo === h.usuario
        ? { icono: UserCheck, texto: `${quien} tomó el ticket` }
        : { icono: ArrowRightLeft, texto: `Pasó a ${h.valorNuevo}` }
    case 'estado':
      if (h.valorNuevo === 'Resuelto') {
        return { icono: CircleCheck, texto: `${quien} lo marcó como resuelto` }
      }
      if (h.valorNuevo === 'Cerrado') return { icono: Lock, texto: 'Ticket cerrado' }
      if (h.valorAnterior === 'Resuelto' || h.valorAnterior === 'Cerrado') {
        return { icono: RotateCcw, texto: `${quien} lo reabrió` }
      }
      return null
    case 'prioridad':
      return { icono: Flag, texto: `Prioridad: ${h.valorNuevo?.toLowerCase() ?? '—'}` }
    case 'equipo':
      return {
        icono: Laptop,
        texto: h.valorNuevo ? `Se vinculó el equipo ${h.valorNuevo}` : 'Se quitó el equipo',
      }
    case 'recordatorio':
      return { icono: BellRing, texto: 'Se le recordó confirmar la solución' }
    default:
      return null
  }
}

// ── Bandeja ────────────────────────────────────────────────────────────────

/** Una fila de la bandeja (TicketConsultas.Resumen) */
export interface ResumenTicket {
  id: number
  codigo: string
  titulo: string
  grupo: 'soporte' | 'apps'
  estado: EstadoTicket
  estadoEtiqueta: string
  prioridad: Prioridad
  prioridadEtiqueta: string
  categoria: string | null
  categoriaIcono: string | null
  creador: string | null
  asignado: string | null
  asignadoId: number | null
  sede: string | null
  creadoEn: string
  actualizadoEn: string
  respuestas: number
  sla: PlazoTicket | null
}

export interface TecnicoConCarga {
  id: number
  name: string
  /** Tickets activos asignados */
  activos: number
}

export interface Bandeja {
  tickets: Pagina<ResumenTicket>
  esTi: boolean
  puedeRepartir: boolean
  puedeCrear: boolean
  tecnicos: TecnicoConCarga[]
  resumen: {
    activos: number
    resueltosPorConfirmar: number
    asignados: number | null
    sinAsignar: number | null
    vencidos: number | null
    cerrados: number
    enEspera: number | null
    resueltosHoy: number | null
    resueltosHoyATiempo: number | null
  }
}

export type Prioridad = 'critica' | 'alta' | 'media' | 'baja'

export const PRIORIDADES: { valor: Prioridad; titulo: string; color: string }[] = [
  { valor: 'critica', titulo: 'Crítica', color: 'bg-red-600' },
  { valor: 'alta', titulo: 'Alta', color: 'bg-orange-500' },
  { valor: 'media', titulo: 'Media', color: 'bg-amber-500' },
  { valor: 'baja', titulo: 'Baja', color: 'bg-zinc-400' },
]

export const colorDePrioridad = (p: string) =>
  PRIORIDADES.find((x) => x.valor === p)?.color ?? 'bg-zinc-400'

/** Las vistas de trabajo de la bandeja: cada una es un pedido a la API */
export const VISTAS = [
  {
    id: 'mios',
    titulo: 'Asignados a mí',
    grupo: 'mio',
    api: { vista: 'asignados', estado: 'activos' },
  },
  {
    id: 'esperando',
    titulo: 'Esperando usuario',
    grupo: 'mio',
    api: { vista: 'asignados', estado: 'esperando_usuario' },
  },
  {
    id: 'confirmar',
    titulo: 'Por confirmar',
    grupo: 'mio',
    api: { vista: 'asignados', estado: 'resuelto' },
  },
  { id: 'sin_asignar', titulo: 'Sin asignar', grupo: 'ti', api: { vista: 'sin_asignar' } },
  { id: 'vencidos', titulo: 'Vencidos', grupo: 'ti', api: { vista: 'vencidos' } },
  { id: 'activos', titulo: 'Todos los activos', grupo: 'ti', api: { estado: 'activos' } },
  { id: 'cerrados', titulo: 'Cerrados', grupo: 'ti', api: { estado: 'resuelto,cerrado' } },
] as const

export type VistaBandeja = (typeof VISTAS)[number]['id']

/** El estado de la bandeja vive en la URL: al volver, recargar o compartir se ve lo mismo */
export interface BusquedaTickets {
  vista?: VistaBandeja
  q?: string
  prioridad?: string
  grupo?: string
  categoria?: string
  responsable?: string
  sede?: string
  pagina?: number
  /** El ticket abierto al lado */
  t?: number
  /** Llega con el formulario de nuevo ticket abierto (el acceso directo de la app en el celular) */
  nuevo?: true
}

const texto = (valor: unknown) =>
  typeof valor === 'string' && valor.trim() ? valor.trim() : undefined

export function validarBusquedaTickets(search: Record<string, unknown>): BusquedaTickets {
  const pagina = Number(search.pagina)
  const abierto = Number(search.t)
  const vista = texto(search.vista)
  return {
    vista: VISTAS.some((v) => v.id === vista) ? (vista as VistaBandeja) : undefined,
    q: texto(search.q),
    prioridad: texto(search.prioridad),
    grupo: texto(search.grupo),
    categoria: texto(search.categoria),
    responsable: texto(search.responsable),
    sede: texto(search.sede),
    pagina: Number.isInteger(pagina) && pagina > 1 ? pagina : undefined,
    t: Number.isInteger(abierto) && abierto > 0 ? abierto : undefined,
    nuevo: search.nuevo === true || search.nuevo === 'true' ? true : undefined,
  }
}

/** Lo que la búsqueda le pide a la API. Quien no es TI ve todos los suyos (la API ya los acota) */
export function parametrosBandeja(
  b: BusquedaTickets,
  esTi: boolean,
): Record<string, string | undefined> {
  const vista = VISTAS.find((v) => v.id === (b.vista ?? 'mios'))!
  return {
    ...(esTi ? vista.api : {}),
    busqueda: b.q,
    prioridad: b.prioridad,
    grupo: b.grupo,
    categoria: b.categoria,
    responsable: esTi ? b.responsable : undefined,
    sede: esTi ? b.sede : undefined,
    pagina: b.pagina ? String(b.pagina) : undefined,
    orden: 'urgencia',
  }
}

/** En qué grupo de la lista va un ticket: lo vencido arriba, lo cerrado al final */
export type GrupoUrgencia =
  'vencidos' | 'por_vencer' | 'a_tiempo' | 'sin_plazo' | 'en_pausa' | 'por_confirmar' | 'cerrados'

export const GRUPOS_URGENCIA: Record<GrupoUrgencia, string> = {
  vencidos: 'Vencidos',
  por_vencer: 'Por vencer',
  a_tiempo: 'A tiempo',
  sin_plazo: 'Sin plazo',
  en_pausa: 'En pausa · esperando al usuario',
  por_confirmar: 'Esperando confirmación',
  cerrados: 'Cerrados',
}

export function grupoDeUrgencia(t: Pick<ResumenTicket, 'estado' | 'sla'>): GrupoUrgencia {
  if (t.estado === 'cerrado') return 'cerrados'
  if (t.estado === 'resuelto') return 'por_confirmar'
  if (t.estado === 'esperando_usuario' || t.sla?.estado === 'pausada') return 'en_pausa'
  switch (t.sla?.estado) {
    case 'vencida':
      return 'vencidos'
    case 'por_vencer':
      return 'por_vencer'
    case 'a_tiempo':
      return 'a_tiempo'
    default:
      return 'sin_plazo'
  }
}

/** Cuánto del plazo de resolución ya se usó (0–100), para la barra; sin plazo, null */
export function plazoUsado(creadoEn: string, sla: PlazoTicket | null, ahora = new Date()) {
  if (!sla?.venceEn) return null
  const inicio = new Date(creadoEn).getTime()
  const fin = new Date(sla.venceEn).getTime()
  if (fin <= inicio) return 100
  return Math.min(100, Math.max(0, ((ahora.getTime() - inicio) / (fin - inicio)) * 100))
}

// Respuestas rápidas

export const API_RESPUESTAS = '/api/soporte/respuestas-rapidas'

export interface RespuestaRapida {
  id: number
  titulo: string
  cuerpo: string
}

export const consultaRespuestas = queryOptions({
  queryKey: ['tickets', 'respuestas-rapidas'],
  queryFn: () => api.get<RespuestaRapida[]>(API_RESPUESTAS),
  staleTime: 5 * 60_000,
})

/** Lo que se completa al usar una respuesta: {nombre} (el primer nombre de quien reportó), {codigo} y {tecnico} */
export interface DatosParaCompletar {
  nombre: string | null
  codigo: string
  tecnico: string
}

export function completar(cuerpo: string, datos: DatosParaCompletar) {
  const primero = datos.nombre?.trim().split(/\s+/)[0] ?? ''
  const nombre = primero ? primero[0].toUpperCase() + primero.slice(1).toLowerCase() : ''
  return cuerpo
    .replaceAll('{nombre}', nombre)
    .replaceAll('{codigo}', datos.codigo)
    .replaceAll('{tecnico}', datos.tecnico)
    .replace(/ ,/g, ',')
}

// Acciones en lote

/**
 * Hace lo mismo con varios tickets: uno por uno con la API de siempre (cada ticket valida y avisa como si se hiciera
 * a mano). Dice cuántos salieron y cuáles no, con el motivo. Devuelve los que salieron.
 */
export async function hacerEnLote(
  tickets: ResumenTicket[],
  accion: (t: ResumenTicket) => Promise<unknown>,
  hecho: (n: number) => string,
) {
  const resultados = await Promise.allSettled(tickets.map((t) => accion(t)))
  const salieron = tickets.filter((_, i) => resultados[i].status === 'fulfilled')
  const fallaron = tickets.flatMap((t, i) => {
    const r = resultados[i]
    return r.status === 'rejected' ? [`${t.codigo}: ${ErrorApi.desde(r.reason).message}`] : []
  })
  if (salieron.length) toast.success(hecho(salieron.length))
  if (fallaron.length) {
    toast.error(
      fallaron.length === 1
        ? 'Un ticket no se pudo cambiar'
        : `${fallaron.length} tickets no se pudieron cambiar`,
      { description: fallaron.join('\n'), duration: 10_000 },
    )
  }
  return salieron
}
