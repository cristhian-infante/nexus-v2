import { expect, it } from 'vitest'
import { escalaDeDibujo } from './hojas-pdf'

const a4 = { width: 595, height: 842 }

it('la hoja se dibuja nítida al ancho de la pantalla, sin pasar los puntos que aguanta el celular', () => {
  expect(escalaDeDibujo(a4, 595, 2)).toBe(2)
  expect(escalaDeDibujo(a4, 595, 4)).toBe(3)
  const ampliada = escalaDeDibujo(a4, 595 * 3, 3)
  expect(ampliada).toBeLessThan(9)
  expect(a4.width * a4.height * ampliada ** 2).toBeLessThanOrEqual(12_000_001)
})
