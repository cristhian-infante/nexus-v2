import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import {
  createMemoryHistory,
  createRootRoute,
  createRouter,
  RouterProvider,
} from '@tanstack/react-router'
import { act, cleanup, fireEvent, render, screen } from '@testing-library/react'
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

it('el video de cómo se usa se abre aquí mismo y salta a cada parte', async () => {
  const ver = vi.spyOn(HTMLMediaElement.prototype, 'play').mockResolvedValue()
  abrir(VACIO)
  fireEvent.click(await screen.findByRole('button', { name: 'Ver video' }))
  fireEvent.click(await screen.findByRole('button', { name: /^Firmar un acta/ }))
  expect(document.querySelector('video')!.currentTime).toBeGreaterThan(0)
  expect(ver).toHaveBeenCalled()
})

it('el video se puede ocultar, deshacer, y oculto ya no vuelve a salir', async () => {
  const ocultar = { name: 'Ocultar el video de mi Inicio' }
  abrir(VACIO)
  fireEvent.click(await screen.findByRole('button', ocultar))
  expect(screen.getByRole('status')).toHaveTextContent('en el menú de tu foto')
  fireEvent.click(screen.getByRole('button', { name: 'Deshacer' }))
  vi.useFakeTimers()
  fireEvent.click(screen.getByRole('button', ocultar))
  // Si no hace nada, el aviso se va solo; con el mouse encima, espera
  fireEvent.mouseEnter(screen.getByRole('status'))
  act(() => vi.advanceTimersByTime(20_000))
  fireEvent.mouseLeave(screen.getByRole('status'))
  act(() => vi.advanceTimersByTime(8_000))
  expect(screen.queryByRole('status')).toBeNull()
  vi.useRealTimers()
  cleanup()

  abrir(VACIO)
  await screen.findByText(/Estás al día/)
  expect(screen.queryByRole('button', { name: 'Ver video' })).toBeNull()
  expect(screen.queryByText(/Video oculto/)).toBeNull()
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

it('en la dona, TI elige un tramo y la lista muestra solo esos', async () => {
  const ticket = (id: number, titulo: string, estado: string, horas: number) => ({
    id,
    codigo: `TIC-${id}`,
    titulo,
    creadoEn: new Date(Date.now() - 86_400_000).toISOString(),
    sla: { estado, venceEn: new Date(Date.now() + horas * 3_600_000).toISOString() },
  })
  const datos = [
    ticket(1, 'Sin red', 'vencida', -2),
    ticket(2, 'Sin correo', 'por_vencer', 1),
    ticket(3, 'Otro mouse', 'a_tiempo', 48),
  ]
  vi.stubGlobal(
    'fetch',
    async (ruta: string) =>
      new Response(
        JSON.stringify(
          ruta.includes('/tickets') ? { tickets: { datos, total: 3, ultimaPagina: 1 } } : {},
        ),
        { headers: { 'Content-Type': 'application/json' } },
      ),
  )
  const tarea = (clave: string, titulo: string) =>
    ({
      clave,
      titulo,
      cantidad: 1,
      tono: 'normal',
      destino: { to: '/soporte/tickets', search: {} },
    }) as unknown as Tarea
  abrir(
    {
      ...VACIO,
      soporte: { cola: [], sinAsignar: 4, creadosHoy: 0, resueltosSemana: 9 },
    } as unknown as ResumenInicio,
    [tarea('vencidos', 'Tickets vencidos')],
  )
  const vencidos = await screen.findByRole('button', { name: /Vencidos\s*1/ })
  expect(screen.getByText('Sin correo')).toBeInTheDocument()
  // Los vencidos ya están en la dona: no se repiten en Pendientes
  expect(screen.queryByText('Tickets vencidos')).toBeNull()
  expect(screen.getByRole('link', { name: /Sin asignar\s*4/ })).toBeInTheDocument()

  fireEvent.click(vencidos)
  expect(screen.getByText('Sin red')).toBeInTheDocument()
  expect(screen.queryByText('Sin correo')).toBeNull()
  fireEvent.click(vencidos)
  expect(screen.getByText('Sin correo')).toBeInTheDocument()
})
