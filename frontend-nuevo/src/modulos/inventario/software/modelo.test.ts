import { describe, expect, it } from 'vitest'
import {
  conPuestoLibre,
  leFaltan,
  parecenRepetidos,
  porVencer,
  textoVence,
  validarBusquedaSoftware,
  type Licencia,
  type Programa,
} from './modelo'

const programa = (
  id: number,
  nombre: string,
  instalaciones: number,
  mas: Partial<Programa['ficha']> = {},
  extra: Partial<Programa> = {},
) =>
  ({
    ficha: {
      id,
      nombreMostrar: nombre,
      version: '',
      arquitectura: null,
      instalaciones,
      licencias: 0,
      requiereLicencia: false,
      ...mas,
    },
    slug: 'sistemas-operativos',
    sinLicencia: 0,
    vence: null,
    ...extra,
  }) as Programa

describe('software y licencias', () => {
  it('propone unir los mal escritos y nunca versiones distintas', () => {
    const nombres = [
      'Android',
      'Windows 11',
      'Windows 11 Pro',
      'Windows 10 Pro',
      'Android 7',
      'Android 15',
      'Windows 10',
      'Android 10',
      'Ubuntu Server',
      'Ubuntu Server 24',
      'Windows 11 Home',
      'Windows 11Pro',
      'Andoird',
      'Fedora',
    ]
    const pares = parecenRepetidos(nombres.map((n, i) => programa(i + 1, n, 100 - i)))
    expect(
      pares.map((p) => [p.repetido.ficha.nombreMostrar, p.correcto.ficha.nombreMostrar]),
    ).toEqual([
      ['Andoird', 'Android'],
      ['Windows 11Pro', 'Windows 11 Pro'],
    ])
  })

  it('no propone unir otra arquitectura ni otro tipo', () => {
    expect(
      parecenRepetidos([
        programa(1, 'Office', 5, { arquitectura: 'x64' }),
        programa(2, 'Office', 1, { arquitectura: 'x86' }),
        programa(3, 'Ofice', 1, { arquitectura: 'x64' }, { slug: 'aplicaciones' }),
      ]),
    ).toEqual([])
  })

  it('solo dice que falta licencia si la necesita o ya tiene alguna', () => {
    const sin = { sinLicencia: 5 }
    expect(leFaltan(programa(1, 'Fedora', 5, {}, sin))).toBe(0)
    expect(leFaltan(programa(1, 'Office', 5, { requiereLicencia: true }, sin))).toBe(5)
    expect(leFaltan(programa(1, 'Office', 5, { licencias: 1 }, sin))).toBe(5)
  })

  it('avisa desde 30 días antes de vencer', () => {
    const vence = (v: string | null) =>
      porVencer(programa(1, 'Office', 1, {}, { vence: v }), '2026-12-22')
    expect(vence('2027-01-21')).toBe(true)
    expect(vence('2027-01-22')).toBe(false)
    expect(vence('2026-12-01')).toBe(true)
    expect(vence(null)).toBe(false)
    expect([null, 0, 1, 12, -1].map(textoVence)).toEqual([
      'No vence',
      'Vence hoy',
      'Vence en 1 día',
      'Vence en 12 días',
      'Venció hace 1 día',
    ])
  })

  it('solo da equipos a una licencia activa, sin vencer y con puestos', () => {
    const l = { estado: true, vigencia: 'vigente', enUso: 1, cantidadPuestos: 2 } as Licencia
    expect(conPuestoLibre(l)).toBe(true)
    expect(conPuestoLibre({ ...l, enUso: 2 })).toBe(false)
    expect(conPuestoLibre({ ...l, vigencia: 'vencida' })).toBe(false)
    expect(conPuestoLibre({ ...l, estado: false })).toBe(false)
  })

  it('entiende la URL y los enlaces de los avisos ya enviados', () => {
    expect(validarBusquedaSoftware({ p: '7', t: 'falta', q: 365 })).toEqual({
      p: 7,
      t: 'falta',
      q: '365',
    })
    expect(validarBusquedaSoftware({ vigencia: 'por_vencer', busqueda: 'Office' })).toEqual({
      p: undefined,
      t: 'vence',
      q: 'Office',
    })
    expect(validarBusquedaSoftware({ p: '-1', t: 'toString' })).toEqual({})
  })
})
