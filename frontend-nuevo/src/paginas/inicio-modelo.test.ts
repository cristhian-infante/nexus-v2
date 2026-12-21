import { describe, expect, it } from 'vitest'
import { resumenDeTareas, tareasDe, type ResumenInicio } from './inicio-modelo'

const resumen = (cambios: Partial<ResumenInicio> = {}): ResumenInicio => ({
  global: false,
  estadisticas: null,
  misEquipos: [],
  acciones: { crearTicket: true, crearSolicitud: true },
  mios: {
    ticketsActivos: 0,
    ticketsEsperandoRespuesta: 0,
    ticketsPorConfirmar: 0,
    solicitudesEnCurso: 0,
    solicitudesPorAprobar: 0,
    actasPorFirmar: 0,
    mantenimientosPorFirmar: 0,
    informesBajaPorFirmar: 0,
    tickets: [],
    solicitudes: [],
    porAprobar: [],
  },
  soporte: null,
  solicitudesTi: null,
  mantenimientos: null,
  actasPapelPorRevisar: null,
  ...cambios,
})

describe('lo que cada uno tiene por hacer en Inicio', () => {
  it('pide firmar los informes de mantenimiento y de baja, y a TI le avisa los mantenimientos atrasados', () => {
    const r = resumen({
      mios: { ...resumen().mios, mantenimientosPorFirmar: 1, informesBajaPorFirmar: 2 },
      mantenimientos: { atrasados: 3, estaSemana: 0, porFirmar: 4 },
    })
    expect(tareasDe(r).map((t) => [t.clave, t.cantidad, t.destino.to])).toEqual([
      ['mantenimientosAtrasados', 3, '/inventario/mantenimientos'],
      ['mantenimientosPorFirmar', 1, '/inventario/mantenimientos'],
      ['bajasPorFirmar', 2, '/inventario/bajas'],
    ])
  })

  it('a TI le pone primero los vencidos, luego lo que pide atención, y oculta lo que está en cero', () => {
    const r = resumen({
      soporte: {
        abiertos: 9,
        sinAsignar: 4,
        vencidos: 8,
        misAsignados: 5,
        creadosHoy: 2,
        resueltosSemana: 2,
        cola: [],
      },
      solicitudesTi: { porAtender: 2, enAtencion: 1 },
      actasPapelPorRevisar: 0,
      mios: { ...resumen().mios, actasPorFirmar: 5, ticketsActivos: 4 },
    })
    const tareas = tareasDe(r)
    expect(tareas.map((t) => [t.clave, t.cantidad])).toEqual([
      ['vencidos', 8],
      ['sinAsignar', 4],
      ['misAsignados', 5],
      ['porAtender', 2],
      ['actas', 5],
    ])
    expect(tareas[0].destino).toEqual({ to: '/soporte/tickets', search: { vista: 'vencidos' } })
    expect(resumenDeTareas(tareas)).toBe('5 cosas por hacer; lo primero: 8 tickets vencidos.')
  })

  it('a quien no es TI le muestra lo suyo: actas, aprobaciones y lo que pidió', () => {
    const r = resumen({
      mios: {
        ...resumen().mios,
        actasPorFirmar: 1,
        solicitudesPorAprobar: 3,
        ticketsActivos: 2,
        solicitudesEnCurso: 1,
      },
    })
    expect(tareasDe(r).map((t) => t.titulo)).toEqual([
      'Solicitudes por aprobar',
      'Actas por firmar',
      'Tickets abiertos',
      'Solicitud en curso',
    ])
  })

  it('sin nada pendiente, todo al día', () => {
    expect(tareasDe(resumen())).toEqual([])
    expect(resumenDeTareas([])).toBe('Todo al día: no tienes nada pendiente.')
  })
})
