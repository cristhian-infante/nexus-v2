import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { fireEvent, render, screen, waitFor } from '@testing-library/react'
import { afterEach, beforeEach, expect, it, vi } from 'vitest'
import { Sheet, SheetContent } from '@/components/ui/sheet'
import type { ModeloSinPrecio, ResumenCalidad, SinActa } from './modelo'
import { FilasDeRevision } from './revisiones'
import { GenerarVarias } from './sin-acta'

let pedidos: { ruta: string; cuerpo: Record<string, unknown> }[]

beforeEach(() => {
  pedidos = []
  vi.stubGlobal('fetch', (ruta: string, opciones?: RequestInit) => {
    pedidos.push({ ruta, cuerpo: JSON.parse(String(opciones?.body)) })
    return Promise.resolve(new Response(JSON.stringify({ generadas: [{}], omitidas: [] })))
  })
})
afterEach(() => vi.unstubAllGlobals())

function mostrar(contenido: React.ReactNode) {
  const cliente = new QueryClient({ defaultOptions: { queries: { staleTime: Infinity } } })
  cliente.setQueryData(['yo'], {
    id: 1,
    nombre: 'TI',
    correo: null,
    roles: [],
    permisos: ['inventario.modelos.editar'],
  })
  render(<QueryClientProvider client={cliente}>{contenido}</QueryClientProvider>)
}

it('guarda de una vez solo los precios creíbles; el dudoso queda vacío y con su aviso', async () => {
  const modelo = (modeloId: number, tipo: string, sugerido: number): ModeloSinPrecio => ({
    modeloId,
    nombre: `Modelo ${modeloId}`,
    fabricante: null,
    tipo,
    equipos: 1,
    sugerido,
    monedaSugerida: 'PEN',
    compras: 1,
  })
  const r = {
    modelosSinPrecio: [modelo(1, 'Smartphone', 260), modelo(2, 'Laptop', 15.23)],
  } as ResumenCalidad
  mostrar(<FilasDeRevision revision="sin-precio" r={r} buscado={undefined} />)

  expect(screen.getByLabelText('Precio de Modelo 1')).toHaveProperty('value', '260')
  expect(screen.getByLabelText('Precio de Modelo 2')).toHaveProperty('value', '')
  expect(screen.getByText(/S\/ 15\.23 es muy bajo para una laptop/)).toBeTruthy()

  fireEvent.click(screen.getByRole('button', { name: 'Usar los 1 que parecen correctos' }))
  const dialogo = await screen.findByRole('alertdialog')
  fireEvent.click(Array.from(dialogo.querySelectorAll('button')).at(-1)!)
  await waitFor(() => expect(pedidos).toHaveLength(1))
  expect(pedidos[0]).toEqual({
    ruta: '/api/inventario/modelos/1/precio',
    cuerpo: { precioReposicion: 260, monedaReposicion: 'PEN' },
  })
})

it('al generar varias actas no envía las que saldrían con un precio de compra dudoso', async () => {
  const fila = (id: number, precioCompra: number) =>
    ({
      id,
      equipo: `OSF${id}`,
      tipo: 'Laptop',
      precioCompra,
      monedaCompra: 'PEN',
      precioModelo: null,
    }) as SinActa
  const alTerminar = vi.fn()
  mostrar(
    <Sheet open>
      <SheetContent>
        <GenerarVarias
          filas={[fila(1, 3500), fila(2, 15.23)]}
          alCancelar={() => {}}
          alTerminar={alTerminar}
        />
      </SheetContent>
    </Sheet>,
  )
  expect(screen.getByText('OSF2')).toBeTruthy()

  fireEvent.click(screen.getByRole('button', { name: 'Generar y enviar' }))
  await waitFor(() => expect(alTerminar).toHaveBeenCalled())
  expect(pedidos[0].cuerpo).toMatchObject({ asignacionIds: [1], precio: 'MODELO' })
})
