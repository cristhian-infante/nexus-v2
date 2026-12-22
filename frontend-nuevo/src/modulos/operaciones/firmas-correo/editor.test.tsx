import { createRef } from 'react'
import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { fireEvent, render, screen, waitFor } from '@testing-library/react'
import { afterEach, beforeEach, expect, it, vi } from 'vitest'
import { EditorDePlantilla } from './editor'
import type { PlantillaFirma } from './firma'
import { LienzoDeFirma } from './lienzo'

const PLANTILLA: PlantillaFirma = {
  empresaId: 1,
  empresa: 'OSF',
  fondoUrl: '/fondo',
  fuentes: [],
  campos: [
    { id: 'a', tipo: 'nombre', x: 40, y: 20, tamano: 20, color: '#13304F' },
    { id: 'b', tipo: 'cargo', x: 40, y: 60, tamano: 14, color: '#333333', fuenteId: 99 },
  ],
  anchoFinal: 540,
  ubicaciones: [],
  sedes: [{ id: 3, nombre: 'Surco' }],
  limiteTexto: null,
  actualizadoEn: '2026-01-01T00:00:00',
}

let guardado: Record<string, unknown> | undefined
let dibujos = 0

beforeEach(() => {
  guardado = undefined
  dibujos = 0
  vi.stubGlobal('fetch', (_ruta: string, opciones?: RequestInit) => {
    if (opciones?.method === 'PUT') guardado = JSON.parse(String(opciones.body))
    return Promise.resolve(new Response(JSON.stringify({ ...PLANTILLA, ...guardado })))
  })
  vi.spyOn(HTMLCanvasElement.prototype, 'getContext').mockImplementation((() => ({
    clearRect: () => dibujos++,
    drawImage: () => {},
    fillRect: () => {},
    fillText: () => {},
    measureText: (texto: string) => ({ width: texto.length * 5 }),
  })) as never)
})
afterEach(() => {
  vi.unstubAllGlobals()
  vi.restoreAllMocks()
})

it('la firma se dibuja aunque nadie pida las cajas', () => {
  render(
    <LienzoDeFirma
      ref={createRef<HTMLCanvasElement>()}
      fondo={new Image()}
      campos={PLANTILLA.campos}
      datos={null}
      ubicaciones={[]}
      limiteTexto={null}
      titulo="Firma"
    />,
  )
  expect(dibujos).toBeGreaterThan(0)
})

it('se mueve un dato con las flechas y se guarda; dibujar no se repite sin fin', async () => {
  const cliente = new QueryClient({
    defaultOptions: { queries: { staleTime: Infinity, retry: false } },
  })
  cliente.setQueryData(['yo'], { id: 1, nombre: 'TI', correo: null, roles: [], permisos: [] })
  cliente.setQueryData(['firmas', 'plantilla', 1], PLANTILLA)
  const fondo = new Image()
  Object.defineProperties(fondo, { naturalWidth: { value: 600 }, naturalHeight: { value: 200 } })
  cliente.setQueryData(['firma-recursos', 1, '/fondo', PLANTILLA.actualizadoEn, ''], fondo)
  render(
    <QueryClientProvider client={cliente}>
      <EditorDePlantilla empresaId={1} alCerrar={vi.fn()} />
    </QueryClientProvider>,
  )
  const nombre = await screen.findByRole('button', { name: 'Nombre' })
  expect(screen.getByRole('button', { name: 'Guardar plantilla' })).toHaveProperty('disabled', true)
  fireEvent.focus(nombre)
  fireEvent.keyDown(nombre, { key: 'ArrowRight', shiftKey: true })
  expect(await screen.findByLabelText('Desde la izquierda')).toHaveProperty('value', '50')
  // No se monta sobre el cargo, que está debajo
  fireEvent.keyDown(nombre, { key: 'ArrowDown', shiftKey: true })
  fireEvent.keyDown(nombre, { key: 'ArrowDown', shiftKey: true })
  fireEvent.keyDown(nombre, { key: 'ArrowDown', shiftKey: true })
  expect(screen.getByLabelText('Desde arriba')).toHaveProperty('value', '30')

  fireEvent.click(screen.getByRole('button', { name: 'Guardar plantilla' }))
  await waitFor(() => expect(guardado).toBeTruthy())
  // La letra que ya no existe se guarda como Arial
  expect(guardado).toMatchObject({
    campos: [
      { id: 'a', x: 50, y: 30 },
      { id: 'b', fuenteId: null },
    ],
  })
  expect(dibujos).toBeLessThan(60)
})
