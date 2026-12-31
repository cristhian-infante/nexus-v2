import { afterEach, beforeEach, expect, it, vi } from 'vitest'
import { PANTALLAS } from './diseno/menu'
// Con una ruta repetida, el enrutador falla al armarse (al importarlo) y la aplicación queda en blanco
import { queryClient, router } from './rutas'
import { RUTAS_ANTERIORES } from './rutas-anteriores'

const RESPUESTAS: Record<string, unknown> = {
  '/api/inventario/asignaciones/1808': { id: 1808, equipo: { etiqueta: 'PLXTLF0170' } },
  '/api/personas-y-usuarios/usuarios/971': {
    id: 971,
    nombre: 'José Benites',
    correo: 'jose@empresa.pe',
    personaId: 854,
  },
  '/api/personas-y-usuarios/usuarios/5': {
    id: 5,
    nombre: 'Sala',
    correo: 'sala@empresa.pe',
    personaId: null,
  },
}

beforeEach(() => {
  queryClient.setQueryData(['yo'], { id: 1, nombre: 'TI', correo: null, roles: [], permisos: [] })
  vi.stubGlobal('fetch', async (url: string) => {
    const datos = RESPUESTAS[new URL(url, 'http://localhost').pathname]
    return new Response(JSON.stringify(datos ?? { message: 'No existe.' }), {
      status: datos ? 200 : 404,
      headers: { 'Content-Type': 'application/json' },
    })
  })
})
afterEach(() => vi.unstubAllGlobals())

it('cada pantalla del menú tiene su ruta', () => {
  for (const pantalla of PANTALLAS) {
    expect(router.routesByPath).toHaveProperty([pantalla.ruta])
  }
})

it.each(Object.entries(RUTAS_ANTERIORES))(
  'la dirección %s de la versión anterior abre una pantalla de esta',
  async (ruta, { to, search = {} }) => {
    await router.navigate({ href: ruta.replace(/\$\w+/, 'x') } as never)
    await router.load()
    expect(router.state.location.pathname).toBe(to)
    // Lo que pide sobrevive a la validación de la pantalla de destino
    expect(router.state.location.search).toMatchObject(search)
  },
)

it.each([
  ['/inventario/asignaciones/1808', '/inventario/equipos/PLXTLF0170', { pestana: 'historial' }],
  ['/inventario/asignaciones/9', '/inventario/equipos', {}],
  [
    '/seguridad/usuarios/971',
    '/configuracion/catalogos',
    { c: 'personas', q: 'jose@empresa.pe', id: 854 },
  ],
  [
    '/seguridad/usuarios/5',
    '/configuracion/catalogos',
    { c: 'personas', q: 'sala@empresa.pe', u: 5 },
  ],
  ['/seguridad/usuarios', '/configuracion/seguridad', { p: 'microsoft' }],
  ['/soporte/tickets/nuevo', '/soporte/tickets', { nuevo: true }],
  ['/soporte/tickets/12', '/soporte/tickets', { t: 12 }],
  ['/inventario/actas/12?guia=1', '/inventario/actas', { a: 12, guia: true }],
  ['/inventario/actas/todas?estado=PENDIENTE', '/inventario/actas', { vista: 'PENDIENTE' }],
  ['/inventario/calidad-datos?seccion=precios', '/inventario/calidad-datos', { r: 'precios' }],
])('el enlace %s abre %s', async (enlace, ruta, busqueda) => {
  await router.navigate({ href: enlace } as never)
  await router.load()
  expect(router.state.location.pathname).toBe(ruta)
  expect(router.state.location.search).toMatchObject(busqueda)
})
