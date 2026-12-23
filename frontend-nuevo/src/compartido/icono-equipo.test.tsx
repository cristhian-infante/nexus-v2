import { expect, it } from 'vitest'
import { dibujoDe } from './icono-equipo'

it('cada tipo registrado tiene su dibujo; el que no se reconoce, el genérico', () => {
  const tipos =
    'Laptop,PC,Monitor,Smartphone,Tableta,Impresora,Módem,Proyector,Servidor,UPS,Accesorio'
  expect(tipos.split(',').map(dibujoDe)).toEqual([
    'laptop',
    'pc',
    'monitor',
    'celular',
    'tableta',
    'impresora',
    'modem',
    'proyector',
    'servidor',
    'ups',
    'otro',
  ])
  expect(dibujoDe(null)).toBe('otro')
})
