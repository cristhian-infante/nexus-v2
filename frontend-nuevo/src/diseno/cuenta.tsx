import { lazy, Suspense, useEffect, useRef, useState } from 'react'
import { CirclePlay, LogOut, Settings, Sparkles } from 'lucide-react'
import { Popover, PopoverContent, PopoverTrigger } from '@/components/ui/popover'
import { Sheet, SheetContent, SheetTitle } from '@/components/ui/sheet'
import { Skeleton } from '@/components/ui/skeleton'
import { PanelLateral } from '@/compartido/panel'
import { cn } from '@/lib/utils'
import { useNovedades } from '@/modulos/novedades/modelo'
import { ContenidoDeFirma } from '@/modulos/operaciones/firmas-correo/mi-firma'
import { nombreApp } from '@/nucleo/marca'
import { useSesion } from '@/nucleo/sesion'
import { Cara } from './cara'
import { Configuracion } from './configuracion'
import { ContenidoDeFila, FILA_DE_CUENTA, VistaDeCuenta } from './fila-de-cuenta'
import { MiPerfil, MisActas, MisEquipos, salir } from './perfil'

const DetalleDeActa = lazy(() =>
  import('@/modulos/inventario/actas/detalle-acta').then((m) => ({ default: m.DetalleDeActa })),
)

type Vista = 'menu' | 'perfil' | 'equipos' | 'actas' | 'configuracion' | 'firma'

/** Cómo se llama cada vista, qué ancho necesita y a cuál vuelve su flecha */
const VISTAS: Record<Vista, { titulo: string; ancho: string; anterior: Vista }> = {
  menu: { titulo: 'Tu cuenta', ancho: 'w-70', anterior: 'menu' },
  perfil: { titulo: 'Mi perfil', ancho: 'w-88', anterior: 'menu' },
  equipos: { titulo: 'Mis equipos', ancho: 'w-96', anterior: 'perfil' },
  actas: { titulo: 'Mis actas', ancho: 'w-100', anterior: 'perfil' },
  configuracion: { titulo: 'Configuración', ancho: 'w-96', anterior: 'menu' },
  firma: { titulo: 'Mi firma de correo', ancho: 'w-150', anterior: 'configuracion' },
}

/**
 * La ventana de la foto: una sola, que cambia por dentro y siempre deja volver. En la computadora sale de la foto; en
 * el celular sube desde abajo.
 */
export function VentanaDeCuenta({
  movil,
  alAbrir,
  children,
}: {
  movil: boolean
  alAbrir: (hoja: 'guia' | 'novedades') => void
  /** La foto: el botón que la abre */
  children: React.ReactElement
}) {
  const [abierta, setAbierta] = useState(false)
  const [vista, setVista] = useState<Vista>('menu')
  const [acta, setActa] = useState<number | null>(null)
  const { titulo, ancho, anterior } = VISTAS[vista]
  const volver = () => setVista(anterior)
  const cambiar = (abre: boolean) => {
    if (abre) setVista('menu')
    setAbierta(abre)
  }
  const abrirActa = (id: number) => {
    setAbierta(false)
    setActa(id)
  }
  // Al cerrar el acta se vuelve a la lista de donde salió
  const cerrarActa = () => {
    setActa(null)
    setVista('actas')
    setAbierta(true)
  }

  const contenido = (
    <Contenedor key={vista}>
      {vista === 'menu' && (
        <Menu
          alVer={setVista}
          alAbrir={(hoja) => {
            setAbierta(false)
            alAbrir(hoja)
          }}
        />
      )}
      {vista === 'perfil' && <MiPerfil alVolver={volver} alVer={setVista} />}
      {vista === 'equipos' && (
        <VistaDeCuenta titulo={titulo} alVolver={volver}>
          <MisEquipos alCerrar={() => setAbierta(false)} />
        </VistaDeCuenta>
      )}
      {vista === 'actas' && (
        <VistaDeCuenta titulo={titulo} alVolver={volver}>
          <MisActas alAbrir={abrirActa} alCerrar={() => setAbierta(false)} />
        </VistaDeCuenta>
      )}
      {vista === 'configuracion' && (
        <VistaDeCuenta titulo={titulo} alVolver={volver}>
          <Configuracion alAbrirFirma={() => setVista('firma')} />
        </VistaDeCuenta>
      )}
      {vista === 'firma' && (
        <VistaDeCuenta titulo={titulo} alVolver={volver}>
          <ContenidoDeFirma />
        </VistaDeCuenta>
      )}
    </Contenedor>
  )

  return (
    <>
      <Popover open={abierta} onOpenChange={cambiar}>
        <PopoverTrigger asChild>{children}</PopoverTrigger>
        {!movil && (
          <PopoverContent
            aria-label={titulo}
            align="end"
            sideOffset={10}
            collisionPadding={10}
            onOpenAutoFocus={(e) => e.preventDefault()}
            className={cn(
              'max-h-(--radix-popover-content-available-height) transition-none max-w-[calc(100vw-1.25rem)] gap-0 overflow-hidden rounded-[1.375rem]! p-0',
              ancho,
            )}
          >
            {contenido}
          </PopoverContent>
        )}
      </Popover>
      {movil && (
        <Sheet open={abierta} onOpenChange={cambiar}>
          <SheetContent
            side="bottom"
            showCloseButton={false}
            aria-describedby={undefined}
            onOpenAutoFocus={(e) => e.preventDefault()}
            className="max-h-[92dvh] gap-0 overflow-hidden pb-[env(safe-area-inset-bottom)]"
          >
            <SheetTitle className="sr-only">{titulo}</SheetTitle>
            {contenido}
          </SheetContent>
        </Sheet>
      )}
      <PanelLateral abierto={acta !== null} alCerrar={cerrarActa} ancho="lg">
        {acta !== null && (
          <Suspense fallback={<Skeleton className="m-4 h-48" />}>
            <DetalleDeActa key={acta} id={acta} conCierre alAbrirOtra={setActa} />
          </Suspense>
        )}
      </PanelLateral>
    </>
  )
}

