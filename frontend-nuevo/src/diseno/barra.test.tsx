import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import {
  createMemoryHistory,
  createRootRoute,
  createRouter,
  RouterProvider,
} from '@tanstack/react-router'
import { fireEvent, render, screen, waitFor, within } from '@testing-library/react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { alternar } from './fijados'
import { Armazon } from './armazon'

const RESUMEN = {
  misEquipos: [],
  acciones: {},
  mios: { solicitudesPorAprobar: 2, tickets: [], solicitudes: [], porAprobar: [] },
  soporte: null,
}
const PERFIL = {
  ficha: { cargo: 'Analista de TI', empresa: 'Oceano', sede: 'Paita', area: 'TI' },
  ultimoIngreso: null,
  avisarCorreo: true,
  avisarTeams: false,
  teamsDisponible: true,
}
const pedidos = vi.fn()

function abrir(permisos: string[]) {
  const cliente = new QueryClient({ defaultOptions: { queries: { retry: false } } })
  cliente.setQueryData(['yo'], { id: 7, nombre: 'Ana Ruiz', correo: null, roles: [], permisos })
  const router = createRouter({
    routeTree: createRootRoute({ component: Armazon }),
    history: createMemoryHistory({ initialEntries: ['/'] }),
  })
  render(
    <QueryClientProvider client={cliente}>
      <RouterProvider router={router as never} />
    </QueryClientProvider>,
  )
}

beforeEach(() => {
  localStorage.clear()
  pedidos.mockReset()
  vi.stubGlobal('fetch', async (url: string, opciones?: RequestInit) => {
    pedidos(opciones?.method ?? 'GET', String(url), opciones?.body)
    const cuerpo = String(url).includes('/api/panel')
      ? RESUMEN
      : String(url).includes('/api/yo/perfil')
        ? PERFIL
        : String(url).includes('/api/notificaciones')
          ? { sinLeer: 3, hayMas: false, notificaciones: [] }
          : {}
    return new Response(JSON.stringify(cuerpo), {
      headers: { 'Content-Type': 'application/json' },
    })
  })
})
afterEach(() => vi.unstubAllGlobals())

describe('la barra de abajo', () => {
  it('dice cuánto falta por cerrar y cuántos avisos faltan leer, y muestra solo lo que el rol permite', async () => {
    abrir(['soporte.tickets.crear'])
    expect(
      await screen.findByRole('link', { name: 'Inicio: 1 por cerrar y 3 avisos sin leer' }),
    ).toBeInTheDocument()
    expect(screen.getByRole('link', { name: 'Tickets' })).toBeInTheDocument()
    expect(screen.queryByRole('link', { name: 'Equipos' })).toBeNull()
  })

  it('desde Todo se fija un módulo y aparece en la barra', async () => {
    abrir(['operaciones.compras.ver'])
    const barra = await screen.findByRole('navigation', { name: 'Navegación principal' })
    expect(within(barra).queryByText('Compras')).toBeNull()
    fireEvent.click(within(barra).getByRole('button', { name: /^Todo/ }))
    fireEvent.click(await screen.findByRole('button', { name: 'Fijar Compras en la barra' }))
    expect(within(barra).getByText('Compras')).toBeInTheDocument()
  })

  it('en Mi perfil se ve la ficha y se elige por dónde llegan los avisos', async () => {
    abrir([])
    fireEvent.click(await screen.findByRole('button', { name: 'Mi perfil' }))
    expect(await screen.findByText('Analista de TI')).toBeInTheDocument()
    fireEvent.click(screen.getByRole('switch', { name: 'Teams' }))
    await waitFor(() =>
      expect(pedidos).toHaveBeenCalledWith(
        'PUT',
        expect.stringContaining('/api/yo/avisos'),
        JSON.stringify({ correo: true, teams: true }),
      ),
    )
    await waitFor(() => expect(screen.getByRole('switch', { name: 'Teams' })).toBeChecked())
  })
})

describe('fijar módulos', () => {
  it('con la barra llena, el nuevo entra en lugar del último; y se puede quitar', () => {
    expect(alternar(['a', 'b', 'c', 'd', 'e'], 'f')).toEqual(['a', 'b', 'c', 'd', 'f'])
    expect(alternar(['a', 'b'], 'a')).toEqual(['b'])
  })
})
