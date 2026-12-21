import { describe, expect, it } from 'vitest'
import { bajasDeLaVista, cuentasDeBajas, validarBusquedaBajas, type ResumenBaja } from './modelo'

const baja = (
  id: number,
  estado: ResumenBaja['estado'],
  etiqueta: string,
  firmante: string | null,
) =>
  ({
    id,
    codigo: `BAJ-2026-000${id}`,
    estado,
    etiqueta,
    equipo: 'Impresora Epson',
    firmante,
    fechaInforme: '2026-12-16',
    firmadoEn: null,
    creadoEn: '2026-12-16T14:55:54',
  }) satisfies ResumenBaja

const lista = [
  baja(1, 'FIRMADO', 'FT1CMP0063', 'José Pérez'),
  baja(2, 'POR_FIRMAR', 'DIBIMP0091', 'Ana Gómez'),
  baja(3, 'REGISTRADO', 'DIBIMP0041', null),
]

describe('los informes de baja por pestaña', () => {
  it('filtra por estado y busca sin importar tildes ni mayúsculas', () => {
    expect(bajasDeLaVista(lista, 'POR_FIRMAR').map((b) => b.id)).toEqual([2])
    expect(bajasDeLaVista(lista, 'TODOS', 'jose perez').map((b) => b.id)).toEqual([1])
    expect(bajasDeLaVista(lista, 'TODOS', 'dibimp').map((b) => b.id)).toEqual([2, 3])
  })

  it('cuenta cada pestaña y valida la búsqueda de la URL', () => {
    expect(cuentasDeBajas(lista)).toEqual({
      TODOS: 3,
      POR_FIRMAR: 1,
      RECHAZADO: 0,
      FIRMADO: 1,
      REGISTRADO: 1,
    })
    expect(validarBusquedaBajas({ vista: 'RECHAZADO', b: '2' })).toEqual({
      vista: 'RECHAZADO',
      q: undefined,
      b: 2,
    })
    expect(validarBusquedaBajas({ vista: 'X', b: '-1' })).toEqual({
      vista: undefined,
      q: undefined,
      b: undefined,
    })
  })
})
