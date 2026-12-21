import { describe, expect, it } from 'vitest'
import { armarCamino } from './camino'

const entrada = (href: string, titulo: string, raiz = false) => ({ href, titulo, raiz })

describe('el camino de migas', () => {
  it('cuenta una sola vez la misma pantalla con otros filtros, con su dirección más reciente', () => {
    const historial = {
      0: entrada('/configuracion', 'Configuración', true),
      1: entrada('/configuracion/areas', 'Áreas y aprobadores'),
      2: entrada('/configuracion/areas?vista=vacias', 'Áreas y aprobadores'),
      3: entrada('/configuracion/areas?vista=todas', 'Áreas y aprobadores'),
    }
    expect(
      armarCamino(historial, 3, '/configuracion/areas?vista=todas').map((e) => [e.titulo, e.href]),
    ).toEqual([
      ['Configuración', '/configuracion'],
      ['Áreas y aprobadores', '/configuracion/areas?vista=todas'],
    ])
  })

  it('termina en la pantalla del menú aunque se haya filtrado antes de salir de ella', () => {
    const historial = {
      0: entrada('/inventario/equipos', 'Equipos', true),
      1: entrada('/inventario/equipos?estado=STOCK', 'Equipos', true),
      2: entrada('/inventario/equipos/15', 'OSFLAP0124'),
    }
    expect(armarCamino(historial, 2, '/inventario/equipos/15').map((e) => e.indice)).toEqual([1, 2])
  })
})
