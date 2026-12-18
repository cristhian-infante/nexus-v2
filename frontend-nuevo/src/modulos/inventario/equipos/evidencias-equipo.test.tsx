import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { fireEvent, render, screen, waitFor } from '@testing-library/react'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { EvidenciasEquipo } from './evidencias-equipo'

const json = (datos: unknown, status = 200) =>
  Promise.resolve(
    new Response(JSON.stringify(datos), {
      status,
      headers: { 'Content-Type': 'application/json' },
    }),
  )

const evidencia = (id: number, categoria: string, tipoEvento: string) => ({
  id,
  categoria,
  tipoEvento,
  nombreOriginal: null,
  mimeType: 'image/jpeg',
  tamanoBytes: 1000,
  notas: null,
  creadoEn: '2026-11-12T09:00:00',
  creadoPor: 'TI',
})

const foto = (nombre: string) => new File(['x'], nombre, { type: 'image/jpeg' })

function abrir(existentes: unknown[], subidas: FormData[]) {
  vi.stubGlobal('fetch', (_url: string, opciones: RequestInit = {}) => {
    if (opciones.method === 'POST') {
      subidas.push(opciones.body as FormData)
      return json(evidencia(99, 'OTRO', 'INSPECCION'), 201)
    }
    return json(existentes)
  })
  const cliente = new QueryClient()
  cliente.setQueryData(['yo'], {
    id: 1,
    nombre: 'TI',
    correo: 'ti@ejemplo.test',
    roles: [],
    permisos: ['inventario.equipos.editar'],
  })
  render(
    <QueryClientProvider client={cliente}>
      <EvidenciasEquipo etiqueta="OSFLAP0150" />
    </QueryClientProvider>,
  )
}

afterEach(() => vi.unstubAllGlobals())

describe('evidencias del equipo', () => {
  it('avisa las sugeridas que faltan y se las propone a las fotos nuevas, cada una con su categoría', async () => {
    const subidas: FormData[] = []
    abrir([evidencia(1, 'FRONTAL', 'REGISTRO_INICIAL')], subidas)

    expect(
      await screen.findByText(/faltan las sugeridas: Trasera, N° de serie/),
    ).toBeInTheDocument()
    fireEvent.click(screen.getByRole('button', { name: 'Agregar fotos' }))
    fireEvent.change(screen.getByLabelText('elígelas'), {
      target: { files: [foto('a.jpg'), foto('b.jpg'), foto('c.jpg')] },
    })

    expect(screen.getByLabelText('Categoría de a.jpg')).toHaveTextContent('Trasera')
    expect(screen.getByLabelText('Categoría de b.jpg')).toHaveTextContent('N° de serie')
    expect(screen.getByLabelText('Categoría de c.jpg')).toHaveTextContent('Otro')

    fireEvent.click(screen.getByRole('button', { name: 'Subir 3 fotos' }))
    await waitFor(() => expect(subidas).toHaveLength(3))
    expect(subidas.map((d) => d.get('categoria'))).toEqual(['TRASERA', 'NUMERO_SERIE', 'OTRO'])
    expect(subidas.every((d) => d.get('tipoEvento') === 'INSPECCION')).toBe(true)
  })

  it('no sube si una categoría pasa del máximo para ese evento', async () => {
    const subidas: FormData[] = []
    abrir(
      [
        evidencia(1, 'FRONTAL', 'INSPECCION'),
        evidencia(2, 'TRASERA', 'INSPECCION'),
        evidencia(3, 'NUMERO_SERIE', 'INSPECCION'),
        evidencia(4, 'OTRO', 'INSPECCION'),
      ],
      subidas,
    )

    fireEvent.click(await screen.findByRole('button', { name: 'Agregar fotos' }))
    fireEvent.change(screen.getByLabelText('elígelas'), {
      target: { files: [foto('a.jpg'), foto('b.jpg')] },
    })
    fireEvent.click(screen.getByRole('button', { name: 'Subir 2 fotos' }))

    expect(await screen.findByText(/Ya hay 2 fotos de Otro en Inspección/)).toBeInTheDocument()
    expect(subidas).toHaveLength(0)
  })
})
