import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import {
  createMemoryHistory,
  createRootRoute,
  createRouter,
  RouterProvider,
} from '@tanstack/react-router'
import { fireEvent, render, screen, waitFor, within } from '@testing-library/react'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { api } from '@/nucleo/api'
import { VERSIONES } from './datos'
import { esPosterior, hayAlgoNuevo, numeroDe, puedeAbrir, type VersionPublicada } from './modelo'
import { PanelLateral } from '@/compartido/panel'
import { Novedades } from './novedades'

const todo = () => true
const nada = (permiso?: string | readonly string[] | null) => !permiso

describe('qué cuenta como nuevo', () => {
  const version = (desde?: string, permiso?: string) =>
    [
      {
        version: '4.0',
        fecha: null,
        titulo: '',
        cambios: [{ tipo: 'nuevo', texto: '', desde, permiso }],
      },
    ] as unknown as VersionPublicada[]

  it('compara las versiones por número, no como texto', () => {
    expect(esPosterior('3.0.11', '3.0.9')).toBe(true)
    expect(esPosterior('4.0', '4.0.0')).toBe(false)
    expect(numeroDe('v4.0.1-SNAPSHOT')).toBe('4.0.1')
    expect(numeroDe('desarrollo')).toBeNull()
  })

  it('avisa solo si hay algo posterior a lo visto y que esa persona puede ver', () => {
    expect(hayAlgoNuevo(version(), '3.0.11', nada)).toBe(true)
    expect(hayAlgoNuevo(version(), '4.0.0', nada)).toBe(false)
    expect(hayAlgoNuevo(version('4.0.1'), '4.0.0', nada)).toBe(true)
    expect(hayAlgoNuevo(version('4.0.1', 'de.ti'), '4.0.0', nada)).toBe(false)
    expect(hayAlgoNuevo(version(), null, nada)).toBe(true)
  })
})

describe('la lista publicada', () => {
  it('va de la más nueva a la más antigua y todos sus enlaces llevan a una pantalla que existe', () => {
    VERSIONES.slice(1).forEach((v, i) =>
      expect(esPosterior(VERSIONES[i].version, v.version)).toBe(true),
    )
    const rotos = VERSIONES.flatMap((v) => v.cambios)
      .filter((c) => c.enlace && !puedeAbrir(c.enlace, todo))
      .map((c) => c.enlace)
    expect(rotos).toEqual([])
  })
})

describe('el panel', () => {
  const abrir = async (permisos: string[]) => {
    vi.spyOn(api, 'get').mockResolvedValue({ version: '4.0.0', versionVista: '3.0.11' })
    const marcar = vi
      .spyOn(api, 'put')
      .mockResolvedValue({ version: '4.0.0', versionVista: '4.0.0' })
    const cliente = new QueryClient()
    cliente.setQueryData(['yo'], { id: 7, nombre: 'Ana', correo: null, roles: [], permisos })
    const router = createRouter({
      routeTree: createRootRoute({
        component: () => (
          <PanelLateral abierto alCerrar={() => undefined}>
            <Novedades alCerrar={() => undefined} />
          </PanelLateral>
        ),
      }),
      history: createMemoryHistory({ initialEntries: ['/'] }),
    })
    render(
      <QueryClientProvider client={cliente}>
        <RouterProvider router={router as never} />
      </QueryClientProvider>,
    )
    await screen.findByText('Usas la versión 4.0.0')
    return marcar
  }
  afterEach(() => vi.restoreAllMocks())

  it('abre la última, la da por vista una sola vez y a quien no es de TI no le cuenta lo de TI', async () => {
    const marcar = await abrir([])
    const ultima = await screen.findByRole('region', { name: 'Versión 4.0' })
    within(ultima).getByText(/Inicio muestra solo/)
    expect(within(ultima).queryByText(/formatos de actas/)).toBeNull()
    expect(
      within(screen.getByRole('region', { name: 'Versión 3.0' })).getByRole('button'),
    ).toHaveAttribute('aria-expanded', 'false')
    await waitFor(() => expect(marcar).toHaveBeenCalledTimes(1))
    expect(marcar).toHaveBeenCalledWith('/api/novedades/vista', {})
  })

  it('TI ve lo suyo, y al buscar aparece en cualquier versión, sin importar las tildes', async () => {
    await abrir(['configuracion.formatos.gestionar'])
    await screen.findByText(/formatos de actas/)
    fireEvent.change(screen.getByRole('searchbox', { name: 'Buscar un cambio' }), {
      target: { value: 'garantia' },
    })
    await waitFor(() => expect(screen.queryByText(/formatos de actas/)).toBeNull())
    fireEvent.change(screen.getByRole('searchbox', { name: 'Buscar un cambio' }), {
      target: { value: 'zzz' },
    })
    await screen.findByText(/Ningún cambio coincide/)
  })
})
