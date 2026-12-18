import { Fragment } from 'react'
import { Link, Outlet, useLocation } from '@tanstack/react-router'
import { ChevronLeft, LogOut, Settings } from 'lucide-react'
import {
  Breadcrumb,
  BreadcrumbItem,
  BreadcrumbList,
  BreadcrumbPage,
  BreadcrumbSeparator,
} from '@/components/ui/breadcrumb'
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuLabel,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from '@/components/ui/dropdown-menu'
import { SidebarInset, SidebarProvider, SidebarTrigger } from '@/components/ui/sidebar'
import { PanelVistaRapida } from '@/compartido/vista-rapida'
import { api } from '@/nucleo/api'
import { useCamino, useIrAEntrada, type Entrada } from '@/nucleo/camino'
import { useSesion } from '@/nucleo/sesion'
import { BarraMovil } from './barra-movil'
import { Buscador } from './buscador'
import { pantallaDe } from './menu'
import { MenuLateral } from './menu-lateral'
import { iniciales } from './navegacion'

/** El armazón de todas las pantallas con sesión: menú lateral, barra superior, contenido y barra del celular. */
export function Armazon() {
  const location = useLocation()
  const camino = useCamino()
  // El módulo marcado en el menú es de donde empezó el camino (en la ficha de un equipo abierta desde
  // Asignaciones, queda marcado Asignaciones)
  const activa = pantallaDe(
    camino[0] ? new URL(camino[0].href, window.location.origin).pathname : location.pathname,
  )?.ruta

  return (
    <SidebarProvider>
      <MenuLateral activa={activa} />
      <SidebarInset className="min-w-0">
        <header className="sticky top-0 z-30 flex h-14 shrink-0 items-center gap-2 border-b bg-background/95 px-3 backdrop-blur md:px-4">
          <SidebarTrigger
            className="hidden md:inline-flex"
            aria-label="Mostrar u ocultar el menú"
          />
          <Migas camino={camino} />
          <div className="ml-auto flex items-center gap-2">
            <Buscador />
            <MenuUsuario />
          </div>
        </header>
        <main className="min-w-0 flex-1 px-4 py-5 pb-24 md:px-6 md:pb-8">
          <Outlet />
        </main>
      </SidebarInset>
      <BarraMovil activa={activa} />
      <PanelVistaRapida />
    </SidebarProvider>
  )
}

/** Las migas con el camino real. En el celular, solo "‹ Volver a …" (o el título si no hay a dónde volver). */
function Migas({ camino }: { camino: Entrada[] }) {
  const irA = useIrAEntrada()
  const actual = camino[camino.length - 1]
  const anterior = camino.length > 1 ? camino[camino.length - 2] : null

  return (
    <>
      <div className="min-w-0 md:hidden">
        {anterior ? (
          <button
            type="button"
            onClick={() => irA(anterior)}
            className="flex min-h-11 items-center gap-1 truncate text-sm font-medium"
          >
            <ChevronLeft className="size-4 shrink-0" aria-hidden />
            <span className="truncate">{anterior.titulo}</span>
          </button>
        ) : (
          <span className="truncate text-base font-semibold">{actual?.titulo}</span>
        )}
      </div>
      <Breadcrumb className="hidden min-w-0 md:block">
        <BreadcrumbList className="flex-nowrap">
          {camino.map((entrada, posicion) => (
            <Fragment key={entrada.indice}>
              {posicion > 0 && <BreadcrumbSeparator />}
              <BreadcrumbItem className="min-w-0">
                {posicion === camino.length - 1 ? (
                  <BreadcrumbPage className="truncate">{entrada.titulo}</BreadcrumbPage>
                ) : (
                  <button
                    type="button"
                    onClick={() => irA(entrada)}
                    className="truncate transition-colors hover:text-foreground"
                  >
                    {entrada.titulo}
                  </button>
                )}
              </BreadcrumbItem>
            </Fragment>
          ))}
        </BreadcrumbList>
      </Breadcrumb>
    </>
  )
}

function MenuUsuario() {
  const { usuario } = useSesion()

  /** Cierra la sesión de Nexus y la de Microsoft (si no, al volver entraría solo con la misma cuenta). */
  const salir = async () => {
    await api.post('/api/salir').catch(() => undefined)
    const volver = encodeURIComponent(window.location.origin)
    window.location.href = `https://login.microsoftonline.com/common/oauth2/v2.0/logout?post_logout_redirect_uri=${volver}`
  }

  return (
    <DropdownMenu>
      <DropdownMenuTrigger
        className="grid size-9 place-items-center rounded-full bg-accent text-xs font-semibold text-accent-foreground focus-visible:outline-2 focus-visible:outline-ring"
        aria-label="Tu cuenta"
      >
        {iniciales(usuario.nombre)}
      </DropdownMenuTrigger>
      <DropdownMenuContent align="end" className="w-60">
        <DropdownMenuLabel className="font-normal">
          <div className="truncate text-sm font-medium">{usuario.nombre}</div>
          {usuario.correo && (
            <div className="truncate text-xs text-muted-foreground">{usuario.correo}</div>
          )}
        </DropdownMenuLabel>
        <DropdownMenuSeparator />
        <DropdownMenuItem asChild>
          <Link to="/configuracion">
            <Settings aria-hidden />
            Configuración
          </Link>
        </DropdownMenuItem>
        <DropdownMenuItem onSelect={salir}>
          <LogOut aria-hidden />
          Cerrar sesión
        </DropdownMenuItem>
      </DropdownMenuContent>
    </DropdownMenu>
  )
}
