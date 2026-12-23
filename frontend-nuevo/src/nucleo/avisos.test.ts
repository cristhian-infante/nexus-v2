import { describe, expect, it } from 'vitest'
import { rutaDeAviso, yaLoVe } from './avisos'
import { haceCuanto } from '@/paginas/hace-cuanto'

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
