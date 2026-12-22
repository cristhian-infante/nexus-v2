import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { fireEvent, render, screen, waitFor } from '@testing-library/react'
import { afterEach, beforeEach, expect, it, vi } from 'vitest'
import { Sheet, SheetContent } from '@/components/ui/sheet'
import { FichaDePrograma } from './ficha'
import { FormularioLicencia, UnirRepetidos } from './formularios'
import type { DetallePrograma, Licencia, Programa } from './modelo'

let pedidos: { metodo: string; ruta: string; cuerpo: unknown }[]

beforeEach(() => {
  pedidos = []
  vi.stubGlobal('fetch', (ruta: string, opciones?: RequestInit) => {
    pedidos.push({
      metodo: opciones?.method ?? 'GET',
      ruta,
      cuerpo: opciones?.body ? JSON.parse(String(opciones.body)) : undefined,
    })
    return Promise.resolve(new Response(JSON.stringify({ estado: true, enUso: 2 })))
  })
})
afterEach(() => vi.unstubAllGlobals())

const programa = (id: number, nombreMostrar: string, instalaciones: number) =>
  ({
    ficha: {
      id,
      nombre: nombreMostrar,
      nombreMostrar,
      instalaciones,
      licencias: 1,
      requiereLicencia: true,
      estado: true,
    },
    slug: 'aplicaciones',
    sinLicencia: 1,
    vence: null,
  }) as Programa

function mostrar(contenido: React.ReactNode, detalle?: DetallePrograma, permisos: string[] = []) {
  const cliente = new QueryClient({ defaultOptions: { queries: { staleTime: Infinity } } })
  cliente.setQueryData(['yo'], { id: 1, nombre: 'TI', correo: null, roles: [], permisos })
  if (detalle) cliente.setQueryData(['software', 'detalle', 1], detalle)
  render(<QueryClientProvider client={cliente}>{contenido}</QueryClientProvider>)
}

const enPanel = (contenido: React.ReactNode) => (
  <Sheet open>
    <SheetContent>{contenido}</SheetContent>
  </Sheet>
)

it('una suscripción pide cuándo vence; con la fecha se guarda para su programa', async () => {
  const alTerminar = vi.fn()
  mostrar(
    enPanel(
      <FormularioLicencia
        programa={programa(1, 'Sophos', 342).ficha}
        licencia={null}
        alTerminar={alTerminar}
      />,
    ),
  )
  expect(screen.getByLabelText('Puestos')).toHaveProperty('value', '342')
  fireEvent.click(screen.getByRole('button', { name: 'Guardar licencia' }))
  expect(await screen.findByText(/necesita la fecha en que vence/)).toBeTruthy()
  expect(pedidos).toHaveLength(0)

  fireEvent.change(screen.getByLabelText('Vence'), { target: { value: '2027-12-22' } })
  fireEvent.click(screen.getByRole('button', { name: 'Guardar licencia' }))
  await waitFor(() => expect(alTerminar).toHaveBeenCalled())
  expect(pedidos[0]).toMatchObject({
    metodo: 'POST',
    ruta: '/api/software/licencias',
    cuerpo: {
      softwareId: 1,
      tipoLicencia: 'suscripcion',
      cantidadPuestos: 342,
      fechaVencimiento: '2027-12-22',
      clave: null,
      costo: null,
      moneda: null,
    },
  })
})

it('el equipo de una licencia vencida sale sin licencia y se le da la que tiene puestos', async () => {
  const licencia = (id: number, mas: Partial<Licencia>) =>
    ({
      id,
      tipoLicencia: 'volumen',
      cantidadPuestos: 2,
      enUso: 1,
      estado: true,
      vigencia: 'vigente',
      diasParaVencer: 90,
      costo: null,
      ...mas,
    }) as Licencia
  mostrar(
    <FichaDePrograma programa={programa(1, 'Sophos', 2)} programas={[]} alCambiar={() => {}} />,
    {
      licencias: [licencia(8, { vigencia: 'vencida', diasParaVencer: -3 }), licencia(9, {})],
      equipos: [
        {
          id: 21,
          etiqueta: 'OSF1',
          nombrePc: null,
          persona: 'Ana',
          licenciaId: 8,
          enPapelera: false,
        },
        {
          id: 22,
          etiqueta: 'OSF2',
          nombrePc: null,
          persona: null,
          licenciaId: 9,
          enPapelera: false,
        },
      ],
    },
    ['inventario.licencias.editar'],
  )
  expect(screen.getByRole('button', { name: 'Sin licencia 1' })).toBeTruthy()
  fireEvent.click(screen.getByRole('button', { name: 'Dar licencia' }))
  await waitFor(() => expect(pedidos.some((p) => p.metodo === 'POST')).toBe(true))
  expect(pedidos.find((p) => p.metodo === 'POST')).toMatchObject({
    ruta: '/api/software/licencias/9/equipos',
    cuerpo: { equipos: [21] },
  })
})

it('unir pide confirmación y manda el repetido al correcto', async () => {
  const alUnir = vi.fn()
  mostrar(
    enPanel(
      <UnirRepetidos
        pares={[{ repetido: programa(5, 'Sofos', 1), correcto: programa(1, 'Sophos', 342) }]}
        alTerminar={() => {}}
        alUnir={alUnir}
      />,
    ),
  )
  fireEvent.click(screen.getByRole('button', { name: 'Unir' }))
  const dialogo = await screen.findByRole('alertdialog')
  expect(pedidos).toHaveLength(0)
  fireEvent.click(Array.from(dialogo.querySelectorAll('button')).at(-1)!)
  await waitFor(() => expect(alUnir).toHaveBeenCalledWith(1))
  expect(pedidos[0]).toMatchObject({
    ruta: '/api/software/programas/aplicaciones/5/unir',
    cuerpo: { correctoId: 1 },
  })
})
