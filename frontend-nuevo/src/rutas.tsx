import { QueryClient } from '@tanstack/react-query'
import {
  Outlet,
  createRootRouteWithContext,
  createRoute,
  createRouter,
  redirect,
} from '@tanstack/react-router'
import { Toaster } from '@/components/ui/sonner'
import { ErrorApi } from '@/nucleo/api'
import { consultaUsuario, guardarVolverA, tomarVolverA } from '@/nucleo/sesion'
import { Ingresar } from '@/paginas/ingresar'
import { Inicio } from '@/paginas/inicio'

export const queryClient = new QueryClient({
  defaultOptions: { queries: { staleTime: 30_000, retry: 1 } },
})

const raiz = createRootRouteWithContext<{ queryClient: QueryClient }>()({
  component: () => (
    <>
      <Outlet />
      <Toaster position="top-center" richColors />
    </>
  ),
})

const ingresar = createRoute({
  getParentRoute: () => raiz,
  path: '/ingresar',
  validateSearch: (search: Record<string, unknown>): { motivo?: string } => ({
    motivo: typeof search.motivo === 'string' ? search.motivo : undefined,
  }),
  component: Ingresar,
})

/** Todo lo que pide sesión cuelga de aquí: sin sesión, la portada de ingreso (y se recuerda la página pedida). */
const conSesion = createRoute({
  getParentRoute: () => raiz,
  id: 'con-sesion',
  beforeLoad: async ({ context, location }) => {
    const errorLogin = new URLSearchParams(location.searchStr).get('errorLogin')
    if (errorLogin) {
      throw redirect({ to: '/ingresar', search: { motivo: errorLogin } })
    }
    try {
      await context.queryClient.ensureQueryData(consultaUsuario)
    } catch (error) {
      if (ErrorApi.desde(error).estado === 401) {
        guardarVolverA(location.href)
        throw redirect({ to: '/ingresar', search: {} })
      }
      throw error
    }
    const volverA = tomarVolverA()
    if (volverA && volverA !== location.href) {
      throw redirect({ href: volverA })
    }
  },
  component: Outlet,
})

const inicio = createRoute({ getParentRoute: () => conSesion, path: '/', component: Inicio })

export const router = createRouter({
  routeTree: raiz.addChildren([ingresar, conSesion.addChildren([inicio])]),
  context: { queryClient },
  defaultPreload: 'intent',
  // Al volver atrás, cada pantalla regresa a la misma posición (docs/guia-nueva-version.md § 1.2)
  scrollRestoration: true,
})

declare module '@tanstack/react-router' {
  interface Register {
    router: typeof router
  }
}
