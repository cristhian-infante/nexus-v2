import { describe, expect, it } from 'vitest'
import {
  conCompraDudosa,
  conSugeridoCreible,
  esPrecioDudoso,
  filtrar,
  propuestaDeActa,
  sinPrecioEnBloque,
  validarBusquedaCalidad,
  type ModeloSinPrecio,
  type SinActa,
} from './modelo'

const fila = (cambios: Partial<SinActa>): SinActa => ({
  id: 1,
  equipo: 'OSFCMP0001',
  persona: 'Ana Ruiz',
  fechaAsignacion: '2026-11-03',
  acta: null,
  codigoActa: null,
  actaId: null,
  tipoAsignacion: null,
  precioReposicion: null,
  monedaReposicion: 'PEN',
  precioCompra: null,
  monedaCompra: null,
  precioModelo: null,
  monedaModelo: null,
  tipo: 'Laptop',
  ...cambios,
})

describe('precios dudosos', () => {
  it('son los de laptops y PC por debajo de S/ 100, no los de otros equipos', () => {
    expect(esPrecioDudoso('Laptop', 15.23, 'PEN')).toBe(true)
    expect(esPrecioDudoso('PC', 99.99, 'PEN')).toBe(true)
    expect(esPrecioDudoso('Laptop', 100, 'PEN')).toBe(false)
    expect(esPrecioDudoso('Accesorio', 15, 'PEN')).toBe(false)
    expect(esPrecioDudoso('Laptop', null, null)).toBe(false)
  })

  it('no entran al usar todos los sugeridos', () => {
    const modelo = (nombre: string, tipo: string, sugerido: number | null): ModeloSinPrecio => ({
      modeloId: 1,
      nombre,
      fabricante: null,
      tipo,
      equipos: 1,
      sugerido,
      monedaSugerida: 'PEN',
      compras: 1,
    })
    const creibles = conSugeridoCreible([
      modelo('X5C Plus', 'Smartphone', 260),
      modelo('ThinkPad E15', 'Laptop', 13.06),
      modelo('Sin compras', 'Laptop', null),
    ])
    expect(creibles.map((m) => m.nombre)).toEqual(['X5C Plus'])
  })
})

describe('lo que se propone para el acta', () => {
  it('en bloque cuenta las que irían sin precio', () => {
    const filas = [
      fila({ id: 1 }),
      fila({ id: 2, precioModelo: 900 }),
      fila({ id: 3, precioCompra: 900 }),
    ]
    const ids = (precio: 'MODELO' | 'COMPRA' | 'FIJO') =>
      sinPrecioEnBloque(filas, precio).map((f) => f.id)
    expect(ids('MODELO')).toEqual([1])
    expect(ids('COMPRA')).toEqual([1, 2])
    expect(ids('FIJO')).toEqual([])
  })

  it('usa el precio de la asignación, luego el del modelo y luego el de compra', () => {
    const f = fila({ precioReposicion: 900, precioModelo: 1200, precioCompra: 3000 })
    expect(propuestaDeActa(f).precio).toBe(900)
    expect(propuestaDeActa({ ...f, precioReposicion: null }).precio).toBe(1200)
    expect(propuestaDeActa({ ...f, precioReposicion: null, precioModelo: null }).precio).toBe(3000)
  })

  it('no propone una compra dudosa: dice cuánto figura y pide escribirlo', () => {
    const p = propuestaDeActa(fila({ precioCompra: 15.23, monedaCompra: 'PEN' }))
    expect(p.precio).toBeNull()
    expect(p.origen).toContain('S/ 15.23')
  })

  it('en bloque aparta las que saldrían con la compra dudosa', () => {
    const dudosa = fila({ id: 1, precioCompra: 15.23 })
    const conModelo = fila({ id: 2, precioCompra: 15.23, precioModelo: 4000 })
    const ids = (precio: 'MODELO' | 'COMPRA' | 'FIJO') =>
      conCompraDudosa([dudosa, conModelo], precio).map((f) => f.id)
    expect(ids('MODELO')).toEqual([1])
    expect(ids('COMPRA')).toEqual([1, 2])
    expect(ids('FIJO')).toEqual([])
  })
})

it('busca por palabras, sin tildes ni mayúsculas', () => {
  const areas = ['LOGÍSTICA Callao', 'Calidad Callao']
  expect(filtrar(areas, (a) => a, 'callao logistica')).toEqual(['LOGÍSTICA Callao'])
  expect(filtrar(areas, (a) => a, '  ')).toEqual(areas)
})

it('ignora en la dirección lo que no conoce', () => {
  expect(validarBusquedaCalidad({ r: 'otra', pagina: '0', q: ' ' })).toEqual({
    r: undefined,
    q: undefined,
    pagina: undefined,
  })
  expect(validarBusquedaCalidad({ r: 'macs', pagina: '2' }).pagina).toBe(2)
})
