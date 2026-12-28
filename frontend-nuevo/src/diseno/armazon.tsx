import { Fragment, useCallback, useEffect, useState, type CSSProperties, useRef } from 'react'
import { Outlet, useLocation } from '@tanstack/react-router'
import { useElegidaALaVista } from './elegida-a-la-vista'
import { ChevronLeft } from 'lucide-react'
import {
  Breadcrumb,
  BreadcrumbItem,
  BreadcrumbList,
  BreadcrumbPage,
  BreadcrumbSeparator,
} from '@/components/ui/breadcrumb'
import { AbrirBuscador, AbrirEscaner } from '@/compartido/abrir-escaner'
import { PanelLateral } from '@/compartido/panel'
import { PanelVistaRapida } from '@/compartido/vista-rapida'
import { useCamino, useIrAEntrada, type Entrada } from '@/nucleo/camino'
import { Escaner } from '@/modulos/inventario/equipos/escaner'
import { Novedades } from '@/modulos/novedades/novedades'
import { PanelDeFirma } from '@/modulos/operaciones/firmas-correo/mi-firma'
import { nombreApp } from '@/nucleo/marca'
import { VentanaGuia } from '@/paginas/guia/video-guia'
import { AvisoEnVivo } from './aviso-en-vivo'
import { Barra, BarraMovil, type HojaAbierta } from './barra'
import { Configuracion } from './configuracion'
import { LugarDelEncabezado } from './encabezado'
import { Hoja } from './hoja'
import { pantallaDe } from './menu'
import { MiPerfil } from './perfil'
import { Todo } from './todo'

/**
 * El armazón de todas las pantallas con sesión: la barra arriba (en el celular, las áreas abajo), la franja azul con el
 * encabezado de la pantalla y la pantalla. El camino recorrido solo aparece cuando hay a dónde volver.
 */
export function Armazon() {
  const location = useLocation()
  const contenido = useRef<HTMLElement>(null)
  useElegidaALaVista(contenido)
  const camino = useCamino()
  const [hoja, setHoja] = useState<HojaAbierta>(null)
  const [lugar, setLugar] = useState<HTMLElement | null>(null)
  const cerrar = () => setHoja(null)
  const abrirEscaner = useCallback(() => setHoja('escaner'), [])
  const abrirBuscador = useCallback(() => setHoja('todo'), [])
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

  const conMigas = activa !== '/' && camino.length > 1

  return (
    <AbrirEscaner value={abrirEscaner}>
      <AbrirBuscador value={abrirBuscador}>
        <div
          className="relative"
          style={conMigas ? ({ '--alto-armazon': '10.5rem' } as CSSProperties) : undefined}
        >
          <Barra activa={activa} alAbrir={setHoja} />
          <LugarDelEncabezado value={lugar}>
            {/* La franja pasa por debajo de la barra; las hojas de la pantalla se montan sobre su borde */}
            <div
              data-franja
              className="px-3.5 pt-2 pb-3.5 max-md:has-[>div:empty]:pb-0 md:-mt-14 md:[background:var(--franja)] md:px-6 md:pt-17.5 md:pb-11.5 md:text-white print:mt-0 print:bg-none print:p-0 print:text-black"
            >
              {conMigas && (
                <div className="flex h-7 items-center print:hidden">
                  <Migas camino={camino} />
                </div>
              )}
              <div ref={setLugar} />
            </div>
            <main
              ref={contenido}
              className="relative min-w-0 px-3 pb-[calc(6rem+env(safe-area-inset-bottom))] md:-mt-8 md:px-6 md:pb-4 print:mt-0 print:p-0"
            >
              {activa === '/' ? (
                <Outlet />
              ) : (
                <div className="lamina">
                  <Outlet />
                </div>
              )}
            </main>
          </LugarDelEncabezado>
          <BarraMovil activa={activa} alAbrir={setHoja} />
          <AvisoEnVivo />
          <Hoja abierta={hoja === 'todo'} alCerrar={cerrar} titulo={`Buscar en ${nombreApp()}`}>
            <Todo alCerrar={cerrar} />
          </Hoja>
          <PanelLateral ajustado abierto={hoja === 'perfil'} alCerrar={cerrar}>
            <MiPerfil alCerrar={cerrar} />
          </PanelLateral>
          <PanelLateral ajustado abierto={hoja === 'configuracion'} alCerrar={cerrar}>
            <Configuracion alAbrirFirma={() => setHoja('firma')} />
          </PanelLateral>
          <PanelLateral abierto={hoja === 'novedades'} alCerrar={cerrar}>
            <Novedades alCerrar={cerrar} />
          </PanelLateral>
          <PanelDeFirma abierto={hoja === 'firma'} alCerrar={cerrar} />
          <VentanaGuia abierta={hoja === 'guia'} alCerrar={cerrar} />
          <PanelVistaRapida />
          <Escaner abierto={hoja === 'escaner'} alCerrar={cerrar} />
        </div>
      </AbrirBuscador>
    </AbrirEscaner>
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
          className="flex min-h-9 items-center gap-1 truncate text-sm font-medium"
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
