import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { fireEvent, render, screen, waitFor } from '@testing-library/react'
import { afterEach, describe, expect, it, vi } from 'vitest'
import type { DetalleEquipo } from './modelo'
import { SoftwareEquipo } from './software-equipo'

const json = (datos: unknown) =>
  Promise.resolve(
    new Response(JSON.stringify(datos), {
      status: 200,
      headers: { 'Content-Type': 'application/json' },
    }),
  )

const configuraciones = (vpn: boolean) => ({
  items: [
    { clave: 'antivirus', texto: 'Antivirus instalado', marcado: true },
    { clave: 'vpn', texto: 'VPN configurada', marcado: vpn },
  ],
  fechaVerificacion: null,
  verificadoPor: null,
  acta: null,
})

const equipo = {
  etiqueta: 'OSFLAP0150',
  sistemaOperativo: { id: 1, nombre: 'Windows 11 Pro', esAntivirus: false },
  osLicenciado: true,
  aplicaciones: [{ id: 2, nombre: 'ESET', esAntivirus: true }],
} as DetalleEquipo

function abrir(permisos: string[]) {
  const cliente = new QueryClient()
  cliente.setQueryData(['yo'], {
    id: 1,
    nombre: 'TI',
    correo: 'ti@ejemplo.test',
    roles: [],
    permisos,
  })
  render(
    <QueryClientProvider client={cliente}>
      <SoftwareEquipo e={equipo} />
    </QueryClientProvider>,
  )
}

afterEach(() => vi.unstubAllGlobals())

describe('software y configuración', () => {
  it('marca una configuración y guarda todas las marcas', async () => {
    const enviados: unknown[] = []
    vi.stubGlobal('fetch', (_url: string, opciones: RequestInit = {}) => {
      if (opciones.method === 'PUT') {
        enviados.push(JSON.parse(String(opciones.body)))
        return json(configuraciones(true))
      }
      return json(configuraciones(false))
    })
    abrir(['inventario.equipos.editar'])

    expect(await screen.findByText(/1 de 2 hechas/)).toBeInTheDocument()
    fireEvent.click(screen.getByRole('button', { name: 'Editar las configuraciones' }))
    fireEvent.click(await screen.findByRole('switch', { name: 'VPN configurada' }))
    fireEvent.click(screen.getByRole('button', { name: 'Guardar cambios' }))

    await waitFor(() => expect(enviados).toEqual([{ antivirus: true, vpn: true }]))
    expect(await screen.findByText(/2 de 2 hechas/)).toBeInTheDocument()
  })

  it('sin permiso de editar no ofrece cambiarlas', async () => {
    vi.stubGlobal('fetch', () => json(configuraciones(false)))
    abrir([])

    expect(await screen.findByText(/1 de 2 hechas/)).toBeInTheDocument()
    expect(
      screen.queryByRole('button', { name: 'Editar las configuraciones' }),
    ).not.toBeInTheDocument()
  })
})
