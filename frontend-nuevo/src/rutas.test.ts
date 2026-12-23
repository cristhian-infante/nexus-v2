import { expect, it } from 'vitest'
import { PANTALLAS } from './diseno/menu'
// Con una ruta repetida, el enrutador falla al armarse (al importarlo) y la aplicación queda en blanco
import { router } from './rutas'

it('cada pantalla del menú tiene su ruta', () => {
  for (const pantalla of PANTALLAS) {
    expect(router.routesByPath).toHaveProperty([pantalla.ruta])
  }
})
