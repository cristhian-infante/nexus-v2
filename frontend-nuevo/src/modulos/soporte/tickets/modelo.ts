import { api } from '@/nucleo/api'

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
    categoria: string | null
    creador: string | null
    asignado: string | null
    sede: string | null
    creadoEn: string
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
  puede: Partial<
    Record<'gestionar' | 'tomar' | 'comentar' | 'notaInterna' | 'verNotasInternas', boolean>
  >
}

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

/** Una línea del historial del ticket en palabras */
export function cambioDelTicket(h: DetalleTicket['historial'][number]): string {
  switch (h.campo) {
    case 'creado':
      return 'Ticket creado'
    case 'estado':
      return `Estado: ${h.valorAnterior ?? '—'} → ${h.valorNuevo ?? '—'}`
    case 'asignado':
      return h.valorNuevo ? `Asignado a ${h.valorNuevo}` : 'Se quitó el responsable'
    case 'prioridad':
      return `Prioridad: ${h.valorAnterior ?? '—'} → ${h.valorNuevo ?? '—'}`
    case 'solucion':
      return 'Se registró la solución'
    case 'equipo':
      return h.valorNuevo ? `Equipo vinculado: ${h.valorNuevo}` : 'Se quitó el equipo'
    case 'recordatorio':
      return 'Se recordó confirmar la solución'
    default:
      return h.campo
  }
}
