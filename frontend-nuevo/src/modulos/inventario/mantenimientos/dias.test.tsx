import { expect, it } from 'vitest'
import { cubreElDia, diasDeLaSemana } from './dias'

it('la semana va de lunes a sábado, y el domingo muestra la que empieza', () => {
  const semana = [
    '2026-12-21',
    '2026-12-22',
    '2026-12-23',
    '2026-12-24',
    '2026-12-25',
    '2026-12-26',
  ]
  expect(diasDeLaSemana(new Date(2026, 11, 23))).toEqual(semana)
  expect(diasDeLaSemana(new Date(2026, 11, 21))).toEqual(semana)
  expect(diasDeLaSemana(new Date(2026, 11, 27))[0]).toBe('2026-12-28')
})

it('una programación cubre desde su primer día hasta el último', () => {
  const f = { fechaInicio: '2026-12-22', fechaFin: '2026-12-24' }
  expect(
    ['2026-12-21', '2026-12-22', '2026-12-24', '2026-12-25'].map((d) => cubreElDia(f, d)),
  ).toEqual([false, true, true, false])
})
