import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import {
  createMemoryHistory,
  createRootRoute,
  createRouter,
  RouterProvider,
} from '@tanstack/react-router'
import { fireEvent, render, screen, waitFor, within } from '@testing-library/react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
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
let novedadesVistas = '4.0.0'
let misEquipos: object[] = []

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
  novedadesVistas = '4.0.0'
  misEquipos = []
  vi.stubGlobal('fetch', async (url: string, opciones?: RequestInit) => {
    pedidos(opciones?.method ?? 'GET', String(url), opciones?.body)
    const cuerpo = String(url).includes('/api/panel')
      ? { ...RESUMEN, misEquipos }
      : String(url).includes('/api/yo/perfil')
        ? PERFIL
        : String(url).includes('/api/notificaciones')
          ? { sinLeer: 3, hayMas: false, notificaciones: [] }
          : String(url).includes('/api/novedades')
            ? { version: '4.0.0', versionVista: novedadesVistas }
            : {}
    return new Response(JSON.stringify(cuerpo), {
      headers: { 'Content-Type': 'application/json' },
    })
  })
})
afterEach(() => vi.unstubAllGlobals())

// El perfil está arriba (computadora) y abajo (celular): se prueba el de arriba
const perfilDeArriba = async () =>
  within(await screen.findByRole('banner')).getByRole('button', { name: 'Tu perfil y opciones' })

describe('la barra', () => {
  it('avisa en la foto que hay novedades sin ver y las abre desde el menú, con la versión', async () => {
    novedadesVistas = '3.0.11'
    abrir([])
    const foto = await within(await screen.findByRole('banner')).findByRole('button', {
      name: 'Tu perfil y opciones, con novedades',
    })
    fireEvent.keyDown(foto, { key: 'Enter' })
    fireEvent.click(await screen.findByRole('menuitem', { name: /Novedades.*4\.0\.0/ }))
    await screen.findByText('Usas la versión 4.0.0')
  })

  it('el video de cómo se usa siempre se abre desde el menú de perfil', async () => {
    abrir([])
    fireEvent.keyDown(await perfilDeArriba(), { key: 'Enter' })
    fireEvent.click(await screen.findByRole('menuitem', { name: /^Cómo se usa/ }))
    expect(await screen.findByRole('list', { name: 'Partes del video' })).toBeInTheDocument()
  })

  it('la firma de correo se abre desde el menú de perfil', async () => {
    abrir([])
    fireEvent.keyDown(await perfilDeArriba(), { key: 'Enter' })
    fireEvent.click(await screen.findByRole('menuitem', { name: 'Mi firma de correo' }))
    expect(await screen.findByRole('dialog', { name: 'Mi firma de correo' })).toBeInTheDocument()
  })

  it('el menú de perfil cambia el tema sin cerrarse', async () => {
    abrir([])
    fireEvent.keyDown(await perfilDeArriba(), {
      key: 'Enter',
    })
    const tema = await screen.findByRole('menuitemradio', { name: 'Oscuro' })
    fireEvent.click(tema)
    expect(document.documentElement).toHaveClass('dark')
    expect(tema).toBeChecked()
    fireEvent.click(screen.getByRole('menuitemradio', { name: 'Claro' }))
    expect(document.documentElement).not.toHaveClass('dark')
  })

  it('muestra solo las áreas que el rol permite, con lo que hay por hacer en cada módulo', async () => {
    abrir(['soporte.tickets.crear'])
    const barra = await screen.findByRole('navigation', { name: 'Navegación principal' })
    expect(within(barra).queryByRole('button', { name: 'Inventario' })).toBeNull()
    fireEvent.keyDown(within(barra).getByRole('button', { name: 'Soporte' }), { key: 'Enter' })
    expect(await screen.findByRole('menuitem', { name: /^Tickets/ })).toBeInTheDocument()
    expect(
      await screen.findByRole('menuitem', { name: /Solicitudes Solicitudes por aprobar: 2/ }),
    ).toBeInTheDocument()
  })

  it('Administración solo aparece con sus permisos, y en el celular en el engranaje de arriba', async () => {
    abrir(['seguridad.roles.ver'])
    const barra = await screen.findByRole('navigation', { name: 'Navegación principal' })
    const abajo = screen.getByRole('navigation', { name: 'Navegación del celular' })
    expect(within(abajo).queryByRole('button', { name: 'Administración' })).toBeNull()
    expect(screen.getAllByRole('button', { name: 'Administración' })).toHaveLength(2)
    fireEvent.keyDown(within(barra).getByRole('button', { name: 'Administración' }), {
      key: 'Enter',
    })
    expect(await screen.findByRole('menuitem', { name: /^Seguridad/ })).toBeInTheDocument()
    expect(screen.queryByRole('menuitem', { name: /^Catálogos/ })).toBeNull()
  })

  it('sin permisos de administración no aparece', async () => {
    abrir([])
    await screen.findByRole('navigation', { name: 'Navegación principal' })
    expect(screen.queryByRole('button', { name: 'Administración' })).toBeNull()
  })

  it('la campana dice cuántos avisos faltan leer y los abre al lado', async () => {
    abrir([])
    fireEvent.click(await screen.findByRole('button', { name: 'Avisos: 3 sin leer' }))
    expect(await screen.findByRole('dialog', { name: 'Avisos' })).toBeInTheDocument()
  })

  it('la barra dice el puesto, y el menú el puesto y debajo el área y la sede', async () => {
    abrir([])
    const boton = await perfilDeArriba()
    expect(await within(boton).findByText('Analista de TI')).toBeInTheDocument()
    expect(within(boton).queryByText('TI')).toBeNull()
    fireEvent.keyDown(boton, { key: 'Enter' })
    const perfil = await screen.findByRole('menuitem', { name: /Analista de TI/ })
    expect(within(perfil).getByText('TI, Paita')).toBeInTheDocument()
  })

  it('en Mi perfil se ve la ficha y se elige por dónde llegan los avisos', async () => {
    abrir([])
    fireEvent.keyDown(await perfilDeArriba(), {
      key: 'Enter',
    })
    fireEvent.click(await screen.findByRole('menuitem', { name: /Ana Ruiz/ }))
    expect(
      await within(await screen.findByRole('dialog')).findByText('Analista de TI'),
    ).toBeInTheDocument()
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

  it('Mi perfil muestra tres equipos y el resto se abre ahí mismo', async () => {
    const equipo = (i: number) => ({
      asignacionId: i,
      etiqueta: `E${i}`,
      tipo: 'Laptop',
      fabricante: 'HP',
      modelo: `Modelo ${i}`,
    })
    misEquipos = [1, 2, 3, 4, 5].map(equipo)
    abrir([])
    fireEvent.keyDown(await perfilDeArriba(), { key: 'Enter' })
    fireEvent.click(await screen.findByRole('menuitem', { name: /Ana Ruiz/ }))
    const panel = within(await screen.findByRole('dialog'))
    fireEvent.click(await panel.findByRole('button', { name: 'Ver los 5' }))
    expect(panel.getByText('HP Modelo 5')).toBeInTheDocument()
    fireEvent.click(panel.getByRole('button', { name: 'Ver menos' }))
    expect(panel.queryByText('HP Modelo 5')).toBeNull()
  })
})
