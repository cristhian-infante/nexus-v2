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
  avisarCorreo: true,
  avisarTeams: false,
  teamsDisponible: true,
}
const ACTA = {
  id: 9,
  codigo: 'ACT-9',
  tipo: 'ENTREGA',
  estado: 'PENDIENTE',
  version: 1,
  equipo: 'HP ENVY',
  creadaEn: '2026-11-12T10:00:00',
  firmas: [],
  evidencias: [],
  posteriores: [],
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
            : String(url).includes('/actas/9')
              ? ACTA
              : String(url).includes('/api/inventario/actas')
                ? { datos: [ACTA], pagina: 1, porPagina: 20, total: 1, ultimaPagina: 1 }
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

const volver = () => fireEvent.click(screen.getByRole('button', { name: 'Volver' }))

async function abrirConfiguracion() {
  fireEvent.click(await perfilDeArriba())
  fireEvent.click(await screen.findByRole('button', { name: 'Configuración' }))
}

describe('la barra', () => {
  it('avisa en la foto que hay novedades sin ver y las abre desde el menú, con la versión', async () => {
    novedadesVistas = '3.0.11'
    abrir([])
    const foto = await within(await screen.findByRole('banner')).findByRole('button', {
      name: 'Tu perfil y opciones, con novedades',
    })
    fireEvent.click(foto)
    fireEvent.click(await screen.findByRole('button', { name: /Novedades.*4\.0\.0/ }))
    await screen.findByText('Usas la versión 4.0.0')
  })

  it('el video de cómo se usa siempre se abre desde el menú de perfil', async () => {
    abrir([])
    fireEvent.click(await perfilDeArriba())
    fireEvent.click(await screen.findByRole('button', { name: /^Cómo se usa/ }))
    expect(await screen.findByRole('list', { name: 'Partes del video' })).toBeInTheDocument()
  })

  it('la firma de correo se abre desde Configuración', async () => {
    abrir([])
    await abrirConfiguracion()
    fireEvent.click(await screen.findByRole('button', { name: /^Mi firma de correo/ }))
    expect(await screen.findByRole('dialog', { name: 'Mi firma de correo' })).toBeInTheDocument()
  })

  it('el tema se cambia en Configuración', async () => {
    abrir([])
    await abrirConfiguracion()
    const oscuro = await screen.findByRole('radio', { name: 'Oscuro' })
    fireEvent.click(oscuro)
    expect(document.documentElement).toHaveClass('dark')
    expect(oscuro).toBeChecked()
    fireEvent.click(screen.getByRole('radio', { name: 'Claro' }))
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
    const campana = await screen.findByRole('button', { name: 'Avisos: 3 sin leer' })
    expect(campana).toHaveTextContent('3')
    fireEvent.click(campana)
    expect(await screen.findByRole('dialog', { name: 'Avisos' })).toBeInTheDocument()
  })

  it('la barra dice el puesto, y Mi perfil el puesto con la sede y el área', async () => {
    abrir([])
    const boton = await perfilDeArriba()
    expect(await within(boton).findByText('Analista de TI')).toBeInTheDocument()
    fireEvent.click(boton)
    fireEvent.click(await screen.findByRole('button', { name: /Ana Ruiz/ }))
    const panel = within(await screen.findByRole('dialog'))
    expect(await panel.findByText('Analista de TI')).toBeInTheDocument()
    expect(panel.getByText('Paita, TI')).toBeInTheDocument()
  })

  it('en Configuración se elige por dónde llegan los avisos', async () => {
    abrir([])
    await abrirConfiguracion()
    fireEvent.click(await screen.findByRole('switch', { name: 'Avisos por Teams' }))
    await waitFor(() =>
      expect(pedidos).toHaveBeenCalledWith(
        'PUT',
        expect.stringContaining('/api/yo/avisos'),
        JSON.stringify({ correo: true, teams: true }),
      ),
    )
    await waitFor(() =>
      expect(screen.getByRole('switch', { name: 'Avisos por Teams' })).toBeChecked(),
    )
  })

  it('Mi perfil dice cuántos equipos tienes y los muestra ahí mismo al tocarlos', async () => {
    const equipo = (i: number) => ({
      asignacionId: i,
      etiqueta: `E${i}`,
      tipo: 'Laptop',
      fabricante: 'HP',
      modelo: `Modelo ${i}`,
    })
    misEquipos = [1, 2, 3, 4, 5, 6, 7].map(equipo)
    abrir([])
    fireEvent.click(await perfilDeArriba())
    fireEvent.click(await screen.findByRole('button', { name: /Ana Ruiz/ }))
    expect(screen.queryByText('HP Modelo 7')).toBeNull()
    fireEvent.click(await screen.findByRole('button', { name: /Mis equipos\s*7/ }))
    expect(screen.getByText('HP Modelo 7')).toBeInTheDocument()
    volver()
    expect(await screen.findByRole('dialog', { name: 'Mi perfil' })).toBeInTheDocument()
    volver()
    expect(await screen.findByRole('dialog', { name: 'Tu cuenta' })).toBeInTheDocument()
  })

  it('las actas se listan ahí mismo, una se abre al lado y al cerrarla se vuelve a la lista', async () => {
    abrir([])
    fireEvent.click(await perfilDeArriba())
    fireEvent.click(await screen.findByRole('button', { name: /Ana Ruiz/ }))
    fireEvent.click(await screen.findByRole('button', { name: /Mis actas\s*1/ }))
    fireEvent.click(await screen.findByRole('button', { name: /Entrega de HP ENVY.*Por firmar/ }))
    expect(await screen.findByRole('heading', { name: 'ACT-9' })).toBeInTheDocument()
    fireEvent.click(screen.getByRole('button', { name: 'Cerrar' }))
    expect(await screen.findByRole('dialog', { name: 'Mis actas' })).toBeInTheDocument()
  })
})
