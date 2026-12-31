/** GET /api/panel (Panel.resumen): cada bloque llega solo si el usuario tiene el permiso; si no, null */
export interface ResumenInicio {
  global: boolean
  estadisticas: {
    total: number
    activos: number
    estados: { estado: string; total: number; porcentaje: number }[]
  } | null
  misEquipos: MiEquipo[]
  /** Las que no van en uno de sus equipos */
  misLineas?: MiLinea[]
  acciones: { crearTicket: boolean; crearSolicitud: boolean }
  mios: {
    ticketsActivos: number
    ticketsEsperandoRespuesta: number
    ticketsPorConfirmar: number
    solicitudesEnCurso: number
    solicitudesPorAprobar: number
    actasPorFirmar: number
    mantenimientosPorFirmar: number
    informesBajaPorFirmar: number
    tickets: TicketResumido[]
    solicitudes: SolicitudResumida[]
    porAprobar: SolicitudResumida[]
  }
  soporte: {
    abiertos: number
    sinAsignar: number
    vencidos: number
    misAsignados: number
    creadosHoy: number
    resueltosSemana: number
    /** Los asignados a quien mira, por el plazo que vence antes */
    cola: TicketResumido[]
  } | null
  solicitudesTi: { porAtender: number; enAtencion: number } | null
  /** Los del técnico (o todos, con permiso de ver): sin llenar o rechazados */
  mantenimientos: { atrasados: number; estaSemana: number; porFirmar: number } | null
  actasPapelPorRevisar: number | null
  licencias?: { porVencer: number; vencidas: number } | null
  datosPorRevisar?: { cesadosConEquipos: number; reservasPorRevisar: number } | null
}

export interface MiLinea {
  numero: string
  operador: string
  plan: string
}

export interface MiEquipo {
  asignacionId: number
  etiqueta: string
  tipo: string | null
  fabricante: string | null
  modelo: string | null
  categoria: string | null
  lineaNumero: string | null
  actaId: number | null
  actaPendiente: boolean
}

/** "940000001" → "940 000 001" */
export const numeroLegible = (numero: string): string =>
  /^\d{9}$/.test(numero) ? numero.replace(/(\d{3})(?=\d)/g, '$1 ') : numero

/** Como lo llama la persona: "Motorola Moto g05"; la etiqueta de inventario solo la conoce TI */
export const nombreDeEquipo = (e: Pick<MiEquipo, 'tipo' | 'fabricante' | 'modelo'>): string =>
  [e.fabricante, e.modelo].filter(Boolean).join(' ') || e.tipo || 'Equipo'

export interface TicketResumido {
  id: number
  codigo: string
  titulo: string
  estado: string
  estadoEtiqueta: string
  prioridad: string | null
  categoria: string | null
  icono: string | null
  venceResolucionAt: string | null
  actualizadoAt: string | null
}

export interface SolicitudResumida {
  id: number
  codigo: string
  persona: string
  estado: string
  estadoEtiqueta: string
  creadaAt: string
}

const PASO_TICKET: Record<string, number> = { nuevo: 1, en_progreso: 2, esperando_usuario: 2 }
const PASO_SOLICITUD: Record<string, number> = {
  requiere_atencion: 1,
  pend_filtro: 1,
  pend_jefe: 1,
  pend_gerencia: 1,
  aprobada: 2,
  en_atencion: 3,
  pend_completar: 3,
  completada: 4,
}

/**
 * Cuánto avanzó lo que pidió: un ticket va de recibido a en atención y resuelto; una solicitud, de por aprobar a
 * aprobada, en atención y completada. Null: terminó sin atenderse (rechazada, cancelada) y no hay avance que mostrar.
 */
export function avanceDe(que: 'ticket' | 'solicitud', estado: string) {
  const paso = (que === 'ticket' ? PASO_TICKET : PASO_SOLICITUD)[estado]
  return paso ? { paso, de: que === 'ticket' ? 3 : 4 } : null
}

export interface Aviso {
  titulo: string
  cantidad: number
  to: '/inventario/calidad-datos' | '/software/licencias' | '/operaciones/compras'
  search: Record<string, string>
}

/** Lo del inventario que conviene ver antes de que sea un problema; `sinCompra`: los dejados para completar después */
export function avisosDelInventario(r: ResumenInicio, sinCompra: number): Aviso[] {
  const datos = '/inventario/calidad-datos'
  const avisos: Aviso[] = [
    {
      titulo: 'Personas cesadas con equipos',
      cantidad: r.datosPorRevisar?.cesadosConEquipos ?? 0,
      to: datos,
      search: { r: 'cesados' },
    },
    {
      titulo: 'Reservas por revisar',
      cantidad: r.datosPorRevisar?.reservasPorRevisar ?? 0,
      to: datos,
      search: { r: 'reservas' },
    },
    {
      titulo: 'Licencias vencidas o por vencer',
      cantidad: (r.licencias?.vencidas ?? 0) + (r.licencias?.porVencer ?? 0),
      to: '/software/licencias',
      search: { t: 'vence' },
    },
    {
      titulo: 'Equipos sin su compra o alquiler',
      cantidad: sinCompra,
      to: '/operaciones/compras',
      search: {},
    },
  ]
  return avisos.filter((a) => a.cantidad > 0)
}

