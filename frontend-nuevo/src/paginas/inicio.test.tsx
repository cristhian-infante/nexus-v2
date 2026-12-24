import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import {
  createMemoryHistory,
  createRootRoute,
  createRouter,
  RouterProvider,
} from '@tanstack/react-router'
import { cleanup, fireEvent, render, screen } from '@testing-library/react'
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
afterEach(() => {
  vi.unstubAllGlobals()
  localStorage.clear()
})

it('sin pedidos ni pendientes dice que está al día, sin tarjetas vacías', async () => {
  abrir(VACIO)
  expect(await screen.findByText(/Estás al día/)).toBeInTheDocument()
  // Solo queda el video de cómo se usa
  expect(screen.getAllByRole('heading')).toHaveLength(1)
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

it('el video de cómo se usa se abre aquí mismo, salta a cada parte y, ya visto, pasa al final', async () => {
  const ver = vi.spyOn(HTMLMediaElement.prototype, 'play').mockResolvedValue()
  abrir(VACIO)
  const alDia = await screen.findByText(/Estás al día/)
  const boton = screen.getByRole('button', { name: 'Ver video' })
  // Aún no lo vio: va primero
  expect(boton.compareDocumentPosition(alDia) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy()

  fireEvent.click(boton)
  fireEvent.click(await screen.findByRole('button', { name: /^Firmar un acta/ }))
  expect(document.querySelector('video')!.currentTime).toBeGreaterThan(0)
  expect(ver).toHaveBeenCalled()
  fireEvent.click(screen.getByRole('button', { name: 'Cerrar' }))
  cleanup()

  abrir(VACIO)
  const alDiaDespues = await screen.findByText(/Estás al día/)
  const botonDespues = screen.getByRole('button', { name: 'Ver video' })
  expect(
    alDiaDespues.compareDocumentPosition(botonDespues) & Node.DOCUMENT_POSITION_FOLLOWING,
  ).toBeTruthy()
})

it('TI no ve el video del empleado', async () => {
  abrir({
    ...VACIO,
    soporte: { cola: [], misAsignados: 0 },
    misEquipos: [{ asignacionId: 1, etiqueta: 'A', tipo: 'Laptop', actaPendiente: false }],
  } as unknown as ResumenInicio)
  expect(await screen.findByText('A tu cargo')).toBeInTheDocument()
  expect(screen.queryByRole('button', { name: 'Ver video' })).toBeNull()
})
