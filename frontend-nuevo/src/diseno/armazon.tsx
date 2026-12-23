import { Fragment, useEffect, useState, type CSSProperties } from 'react'
import { Outlet, useLocation } from '@tanstack/react-router'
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
import { Barra, BarraMovil, type HojaAbierta } from './barra'
import { Hoja } from './hoja'
import { pantallaDe } from './menu'
import { Ola } from './ola'
import { MiPerfil } from './perfil'
import { Todo } from './todo'

/**
 * El armazón de todas las pantallas con sesión: el fondo de ondas, la barra de vidrio arriba (en el celular, las áreas
 * abajo) y la pantalla. El camino recorrido solo aparece cuando hay a dónde volver.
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

  const enInicio = activa === '/'
  const conMigas = !enInicio && camino.length > 1

  return (
    <div style={conMigas ? ({ '--alto-armazon': '8.5rem' } as CSSProperties) : undefined}>
      <Ola corta={!enInicio} />
      <Barra activa={activa} hoja={hoja} alAbrir={setHoja} />
      {conMigas && (
        <div className="flex h-10 items-center px-5 text-white md:px-8 print:hidden">
          <Migas camino={camino} />
        </div>
      )}
      <main
        className={cn(
          'min-w-0 px-3 pb-[calc(5.75rem+env(safe-area-inset-bottom))] md:px-6 md:pb-5 print:p-0',
          !conMigas && 'pt-3.5',
        )}
      >
        {enInicio ? (
          <Outlet />
        ) : (
          <div className="lamina">
            <Outlet />
          </div>
        )}
      </main>
      <BarraMovil activa={activa} alAbrir={setHoja} />
      <AvisoEnVivo />
      <Hoja abierta={hoja === 'todo'} alCerrar={cerrar} titulo={`Buscar en ${nombreApp()}`}>
        <Todo alCerrar={cerrar} />
      </Hoja>
      <Hoja
        abierta={hoja === 'perfil'}
        alCerrar={cerrar}
        titulo="Mi perfil"
        className="md:right-6 md:left-auto md:translate-x-0"
      >
        <MiPerfil alCerrar={cerrar} />
      </Hoja>
      <PanelVistaRapida />
    </div>
  )
}

/** Las migas con el camino real. En el celular, solo "‹ Volver a …". */
function Migas({ camino }: { camino: Entrada[] }) {
  const irA = useIrAEntrada()
  const anterior = camino[camino.length - 2]

  return (
    <>
      <div className="min-w-0 md:hidden">
        <button
          type="button"
          onClick={() => irA(anterior)}
          className="flex min-h-11 items-center gap-1 truncate text-sm font-medium"
        >
          <ChevronLeft className="size-4 shrink-0" aria-hidden />
          <span className="truncate">{anterior.titulo}</span>
        </button>
      </div>
      <Breadcrumb className="hidden min-w-0 md:block">
        <BreadcrumbList className="flex-nowrap text-white/80">
          {camino.map((entrada, posicion) => (
            <Fragment key={entrada.indice}>
              {posicion > 0 && <BreadcrumbSeparator />}
              <BreadcrumbItem className="min-w-0">
                {posicion === camino.length - 1 ? (
                  <BreadcrumbPage className="truncate font-medium text-white">
                    {entrada.titulo}
                  </BreadcrumbPage>
                ) : (
                  <button
                    type="button"
                    onClick={() => irA(entrada)}
                    className="truncate transition-colors hover:text-white"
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
