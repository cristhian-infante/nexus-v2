import { expect, it } from 'vitest'
import { abiertosPorDia, cambio, puntosDeCurva, resueltosPorSemana } from './tendencia'

const dia = (creados: number, resueltos: number) => ({ fecha: '', creados, resueltos })

it('reconstruye los abiertos de cada día desde los de hoy', () => {
  // Ayer cerró con 4: hoy entraron 3 y salió 1
  expect(abiertosPorDia([dia(9, 9), dia(2, 1), dia(3, 1)], 6)).toEqual([3, 4, 6])
})

it('compara con lo anterior, y dice cuando no cambió', () => {
  expect(cambio(3, 5, 'ayer')).toEqual({ sube: false, texto: '−2 vs. ayer' })
  expect(cambio(3, 3, 'ayer')).toEqual({ sube: null, texto: 'igual que ayer' })
})

it('suma los resueltos de esta semana y de la anterior', () => {
  const dias = [...Array(7).fill(dia(0, 1)), ...Array(7).fill(dia(0, 2))]
  expect(resueltosPorSemana(dias)).toEqual({ esta: 14, anterior: 7 })
})

it('una curva sin cambios es una línea recta', () => {
  expect(puntosDeCurva([2, 2, 2]).map(([, y]) => y)).toEqual([30, 30, 30])
})
