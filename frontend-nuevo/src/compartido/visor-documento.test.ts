import { expect, it } from 'vitest'
import { ajusteDeHoja } from './visor-documento'

it('una hoja más ancha que el modal se reduce hasta caber; si cabe o no dice su ancho, queda igual', () => {
  const pagina = '<style>.hoja{position:relative;width:1008px;margin:16px auto}</style>'
  expect(ajusteDeHoja(pagina, 516)).toBe(0.5)
  expect(ajusteDeHoja(pagina, 1200)).toBe(1)
  expect(ajusteDeHoja('<p>Hola</p>', 300)).toBe(1)
})
