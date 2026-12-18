import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { fireEvent, render, screen, waitFor } from '@testing-library/react'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { BuscarPersona } from './buscar-persona'

const json = (datos: unknown) =>
  Promise.resolve(
    new Response(JSON.stringify(datos), {
      status: 200,
      headers: { 'Content-Type': 'application/json' },
    }),
  )

function abrir(permisos: string[]) {
  const alElegir = vi.fn()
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
      <BuscarPersona id="persona" elegida={null} alElegir={alElegir} />
    </QueryClientProvider>,
  )
  return alElegir
}

afterEach(() => vi.unstubAllGlobals())

describe('buscar persona', () => {
  it('si no existe, la registra con su DNI (sin Planillas, con el nombre buscado) y la deja elegida', async () => {
    const pedidos: { url: string; metodo: string; cuerpo?: unknown }[] = []
    vi.stubGlobal('fetch', (url: string, opciones: RequestInit = {}) => {
      pedidos.push({
        url,
        metodo: opciones.method ?? 'GET',
        cuerpo: opciones.body && JSON.parse(String(opciones.body)),
      })
      if (url.includes('/rrhh/')) return json({ encontrado: false })
      if (opciones.method === 'POST') return json({ id: 9, mensaje: 'Persona creada.' })
      if (url.includes('texto=72345678'))
        return json([
          {
            id: 9,
            nombre: 'Pedro Pascal',
            numeroDocumento: '72345678',
            cargo: null,
            empresa: null,
          },
        ])
      return json([])
    })
    const alElegir = abrir(['organizacion.personas.crear'])

    fireEvent.change(screen.getByPlaceholderText('DNI o nombre'), {
      target: { value: 'pedro pascal' },
    })
    fireEvent.click(await screen.findByRole('button', { name: 'Registrar persona nueva' }))

    // El DNI es obligatorio
    fireEvent.click(screen.getByRole('button', { name: 'Buscar' }))
    expect(screen.getByText('Escribe su DNI (8 dígitos) u otro documento.')).toBeInTheDocument()

    fireEvent.change(screen.getByLabelText('DNI'), { target: { value: '72345678' } })
    fireEvent.click(screen.getByRole('button', { name: 'Buscar' }))
    expect(await screen.findByText(/No está en Planillas/)).toBeInTheDocument()
    expect(screen.getByLabelText('Nombres')).toHaveValue('pedro')
    expect(screen.getByLabelText('Apellidos')).toHaveValue('pascal')

    fireEvent.click(screen.getByRole('button', { name: 'Registrar y elegir' }))
    await waitFor(() =>
      expect(alElegir).toHaveBeenCalledWith(
        expect.objectContaining({ id: 9, nombre: 'Pedro Pascal' }),
      ),
    )
    expect(pedidos.find((p) => p.metodo === 'POST')?.cuerpo).toEqual(
      expect.objectContaining({
        numeroDocumento: '72345678',
        nombres: 'pedro',
        apellidos: 'pascal',
      }),
    )
  })

  it('sin permiso para crear personas no ofrece registrarla', async () => {
    vi.stubGlobal('fetch', () => json([]))
    abrir([])
    fireEvent.change(screen.getByPlaceholderText('DNI o nombre'), {
      target: { value: 'pedro pascal' },
    })

    expect(
      await screen.findByText(/pide que la registre quien gestiona Personas/),
    ).toBeInTheDocument()
    expect(
      screen.queryByRole('button', { name: 'Registrar persona nueva' }),
    ).not.toBeInTheDocument()
  })
})
