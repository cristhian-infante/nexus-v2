import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import {
  createMemoryHistory,
  createRootRoute,
  createRouter,
  RouterProvider,
} from '@tanstack/react-router'
import { fireEvent, render, screen, waitFor } from '@testing-library/react'
import { afterEach, beforeEach, expect, it, vi } from 'vitest'
import { Hoja } from './hoja'
import { Todo } from './todo'

const LAPTOP = {
  asignacionId: 1,
  etiqueta: 'OSFCMP0158',
  tipo: 'Laptop',
  fabricante: 'HP',
  modelo: 'ENVY x360',
  lineaNumero: null,
  actaPendiente: false,
}
const CELULAR = {
  ...LAPTOP,
  asignacionId: 2,
  etiqueta: 'OSFTLF0378',
  tipo: 'Smartphone',
  fabricante: 'Motorola',
  modelo: 'Moto g05',
}
const resultado = (tipo: string, titulo: string, ruta: string) => ({
  tipo,
  etiqueta: tipo,
  resultados: [{ tipo, codigo: null, titulo, subtitulo: null, ruta, exacto: false }],
})

beforeEach(() => {
  // cmdk mide y mueve la lista, y jsdom no trae ninguna de las dos
  vi.stubGlobal('ResizeObserver', class { observe() {} unobserve() {} disconnect() {} }) // prettier-ignore
  Element.prototype.scrollIntoView = vi.fn()
  vi.stubGlobal('fetch', async (url: string) => {
    const cuerpo = String(url).includes('/api/buscar')
      ? {
          q: 'hp',
          grupos: [
            resultado('equipos', 'OSFCMP0158', '/dashboard/equipos/OSFCMP0158'),
            resultado('actas', 'Acta de entrega · OSFCMP0158', '/inventario/actas/4'),
          ],
        }
      : {
          misEquipos: [LAPTOP, CELULAR],
          acciones: {},
          mios: { tickets: [], solicitudes: [], porAprobar: [] },
        }
    return new Response(JSON.stringify(cuerpo), {
      headers: { 'Content-Type': 'application/json' },
    })
  })
})
afterEach(() => vi.unstubAllGlobals())

function abrir(permisos: string[]) {
  const cliente = new QueryClient({ defaultOptions: { queries: { retry: false } } })
  cliente.setQueryData(['yo'], { id: 7, nombre: 'Ana', correo: null, roles: [], permisos })
  const router = createRouter({
    routeTree: createRootRoute({
      component: () => (
        <Hoja abierta alCerrar={() => {}} titulo="Buscar">
          <Todo alCerrar={() => {}} />
        </Hoja>
      ),
    }),
    history: createMemoryHistory({ initialEntries: ['/'] }),
  })
  render(
    <QueryClientProvider client={cliente}>
      <RouterProvider router={router as never} />
    </QueryClientProvider>,
  )
  return router
}

it('un empleado busca lo suyo: su equipo por el modelo, que se abre ahí mismo', async () => {
  const router = abrir(['soporte.tickets.crear'])
  const campo = await screen.findByPlaceholderText(
    'Busca tus tickets, solicitudes, actas o equipos',
  )
  fireEvent.change(campo, { target: { value: 'hp' } })
  expect(await screen.findByText('Acta de entrega · HP ENVY x360')).toBeInTheDocument()
  expect(screen.queryByText(/OSFCMP0158/)).toBeNull()
  expect(screen.queryByText('Motorola Moto g05')).toBeNull()

  fireEvent.click(screen.getByText('HP ENVY x360'))
  await waitFor(() => expect(router.state.location.search).toEqual({ ver: 'mi-equipo:OSFCMP0158' }))
})

it('TI busca en toda la empresa, con la etiqueta', async () => {
  abrir(['inventario.equipos.ver-detalle'])
  const campo = await screen.findByPlaceholderText('Busca un equipo, una persona o un ticket')
  fireEvent.change(campo, { target: { value: 'hp' } })
  expect(await screen.findByText('OSFCMP0158')).toBeInTheDocument()
  expect(screen.queryByText('Mis equipos')).toBeNull()
})

it.each([
  { con: 'el dedo, sin sacar el teclado', dedo: true },
  { con: 'el mouse, listo para escribir', dedo: false },
])('se abre con $con', async ({ dedo }) => {
  vi.stubGlobal('matchMedia', (media: string) => ({
    matches: dedo && media === '(pointer: coarse)',
    media,
    addEventListener() {},
    removeEventListener() {},
  }))
  abrir(['inventario.equipos.ver-detalle'])
  const campo = await screen.findByPlaceholderText('Busca un equipo, una persona o un ticket')
  expect(screen.getByText('Ir a')).toBeInTheDocument()
  await waitFor(() =>
    expect(document.activeElement).toBe(dedo ? screen.getByRole('dialog') : campo),
  )
})
