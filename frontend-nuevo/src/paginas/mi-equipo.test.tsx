import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import {
  createMemoryHistory,
  createRootRoute,
  createRouter,
  RouterProvider,
} from '@tanstack/react-router'
import { render, screen, within } from '@testing-library/react'
import { afterEach, expect, it, vi } from 'vitest'
import { Sheet, SheetContent } from '@/components/ui/sheet'
import { VistaMiEquipo } from './mi-equipo'

const CELULAR = {
  id: 5,
  etiqueta: 'PLXTLF0170',
  tipo: 'Smartphone',
  fabricante: 'Motorola',
  modelo: 'Moto g05',
  numeroSerie: '350000000000001',
  nombrePc: null,
  imagen: null,
  aCargo: {
    desde: '2026-03-12T10:00:00',
    categoria: 'MOVIL',
    lineaNumero: '955331501',
    lineaOperador: 'Entel',
    lineaPlan: null,
    acta: { id: 8, pendiente: true },
    tickets: [],
  } as object | null,
}

function abrir(equipo: typeof CELULAR) {
  vi.stubGlobal(
    'fetch',
    async () =>
      new Response(JSON.stringify(equipo), { headers: { 'Content-Type': 'application/json' } }),
  )
  const cliente = new QueryClient({ defaultOptions: { queries: { retry: false } } })
  cliente.setQueryData(['yo'], {
    id: 7,
    nombre: 'Ana',
    correo: null,
    roles: [],
    permisos: ['soporte.tickets.crear'],
  })
  const router = createRouter({
    routeTree: createRootRoute({
      component: () => (
        <Sheet open>
          <SheetContent>
            <VistaMiEquipo id="PLXTLF0170" />
          </SheetContent>
        </Sheet>
      ),
    }),
    history: createMemoryHistory({ initialEntries: ['/'] }),
  })
  render(
    <QueryClientProvider client={cliente}>
      <RouterProvider router={router as never} />
    </QueryClientProvider>,
  )
}

afterEach(() => vi.unstubAllGlobals())

it('se llama por su modelo y deja el código y el IMEI para cuando TI los pida', async () => {
  abrir(CELULAR)
  expect(await screen.findByRole('heading', { name: 'Motorola Moto g05' })).toBeInTheDocument()
  expect(screen.getByText('Smartphone, a tu cargo desde el 12/03/2026')).toBeInTheDocument()
  expect(screen.getByText('955331501')).toBeInTheDocument()
  const paraTi = within(screen.getByRole('region', { name: 'Si TI te lo pide' }))
  expect(paraTi.getByText('PLXTLF0170')).toBeInTheDocument()
  expect(paraTi.getByText('350000000000001')).toBeInTheDocument()
  expect(screen.getAllByText('PLXTLF0170')).toHaveLength(1)
  // Lo que puede hacer: firmar lo pendiente y pedir ayuda
  expect(screen.getByRole('link', { name: 'Firmar acta' })).toBeInTheDocument()
  expect(screen.getByRole('button', { name: 'Reportar un problema' })).toBeInTheDocument()
  expect(screen.queryByRole('region', { name: 'Mantenimiento' })).toBeNull()
})

it('si ya lo devolvió, no muestra sus datos', async () => {
  abrir({ ...CELULAR, aCargo: null })
  expect(await screen.findByText('Este equipo ya no está a tu cargo.')).toBeInTheDocument()
  expect(screen.queryByText('350000000000001')).toBeNull()
})
