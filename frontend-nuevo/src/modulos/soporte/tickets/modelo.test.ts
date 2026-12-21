import { describe, expect, it, vi } from 'vitest'
import {
  completar,
  grupoDeUrgencia,
  hacerEnLote,
  parametrosBandeja,
  plazoUsado,
  validarBusquedaTickets,
  hitoDelTicket,
} from './modelo'

describe('bandeja de tickets', () => {
  it('cada vista pide lo suyo a la API, siempre por urgencia; quien no es TI pide solo los suyos', () => {
    expect(parametrosBandeja({}, true)).toMatchObject({
      vista: 'asignados',
      estado: 'activos',
      orden: 'urgencia',
    })
    expect(parametrosBandeja({ vista: 'confirmar' }, true)).toMatchObject({
      vista: 'asignados',
      estado: 'resuelto',
    })
    expect(parametrosBandeja({ vista: 'sin_asignar', sede: '3', pagina: 2 }, true)).toMatchObject({
      vista: 'sin_asignar',
      sede: '3',
      pagina: '2',
    })
    const deQuienReporta = parametrosBandeja(
      { vista: 'vencidos', sede: '3', q: 'impresora' },
      false,
    )
    expect(deQuienReporta).toMatchObject({ busqueda: 'impresora', orden: 'urgencia' })
    expect(deQuienReporta.vista).toBeUndefined()
    expect(deQuienReporta.sede).toBeUndefined()
  })

  it('la URL solo acepta vistas, páginas y tickets válidos', () => {
    expect(validarBusquedaTickets({ vista: 'vencidos', pagina: '3', t: '12' })).toMatchObject({
      vista: 'vencidos',
      pagina: 3,
      t: 12,
    })
    expect(validarBusquedaTickets({ vista: 'otra', pagina: '1', t: 'x', q: '  ' })).toEqual({
      vista: undefined,
      q: undefined,
      prioridad: undefined,
      grupo: undefined,
      categoria: undefined,
      responsable: undefined,
      sede: undefined,
      pagina: undefined,
      t: undefined,
    })
  })

  it('agrupa por urgencia: vencido, por vencer, en pausa, por confirmar y cerrado', () => {
    const plazo = (estado: 'vencida' | 'por_vencer' | 'a_tiempo' | 'pausada') => ({
      estado,
      venceEn: null,
    })
    expect(grupoDeUrgencia({ estado: 'en_progreso', sla: plazo('vencida') })).toBe('vencidos')
    expect(grupoDeUrgencia({ estado: 'nuevo', sla: plazo('por_vencer') })).toBe('por_vencer')
    expect(grupoDeUrgencia({ estado: 'en_progreso', sla: plazo('a_tiempo') })).toBe('a_tiempo')
    expect(grupoDeUrgencia({ estado: 'esperando_usuario', sla: plazo('pausada') })).toBe('en_pausa')
    expect(grupoDeUrgencia({ estado: 'resuelto', sla: null })).toBe('por_confirmar')
    expect(grupoDeUrgencia({ estado: 'cerrado', sla: null })).toBe('cerrados')
    expect(grupoDeUrgencia({ estado: 'nuevo', sla: null })).toBe('sin_plazo')
  })

  it('la barra del plazo dice cuánto ya se usó', () => {
    const ahora = new Date('2026-12-21T12:00:00')
    const sla = { estado: 'a_tiempo' as const, venceEn: '2026-12-21T16:00:00' }
    expect(plazoUsado('2026-12-21T08:00:00', sla, ahora)).toBe(50)
    expect(plazoUsado('2026-12-21T08:00:00', { ...sla, venceEn: null }, ahora)).toBeNull()
  })
})

describe('respuestas rápidas', () => {
  it('completa el primer nombre de quien reportó, el código y el técnico', () => {
    const datos = { nombre: 'ANA maría Ruiz', codigo: 'TIC-0012', tecnico: 'Juan Pérez' }
    expect(completar('Hola {nombre}, sobre {codigo}: {tecnico}', datos)).toBe(
      'Hola Ana, sobre TIC-0012: Juan Pérez',
    )
    expect(completar('Hola {nombre}, listo', { ...datos, nombre: null })).toBe('Hola, listo')
  })
})

describe('acciones en lote', () => {
  it('hace la acción en cada ticket y devuelve solo los que salieron', async () => {
    const tickets = [
      { id: 1, codigo: 'TIC-1' },
      { id: 2, codigo: 'TIC-2' },
    ] as Parameters<typeof hacerEnLote>[0]
    const accion = vi.fn((t: { id: number }) =>
      t.id === 2 ? Promise.reject(new Error('Ya está cerrado')) : Promise.resolve(),
    )
    const salieron = await hacerEnLote(tickets, accion, (n) => `${n} listos`)
    expect(accion).toHaveBeenCalledTimes(2)
    expect(salieron.map((t) => t.id)).toEqual([1])
  })
})

describe('hitoDelTicket', () => {
  const h = (campo: string, valorAnterior: string | null, valorNuevo: string | null) => ({
    id: 1,
    campo,
    valorAnterior,
    valorNuevo,
    usuario: 'José Benites Espinoza',
    creadoEn: '2026-12-21T12:59:00',
  })

  it('dice los hitos en palabras simples y oculta los cambios de estado automáticos', () => {
    expect(hitoDelTicket(h('estado', 'Esperando usuario', 'En atención'))).toBeNull()
    expect(hitoDelTicket(h('estado', 'En atención', 'Esperando usuario'))).toBeNull()
    expect(hitoDelTicket(h('creado', null, 'TIC-00013'))).toBeNull()
    expect(hitoDelTicket(h('asignado', null, 'José Benites Espinoza'))?.texto).toBe(
      'José tomó el ticket',
    )
    expect(hitoDelTicket(h('asignado', null, 'Cecilia Palacios'))?.texto).toBe(
      'Pasó a Cecilia Palacios',
    )
    expect(hitoDelTicket(h('estado', 'En atención', 'Resuelto'))?.texto).toBe(
      'José lo marcó como resuelto',
    )
    expect(hitoDelTicket(h('estado', 'Resuelto', 'En atención'))?.texto).toBe('José lo reabrió')
  })
})
