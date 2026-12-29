import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import {
  createMemoryHistory,
  createRootRoute,
  createRoute,
  createRouter,
  Outlet,
  RouterProvider,
} from '@tanstack/react-router'
import { fireEvent, render, screen, waitFor } from '@testing-library/react'
import { toast } from 'sonner'
import { afterEach, beforeEach, expect, it, vi } from 'vitest'
import { useDeshacer } from '@/compartido/deshacer'
import { tipoDelModulo, validarBusquedaPapelera } from './modelo'
import { Papelera } from './papelera'

let pedidos: { metodo: string; ruta: string }[]
let respuesta: { cuerpo: unknown; estado: number }

const CONTENIDO = {
  tipos: [
    { clave: 'equipos', titulo: 'Equipos', total: 0 },
    { clave: 'sedes', titulo: 'Sedes', total: 1 },
    { clave: 'actas', titulo: 'Actas', total: 1 },
  ],
  eliminados: {
    datos: [
      {
        tipo: 'sedes',
        tipoTitulo: 'Sedes',
        id: 4,
        nombre: 'Tienda Lima',
        detalle: 'Lima',
        eliminadoEn: '2026-12-28T10:00:00',
        eliminadoPor: 'Ana Ruiz',
        restaurable: true,
      },
      {
        tipo: 'actas',
        tipoTitulo: 'Actas',
        id: 5,
        nombre: 'ACTA-5',
        detalle: null,
        eliminadoEn: '2026-12-27T10:00:00',
        eliminadoPor: null,
        restaurable: false,
        borrable: true,
      },
    ],
    pagina: 1,
    porPagina: 20,
    total: 2,
    ultimaPagina: 1,
  },
}

beforeEach(() => {
  pedidos = []
  respuesta = { cuerpo: {}, estado: 200 }
  vi.stubGlobal('fetch', (ruta: string, opciones?: RequestInit) => {
    const metodo = opciones?.method ?? 'GET'
    pedidos.push({ metodo, ruta })
    return Promise.resolve(
      metodo === 'GET'
        ? new Response(JSON.stringify(CONTENIDO))
        : new Response(JSON.stringify(respuesta.cuerpo), { status: respuesta.estado }),
    )
  })
})
afterEach(() => {
  vi.unstubAllGlobals()
  vi.restoreAllMocks()
})

const conPermisos = (permisos: string[]) => {
  const cliente = new QueryClient({ defaultOptions: { queries: { retry: false } } })
  cliente.setQueryData(['yo'], { id: 1, nombre: 'TI', correo: null, roles: [], permisos })
  return cliente
}

function abrir() {
  const raiz = createRootRoute({ component: Outlet })
  const conSesion = createRoute({ getParentRoute: () => raiz, id: 'con-sesion', component: Outlet })
  const papelera = createRoute({
    getParentRoute: () => conSesion,
    path: '/configuracion/papelera',
    validateSearch: validarBusquedaPapelera,
    component: Papelera,
  })
  const router = createRouter({
    routeTree: raiz.addChildren([conSesion.addChildren([papelera])]),
    history: createMemoryHistory({ initialEntries: ['/configuracion/papelera'] }),
  })
  render(
    <QueryClientProvider client={conPermisos([])}>
      <RouterProvider router={router as never} />
    </QueryClientProvider>,
  )
}

it('muestra lo eliminado con quién y cuándo, filtra por tipo y restaura', async () => {
  abrir()
  expect(await screen.findByText('Tienda Lima')).toBeInTheDocument()
  // Los tipos vacíos no ocupan lugar, y lo que no puede restaurar no tiene botón
  expect(screen.queryByRole('button', { name: /^Equipos/ })).toBeNull()
  expect(screen.getAllByRole('button', { name: /^Restaurar/ })).toHaveLength(1)

  fireEvent.click(screen.getByRole('button', { name: /^Sedes/ }))
  await waitFor(() => expect(pedidos.at(-1)!.ruta).toContain('tipo=sedes'))
  fireEvent.click(screen.getByRole('button', { name: 'Restaurar Tienda Lima' }))
  await waitFor(() =>
    expect(pedidos).toContainEqual({ metodo: 'PATCH', ruta: '/api/papelera/sedes/4/restaurar' }),
  )
})

it('un documento que se deshizo se borra para siempre solo después de confirmarlo', async () => {
  abrir()
  fireEvent.click(await screen.findByRole('button', { name: 'Borrar ACTA-5 para siempre' }))
  expect(pedidos.some((p) => p.metodo === 'DELETE')).toBe(false)
  fireEvent.click(await screen.findByRole('button', { name: 'Borrar para siempre' }))
  await waitFor(() =>
    expect(pedidos).toContainEqual({ metodo: 'DELETE', ruta: '/api/papelera/actas/5' }),
  )
})

it('el aviso de eliminado trae Deshacer solo a quien puede restaurarlo', async () => {
  const error = vi.spyOn(toast, 'error').mockReturnValue(1)
  let deshacer!: ReturnType<typeof useDeshacer>
  function Prueba() {
    deshacer = useDeshacer()
    return null
  }
  render(
    <QueryClientProvider client={conPermisos(['inventario.empresas.eliminar'])}>
      <Prueba />
    </QueryClientProvider>,
  )
  expect(deshacer('equipos', 1)).toBeUndefined()
  expect(deshacer(tipoDelModulo('organizacion.personas'), 1)).toBeUndefined()

  respuesta = {
    cuerpo: { message: 'Revisa', errors: { general: ['El RUC ya lo tiene otra empresa.'] } },
    estado: 422,
  }
  const accion = deshacer(tipoDelModulo('inventario.empresas'), 3)!.action as {
    onClick: (e: unknown) => void
  }
  accion.onClick({})
  await waitFor(() => expect(error).toHaveBeenCalledWith('El RUC ya lo tiene otra empresa.'))
  expect(pedidos).toEqual([{ metodo: 'PATCH', ruta: '/api/papelera/empresas/3/restaurar' }])
})
