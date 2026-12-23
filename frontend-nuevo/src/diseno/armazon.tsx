import { Fragment, useEffect, useState } from 'react'
import { Link, Outlet, useLocation } from '@tanstack/react-router'
import { ChevronLeft } from 'lucide-react'
import {
  Breadcrumb,
  BreadcrumbItem,
  BreadcrumbList,
  BreadcrumbPage,
  BreadcrumbSeparator,
} from '@/components/ui/breadcrumb'
import { PanelVistaRapida } from '@/compartido/vista-rapida'
import { cn } from '@/lib/utils'
import { useCamino, useIrAEntrada, type Entrada } from '@/nucleo/camino'
import { nombreApp } from '@/nucleo/marca'
import { AvisoEnVivo } from './aviso-en-vivo'
import { Hoja } from './hoja'
import { pantallaDe } from './menu'
import { Muelle, type HojaAbierta } from './muelle'
import { MiPerfil } from './perfil'
import { Todo } from './todo'

/**
 * El armazón de todas las pantallas con sesión: arriba el logo y el camino, en medio la pantalla a todo el ancho y
 * abajo la barra (el anillo del día, los módulos fijados, Todo y Mi perfil), igual en la computadora y en el celular.
 */
export function Armazon() {
  const location = useLocation()
  const camino = useCamino()
  const [hoja, setHoja] = useState<HojaAbierta>(null)
  const cerrar = () => setHoja(null)
  // El módulo marcado en la barra es de donde empezó el camino (en la ficha de un equipo abierta desde
  // Tickets, queda marcado Tickets)
  const activa = pantallaDe(
    camino[0] ? new URL(camino[0].href, window.location.origin).pathname : location.pathname,
  )?.ruta

  useEffect(() => {
    const alPulsar = (evento: KeyboardEvent) => {
      if ((evento.ctrlKey || evento.metaKey) && evento.key.toLowerCase() === 'k') {
        evento.preventDefault()
        setHoja((actual) => (actual === 'todo' ? null : 'todo'))
      }
    }
    window.addEventListener('keydown', alPulsar)
    return () => window.removeEventListener('keydown', alPulsar)
  }, [])

  return (
    <>
      <header className="flex h-14 items-center gap-4 px-4 md:px-6 print:hidden">
        <Link
          to="/"
          onClick={cerrar}
          className={cn(
            'shrink-0 rounded-md outline-none focus-visible:ring-2 focus-visible:ring-ring',
            camino.length > 1 && 'max-md:hidden',
          )}
        >
          <img
            src="/images/marca/logo-horizontal.png"
            alt={nombreApp()}
            className="h-8 w-auto md:h-9"
          />
        </Link>
        {activa !== '/' && <Migas camino={camino} />}
      </header>
      <main className="min-w-0 px-4 pt-1 pb-[calc(6.5rem+env(safe-area-inset-bottom))] md:px-6 lg:pb-[5.25rem] print:p-0">
        <Outlet />
      </main>
      <Muelle activa={activa} hoja={hoja} alAbrir={setHoja} />
      <AvisoEnVivo />
      <Hoja abierta={hoja === 'todo'} alCerrar={cerrar} titulo={`Buscar en ${nombreApp()}`}>
        <Todo alCerrar={cerrar} />
      </Hoja>
      <Hoja abierta={hoja === 'perfil'} alCerrar={cerrar} titulo="Mi perfil">
        <MiPerfil alCerrar={cerrar} />
      </Hoja>
      <PanelVistaRapida />
    </>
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