/** Al cambiar de vista el foco entra en la nueva: si no, se queda en un botón que ya no está */
function Contenedor({ children }: { children: React.ReactNode }) {
  const caja = useRef<HTMLDivElement>(null)
  useEffect(() => caja.current?.focus({ preventScroll: true }), [])
  return (
    <div
      ref={caja}
      tabIndex={-1}
      className="flex min-h-0 flex-1 flex-col outline-none motion-safe:animate-in motion-safe:duration-150 motion-safe:fade-in-0"
    >
      {children}
    </div>
  )
}

function Menu({
  alVer,
  alAbrir,
}: {
  alVer: (vista: Vista) => void
  alAbrir: (hoja: 'guia' | 'novedades') => void
}) {
  const { usuario } = useSesion()
  const { version, hayNuevas } = useNovedades()
  // Con el dedo hace falta más alto que con el cursor
  const fila = cn(FILA_DE_CUENTA, 'min-h-10 rounded-xl px-2 py-1 max-md:min-h-12')
  return (
    <div className="p-2">
      <button
        type="button"
        onClick={() => alVer('perfil')}
        className={cn(FILA_DE_CUENTA, 'mb-1 bg-foreground/5 px-2 hover:bg-foreground/9')}
      >
        <Cara usuario={usuario} className="size-10" />
        <span className="min-w-0 flex-1 leading-tight">
          <span className="block truncate font-semibold">{usuario.nombre}</span>
          <span className="text-xs text-primary">Ver mi perfil</span>
        </span>
      </button>
      <button type="button" onClick={() => alVer('configuracion')} className={fila}>
        <ContenidoDeFila compacta icono={Settings} tono="gris" titulo="Configuración" />
      </button>
      <button type="button" onClick={() => alAbrir('guia')} className={fila}>
        <ContenidoDeFila compacta icono={CirclePlay} titulo={`Cómo se usa ${nombreApp()}`} />
      </button>
      <button type="button" onClick={() => alAbrir('novedades')} className={fila}>
        <ContenidoDeFila compacta icono={Sparkles} tono="violeta" titulo="Novedades">
          {hayNuevas && (
            <span aria-label="Sin ver" role="img" className="size-2 rounded-full bg-[#e0322b]" />
          )}
          <span className="text-xs text-muted-foreground tabular-nums">{version}</span>
        </ContenidoDeFila>
      </button>
      <button type="button" onClick={() => void salir()} className={fila}>
        <ContenidoDeFila compacta icono={LogOut} tono="rojo" titulo="Cerrar sesión">
          {null}
        </ContenidoDeFila>
      </button>
    </div>
  )
}
