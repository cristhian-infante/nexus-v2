import { describe, expect, it } from 'vitest'
import { rutaDeAviso, yaLoVe } from '@/nucleo/avisos'
import { haceCuanto } from './hace-cuanto'
import { anotarDia } from './pendientes'

const actas = { clave: 'actas', titulo: 'Actas por firmar' }
const vencidos = { clave: 'vencidos', titulo: 'Tickets vencidos' }

describe('el anillo del día', () => {
  it('lo que estuvo pendiente hoy y ya no está quedó cerrado; si vuelve, se abre otra vez', () => {
    const primera = anotarDia(null, '2026-12-22', [actas, vencidos])
    expect(primera.cerradas).toEqual({})
    const segunda = anotarDia(primera.dia, '2026-12-22', [vencidos])
    expect(segunda.cerradas).toEqual({ actas: 'Actas por firmar' })
    expect(anotarDia(segunda.dia, '2026-12-22', [actas, vencidos]).cerradas).toEqual({})
  })

  it('al día siguiente empieza de nuevo', () => {
    const ayer = anotarDia(null, '2026-12-21', [actas]).dia
    expect(anotarDia(ayer, '2026-12-22', []).cerradas).toEqual({})
  })
})

describe('los avisos', () => {
  it('se abren en este mismo sitio aunque traigan el dominio de otro', () => {
    expect(rutaDeAviso('http://otro:4200/soporte/solicitudes/138?accion=aprobar')).toBe(
      '/soporte/solicitudes/138?accion=aprobar',
    )
    expect(rutaDeAviso('')).toBeNull()
  })

  it('no interrumpen a quien ya está viendo eso', () => {
    expect(yaLoVe('/soporte/tickets/12', { pathname: '/soporte/tickets', search: { t: 12 } })).toBe(
      true,
    )
    expect(yaLoVe('/soporte/tickets/12', { pathname: '/soporte/tickets', search: { t: 9 } })).toBe(
      false,
    )
    expect(yaLoVe('/soporte/tickets/12', { pathname: '/', search: {} })).toBe(false)
  })

  it('dicen hace cuánto llegaron', () => {
    const ahora = new Date(2026, 11, 22, 16, 0)
    expect(haceCuanto('2026-12-22T15:55:00', ahora)).toBe('hace 5 min')
    expect(haceCuanto('2026-12-22T13:00:00', ahora)).toBe('hace 3 h')
    expect(haceCuanto('2026-12-21T23:00:00', ahora)).toBe('ayer')
  })
})
