import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import {
  createMemoryHistory,
  createRootRoute,
  createRouter,
  RouterProvider,
} from '@tanstack/react-router'
import { fireEvent, render, screen, waitFor } from '@testing-library/react'
import { afterEach, beforeEach, expect, it, vi } from 'vitest'
import { buscarPorCodigo, codigosPosibles } from './buscar-codigo'
import { Escaner } from './escaner'

const leerImagen = vi.hoisted(() => vi.fn<(archivo: Blob) => Promise<string | null>>())
vi.mock('@/compartido/leer-imagen', () => ({ leerImagen }))

const EQUIPOS = [
  { etiqueta: 'BFPTLF0001', numeroSerie: '350000000000001', imei2: '350000000000002' },
  { etiqueta: 'BFPTLF00012', numeroSerie: 'OTRA', imei2: null },
  { etiqueta: 'CROCMP0005', numeroSerie: 'PF3ABCDE', imei2: null },
]
const buscados: string[] = []

beforeEach(() => {
  buscados.length = 0
  vi.stubGlobal('fetch', async (url: string) => {
    const texto = new URL(url, 'http://localhost').searchParams.get('busqueda') ?? ''
    buscados.push(texto)
    const datos = EQUIPOS.filter((e) =>
      [e.etiqueta, e.numeroSerie, e.imei2].some((v) => v?.includes(texto)),
    ).map(({ imei2: _, ...e }) => e)
    return new Response(JSON.stringify({ datos, total: datos.length }), {
      headers: { 'Content-Type': 'application/json' },
    })
  })
})
afterEach(() => {
  vi.unstubAllGlobals()
  Reflect.deleteProperty(navigator, 'mediaDevices')
})

function abrir() {
  const alCerrar = vi.fn()
  const router = createRouter({
    routeTree: createRootRoute({ component: () => <Escaner abierto alCerrar={alCerrar} /> }),
    history: createMemoryHistory({ initialEntries: ['/'] }),
  })
  render(
    <QueryClientProvider client={new QueryClient()}>
      <RouterProvider router={router as never} />
    </QueryClientProvider>,
  )
  return { alCerrar, router }
}

it('encuentra por etiqueta exacta, por serie y por cualquiera de los IMEI', async () => {
  expect(await buscarPorCodigo(' bfptlf0001 ')).toBe('BFPTLF0001')
  expect(await buscarPorCodigo('PF3ABCDE')).toBe('CROCMP0005')
  expect(await buscarPorCodigo('350000000000002')).toBe('BFPTLF0001')
  // Una parte de un código no es ese equipo
  expect(await buscarPorCodigo('BFPTLF')).toBeNull()
})

it('quita el prefijo que algunas marcas ponen a la serie', () => {
  expect(codigosPosibles('1S20XXS01234PF3ABCDE')).toEqual(['1S20XXS01234PF3ABCDE', 'PF3ABCDE'])
  expect(codigosPosibles('SC02ABCDEFGH')).toEqual(['SC02ABCDEFGH', 'C02ABCDEFGH'])
  expect(codigosPosibles('BFPTLF0001')).toEqual(['BFPTLF0001'])
})

it('sin cámara se escribe el código y se abre el equipo', async () => {
  const { alCerrar, router } = abrir()
  expect(await screen.findByText('Aquí no se puede usar la cámara')).toBeInTheDocument()
  fireEvent.click(screen.getByRole('button', { name: 'Escribir código' }))
  const campo = screen.getByRole('textbox', { name: 'Etiqueta, serie o IMEI' })

  fireEvent.change(campo, { target: { value: 'ABC123' } })
  fireEvent.click(screen.getByRole('button', { name: 'Buscar' }))
  expect(await screen.findByText('ABC123')).toBeInTheDocument()
  expect(alCerrar).not.toHaveBeenCalled()

  fireEvent.change(campo, { target: { value: 'CROCMP0005' } })
  fireEvent.click(screen.getByRole('button', { name: 'Buscar' }))
  await waitFor(() => expect(alCerrar).toHaveBeenCalled())
  await waitFor(() =>
    expect(router.state.location.search).toMatchObject({ ver: 'equipo:CROCMP0005' }),
  )
})

it('lee el código de una foto, y si no se ve ninguno lo dice', async () => {
  const { alCerrar, router } = abrir()
  const foto = await screen.findByLabelText('Foto con el código')
  const elegir = () =>
    fireEvent.change(foto, { target: { files: [new File(['x'], 'a.png', { type: 'image/png' })] } })

  leerImagen.mockResolvedValueOnce(null)
  elegir()
  expect(await screen.findByText(/No se ve ningún código en la foto/)).toBeInTheDocument()

  leerImagen.mockRejectedValueOnce(new Error('formato'))
  elegir()
  expect(await screen.findByText('No se pudo abrir esa imagen.')).toBeInTheDocument()
  expect(buscados).toEqual([])
  expect(alCerrar).not.toHaveBeenCalled()

  leerImagen.mockResolvedValueOnce('PF3ABCDE')
  elegir()
  await waitFor(() => expect(alCerrar).toHaveBeenCalled())
  await waitFor(() =>
    expect(router.state.location.search).toMatchObject({ ver: 'equipo:CROCMP0005' }),
  )
})

it('lee con la cámara, no repite el código que no es de nadie y la apaga al salir', async () => {
  const parar = vi.fn()
  const pista = { stop: parar, getCapabilities: () => ({}), applyConstraints: vi.fn() }
  const flujo = { getTracks: () => [pista], getVideoTracks: () => [pista] }
  Object.defineProperty(navigator, 'mediaDevices', {
    configurable: true,
    value: { getUserMedia: async () => flujo },
  })
  vi.spyOn(HTMLMediaElement.prototype, 'play').mockResolvedValue()
  vi.spyOn(HTMLMediaElement.prototype, 'readyState', 'get').mockReturnValue(4)
  let vista = 'NOEXISTE'
  vi.stubGlobal(
    'BarcodeDetector',
    class {
      static getSupportedFormats = async () => ['qr_code', 'code_128']
      detect = async () => [{ rawValue: vista }]
    },
  )

  const { alCerrar } = abrir()
  expect(await screen.findByText('NOEXISTE')).toBeInTheDocument()
  await new Promise((r) => setTimeout(r, 400))
  expect(buscados).toEqual(['NOEXISTE'])

  vista = 'BFPTLF0001'
  expect(await screen.findByText('BFPTLF0001')).toBeInTheDocument()
  await waitFor(() => expect(alCerrar).toHaveBeenCalledTimes(1))
  expect(parar).not.toHaveBeenCalled()

  // Al escribir el código la cámara se oculta y se apaga
  fireEvent.click(screen.getByRole('button', { name: 'Escribir código' }))
  await waitFor(() => expect(parar).toHaveBeenCalled())
  expect(document.querySelector('video')).toBeNull()
  fireEvent.click(screen.getByRole('button', { name: 'Volver' }))
  expect(await screen.findByText('Apunta al QR o al código de barras')).toBeInTheDocument()
})
