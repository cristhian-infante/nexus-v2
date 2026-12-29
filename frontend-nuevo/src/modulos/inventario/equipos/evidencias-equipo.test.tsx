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
  esPerfil: false,
})

const foto = (nombre: string) => new File(['x'], nombre, { type: 'image/jpeg' })

function abrir(existentes: unknown[], subidas: FormData[], perfiles: string[] = []) {
  vi.stubGlobal('fetch', (url: string, opciones: RequestInit = {}) => {
    if (url.endsWith('/perfil')) {
      perfiles.push(`${opciones.method} ${url.split('/evidencias/')[1]}`)
      return Promise.resolve(new Response(null, { status: 204 }))
    }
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

  it('la foto del equipo es la que se marca, y al desmarcarla vuelve la del modelo', async () => {
    const perfiles: string[] = []
    abrir([evidencia(1, 'FRONTAL', 'ENTREGA'), evidencia(2, 'OTRO', 'ENTREGA')], [], perfiles)

    const otra = await screen.findByRole('button', { name: /Usar Otro de Entrega/ })
    expect(otra).toHaveAttribute('aria-pressed', 'false')
    fireEvent.click(otra)
    await waitFor(() => expect(otra).toHaveAttribute('aria-pressed', 'true'))
    expect(screen.getByRole('button', { name: /Usar Frontal/ })).toHaveAttribute(
      'aria-pressed',
      'false',
    )
    fireEvent.click(otra)
    await waitFor(() => expect(otra).toHaveAttribute('aria-pressed', 'false'))
    expect(perfiles).toEqual(['PUT 2/perfil', 'DELETE perfil'])
  })

  it('al subir varias se puede marcar cuál será la del equipo', async () => {
    const subidas: FormData[] = []
    const perfiles: string[] = []
    abrir([], subidas, perfiles)
    fireEvent.click(await screen.findByRole('button', { name: 'Agregar fotos' }))
    fireEvent.change(screen.getByLabelText('elígelas'), {
      target: { files: [foto('a.jpg'), foto('b.jpg')] },
    })
    fireEvent.click(screen.getByRole('button', { name: 'Usar b.jpg como foto del equipo' }))
    fireEvent.click(screen.getByRole('button', { name: 'Subir 2 fotos' }))
    await waitFor(() => expect(perfiles).toEqual(['PUT 99/perfil']))
    expect(subidas).toHaveLength(2)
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
