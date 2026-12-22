import { describe, expect, it } from 'vitest'
import {
  dinero,
  estadoDelContrato,
  gastoTotal,
  motivoDevolucion,
  numeroLegible,
  validarBusquedaLineas,
} from './modelo'

describe('líneas móviles', () => {
  it('muestra el número en grupos y el dinero con su moneda', () => {
    expect(numeroLegible('987654321')).toBe('987 654 321')
    expect(numeroLegible('014567890')).toBe('014 567 890')
    expect(numeroLegible('5112345678')).toBe('5112345678')
    expect(dinero(1234.5, 'PEN')).toBe('S/ 1,234.50')
    expect(dinero(20, 'USD')).toBe('US$ 20.00')
  })

  it('no suma soles con dólares en el gasto', () => {
    const g = (moneda: string, monto: number) => ({
      operadorId: 1,
      operador: 'Entel',
      moneda,
      lineas: 1,
      monto,
    })
    expect(gastoTotal([g('PEN', 10), g('USD', 5), g('PEN', 2.5)])).toEqual([
      { moneda: 'PEN', monto: 12.5 },
      { moneda: 'USD', monto: 5 },
    ])
  })

  it('avisa del contrato que falta, venció o vence pronto', () => {
    const con = (venceContrato: string | null, contratoId: number | null = 1) =>
      estadoDelContrato({ contratoId, venceContrato }, '2026-12-22')
    expect(con(null, null)).toBe('sin')
    expect(con(null)).toBe('al-dia')
    expect(con('2026-12-21')).toBe('vencido')
    expect(con('2026-12-22')).toBe('pronto')
    expect(con('2027-06-01')).toBe('al-dia')
  })

  it('lee la URL sin romperse con valores raros', () => {
    expect(
      validarBusquedaLineas({ q: 987654321, estado: 'RESERVADA', plan: '3', l: '7', pagina: '1' }),
    ).toEqual({
      q: '987654321',
      estado: 'RESERVADA',
      operador: undefined,
      plan: 3,
      empresa: undefined,
      contrato: undefined,
      pagina: undefined,
      l: 7,
    })
    expect(validarBusquedaLineas({ estado: 'toString', l: '-1' }).estado).toBeUndefined()
    expect(validarBusquedaLineas({ l: '-1' }).l).toBeUndefined()
  })

  it('dice el motivo de la devolución, también los que pone el sistema', () => {
    expect(motivoDevolucion('CESE')).toBe('Cese')
    expect(motivoDevolucion('DEVOLUCION_EQUIPO')).toBe('Devolvió el equipo')
    expect(motivoDevolucion(null)).toBeNull()
  })
})
