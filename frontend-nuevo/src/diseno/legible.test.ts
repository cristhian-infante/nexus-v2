import { expect, it } from 'vitest'
import { legible } from './legible'

it('pasa las mayúsculas a texto normal y respeta las siglas y lo que ya estaba bien', () => {
  expect(legible('ASISTENTE DE INFRAESTRUCTURA TI')).toBe('Asistente de Infraestructura TI')
  expect(legible('OCEANO SEAFOOD S.A.')).toBe('Oceano Seafood S.A.')
  expect(legible('PLX LOGISTICS S.A.C.')).toBe('PLX Logistics S.A.C.')
  expect(legible('PLANTA PDP')).toBe('Planta PDP')
  expect(legible('Planta PDP')).toBe('Planta PDP')
})
