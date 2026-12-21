import { describe, expect, it } from 'vitest'
import { grupoDeUrgencia, parametrosBandeja, plazoUsado, validarBusquedaTickets } from './modelo'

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