/** A dónde lleva una tarjeta: la lista ya filtrada, en la misma pestaña */
export interface Destino {
  to:
    | '/soporte/tickets'
    | '/soporte/solicitudes'
    | '/inventario/actas'
    | '/inventario/mantenimientos'
    | '/inventario/bajas'
  search: Record<string, string>
}

export interface Tarea {
  clave: string
  cantidad: number
  titulo: string
  tono: 'urgente' | 'atencion' | 'normal'
  destino: Destino
  /** Solo se espera a otros (lo que uno pidió): se muestra en "Lo que pediste", no como algo por cerrar */
  espera?: boolean
}

const ORDEN = { urgente: 0, atencion: 1, normal: 2 } as const

/**
 * Lo que la persona tiene que hacer, de lo más urgente a lo menos; sin las que están en cero. TI ve su mesa de
 * ayuda; quien no es TI, el estado de lo que pidió.
 */
export function tareasDe(r: ResumenInicio): Tarea[] {
  const esTi = !!r.soporte
  const t: Tarea[] = []
  const poner = (
    clave: string,
    cantidad: number | null | undefined,
    titulo: string,
    tono: Tarea['tono'],
    destino: Destino,
    espera?: boolean,
  ) => {
    if (cantidad) t.push({ clave, cantidad, titulo, tono, destino, ...(espera && { espera }) })
  }
  if (r.soporte) {
    const s = r.soporte
    poner('vencidos', s.vencidos, 'Tickets vencidos', 'urgente', tickets({ vista: 'vencidos' }))
    poner('sinAsignar', s.sinAsignar, 'Sin asignar', 'atencion', tickets({ vista: 'sin_asignar' }))
    poner('misAsignados', s.misAsignados, 'Asignados a ti', 'normal', tickets({ vista: 'mios' }))
  }
  poner(
    'porAprobar',
    r.mios.solicitudesPorAprobar,
    'Solicitudes por aprobar',
    'atencion',
    solicitudes({ vista: 'por_aprobar' }),
  )
  poner(
    'porAtender',
    r.solicitudesTi?.porAtender,
    'Solicitudes por atender',
    'normal',
    solicitudes({ vista: 'ti' }),
  )
  poner('actas', r.mios.actasPorFirmar, 'Actas por firmar', esTi ? 'normal' : 'atencion', {
    to: '/inventario/actas',
    search: { vista: 'MIAS' },
  })
  poner(
    'mantenimientosPorFirmar',
    r.mios.mantenimientosPorFirmar,
    'Mantenimientos por firmar',
    'atencion',
    { to: '/inventario/mantenimientos', search: { vista: 'MIOS' } },
  )
  poner('bajasPorFirmar', r.mios.informesBajaPorFirmar, 'Informes de baja por firmar', 'atencion', {
    to: '/inventario/bajas',
    search: { vista: 'POR_FIRMAR' },
  })
  poner(
    'mantenimientosAtrasados',
    r.mantenimientos?.atrasados,
    'Mantenimientos atrasados',
    'urgente',
    { to: '/inventario/mantenimientos', search: {} },
  )
  poner(
    'mantenimientosSemana',
    r.mantenimientos?.estaSemana,
    'Mantenimientos esta semana',
    'normal',
    { to: '/inventario/mantenimientos', search: {} },
  )
  poner('papel', r.actasPapelPorRevisar, 'Actas en papel por revisar', 'normal', {
    to: '/inventario/actas',
    search: { vista: 'EN_REVISION' },
  })
  if (!esTi) {
    poner(
      'esperando',
      r.mios.ticketsEsperandoRespuesta,
      'Tickets esperan tu respuesta',
      'atencion',
      tickets({}),
    )
    poner(
      'confirmar',
      r.mios.ticketsPorConfirmar,
      'Confirma si se resolvió',
      'atencion',
      tickets({}),
    )
    poner('ticketsActivos', r.mios.ticketsActivos, 'Tickets abiertos', 'normal', tickets({}), true)
    poner(
      'enCurso',
      r.mios.solicitudesEnCurso,
      r.mios.solicitudesEnCurso === 1 ? 'Solicitud en curso' : 'Solicitudes en curso',
      'normal',
      solicitudes({ vista: 'mias' }),
      true,
    )
  }
  return t.sort((a, b) => ORDEN[a.tono] - ORDEN[b.tono])
}

function tickets(search: Record<string, string>): Destino {
  return { to: '/soporte/tickets', search }
}

function solicitudes(search: Record<string, string>): Destino {
  return { to: '/soporte/solicitudes', search }
}
