import { describe, expect, it } from 'vitest'
import { diasHabiles, repartirFechas, validarBusquedaMantenimientos } from './modelo'

describe('las fechas de una programación', () => {
  it('reparte los equipos de lunes a viernes, parejo y en orden', () => {
    // 2027-01-01 es viernes: el 2 y el 3 son fin de semana
    expect(diasHabiles('2027-01-01', '2027-01-05')).toEqual([
      '2027-01-01',
      '2027-01-04',
      '2027-01-05',
    ])
    expect(repartirFechas('2027-01-01', '2027-01-05', 6)).toEqual([
      '2027-01-01',
      '2027-01-01',
      '2027-01-04',
      '2027-01-04',
      '2027-01-05',
      '2027-01-05',
    ])
    expect(repartirFechas('2027-01-04', '2027-01-08', 2)).toEqual(['2027-01-04', '2027-01-06'])
  })

  it('si el periodo es solo de fin de semana usa esos días, y sin periodo deja las fechas vacías', () => {
    expect(diasHabiles('2027-01-02', '2027-01-03')).toEqual(['2027-01-02', '2027-01-03'])
    expect(repartirFechas('', '', 2)).toEqual(['', ''])
    expect(diasHabiles('2027-01-05', '2027-01-01')).toEqual([])
  })
})

describe('la búsqueda en la URL de mantenimientos', () => {
  it('descarta vistas e ids inválidos y la página 1', () => {
    expect(validarBusquedaMantenimientos({ vista: 'MIOS', p: '4', i: 'x', pagina: '1' })).toEqual({
      vista: 'MIOS',
      q: undefined,
      pagina: undefined,
      p: 4,
      i: undefined,
    })
    expect(validarBusquedaMantenimientos({ vista: 'otra', pagina: 3, q: '  ' })).toMatchObject({
      vista: undefined,
      pagina: 3,
      q: undefined,
    })
  })
})
