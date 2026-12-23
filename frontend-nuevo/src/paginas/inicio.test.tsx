import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import {
  createMemoryHistory,
  createRootRoute,
  createRouter,
  RouterProvider,
} from '@tanstack/react-router'
import { render, screen } from '@testing-library/react'
import { afterEach, beforeEach, expect, it, vi } from 'vitest'
import { Contenido } from './inicio'
import type { ResumenInicio, Tarea } from './inicio-modelo'

const VACIO = {
  estadisticas: null,
  misEquipos: [],
  acciones: {},
  mios: { tickets: [], solicitudes: [], porAprobar: [] },
  soporte: null,
} as unknown as ResumenInicio

function abrir(r: ResumenInicio, tareas: Tarea[] = [], permisos: string[] = []) {
  const cliente = new QueryClient({ defaultOptions: { queries: { retry: false } } })
  cliente.setQueryData(['yo'], { id: 7, nombre: 'Ana', correo: null, roles: [], permisos })
  const router = createRouter({
    routeTree: createRootRoute({
      component: () => <Contenido r={r} ahora={0} tareas={tareas} />,
    }),
    history: createMemoryHistory({ initialEntries: ['/'] }),
  })
  render(
    <QueryClientProvider client={cliente}>
      <RouterProvider router={router as never} />
    </QueryClientProvider>,
  )
}

beforeEach(() => {
  vi.stubGlobal(
    'fetch',
    async () => new Response('{}', { headers: { 'Content-Type': 'application/json' } }),
  )
})
afterEach(() => vi.unstubAllGlobals())

it('sin pedidos ni pendientes dice que está al día, sin tarjetas vacías', async () => {
  abrir(VACIO)
  expect(await screen.findByText(/Estás al día/)).toBeInTheDocument()
  expect(screen.queryByRole('heading')).toBeNull()
  expect(screen.queryByRole('tablist')).toBeNull()
})

it('con un pendiente muestra solo esa tarjeta', async () => {
  abrir(VACIO, [
    {
      clave: 'actas',
      titulo: 'Actas por firmar',
      cantidad: 1,
      tono: 'normal',
      destino: { to: '/inventario/actas', search: {} },
    } as unknown as Tarea,
  ])
  expect(await screen.findByText('Actas por firmar')).toBeInTheDocument()
  expect(screen.queryByText(/Estás al día/)).toBeNull()
  expect(screen.queryByRole('tablist')).toBeNull()
})

it('lo que tengo a mi cargo se nombra por el modelo, también para TI', async () => {
  const equipo = {
    asignacionId: 1,
    etiqueta: 'OSFCMP0158',
    tipo: 'Laptop',
    fabricante: 'HP',
    modelo: 'ENVY x360',
    lineaNumero: null,
    actaPendiente: false,
  }
  abrir(
    { ...VACIO, misEquipos: [equipo] } as unknown as ResumenInicio,
    [],
    ['inventario.equipos.ver-detalle'],
  )
  expect(await screen.findByText('HP ENVY x360')).toBeInTheDocument()
  expect(screen.getByText('Laptop')).toBeInTheDocument()
  expect(screen.queryByText(/OSFCMP0158/)).toBeNull()
})
