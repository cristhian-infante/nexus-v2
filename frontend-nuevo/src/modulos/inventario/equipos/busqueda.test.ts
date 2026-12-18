import { describe, expect, it } from 'vitest'
import { elegidos, parametrosApi, validarBusqueda, validarBusquedaFicha } from './busqueda'

describe('búsqueda de equipos en la URL', () => {
  it('descarta valores que no sirven: página 1 o inválida, orden de una columna que no existe, textos vacíos', () => {
    expect(validarBusqueda({ pagina: '1', orden: 'clave', q: '  ', estado: '' })).toEqual(
      expect.objectContaining({
        pagina: undefined,
        orden: undefined,
        q: undefined,
        estado: undefined,
      }),
    )
    expect(validarBusqueda({ pagina: 'x' }).pagina).toBeUndefined()
  })

  it('conserva la página, el orden descendente y los filtros separados por coma', () => {
    const busqueda = validarBusqueda({
      pagina: 3,
      orden: '-asignado',
      estado: 'ASIGNADO,DISPONIBLE',
      q: ' lap ',
    })
    expect(busqueda).toEqual(
      expect.objectContaining({
        pagina: 3,
        orden: '-asignado',
        estado: 'ASIGNADO,DISPONIBLE',
        q: 'lap',
      }),
    )
    expect(elegidos(busqueda.estado)).toEqual(['ASIGNADO', 'DISPONIBLE'])
  })

  it('le pasa a la API los filtros con los nombres que espera', () => {
    expect(parametrosApi({ q: 'lap', tipo: '1,2', sede: '5' })).toEqual(
      expect.objectContaining({ busqueda: 'lap', tipoActivoId: '1,2', sedeId: '5' }),
    )
  })
})

describe('pestaña de la ficha', () => {
  it('acepta las que existen y deja el Resumen para lo demás', () => {
    expect(validarBusquedaFicha({ pestana: 'historial' })).toEqual({ pestana: 'historial' })
    expect(validarBusquedaFicha({ pestana: 'resumen' })).toEqual({ pestana: undefined })
    expect(validarBusquedaFicha({ pestana: 'otra' })).toEqual({ pestana: undefined })
    expect(validarBusquedaFicha({})).toEqual({ pestana: undefined })
  })
})
