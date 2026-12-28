import { lazy, Suspense, useState } from 'react'
import { useNavigate } from '@tanstack/react-router'
import { ClipboardPlus, PackagePlus, ScanLine, TicketPlus, type LucideIcon } from 'lucide-react'
import { useAbrirBuscador, useAbrirEscaner } from '@/compartido/abrir-escaner'
import { cn } from '@/lib/utils'
import { NuevaSolicitud } from '@/modulos/soporte/solicitudes/nueva-solicitud'
import { NuevoTicket } from '@/modulos/soporte/tickets/nuevo-ticket'
import { useSesion } from '@/nucleo/sesion'
import type { ResumenInicio } from './inicio-modelo'

const PanelDeRegistro = lazy(() =>
  import('@/modulos/inventario/equipos/registro/registrar-equipos').then((m) => ({
    default: m.PanelDeRegistro,
  })),
)

interface Acceso {
  titulo: string
  detalle: string
  icono: LucideIcon
  color: string
  hacer: () => void
}

/** Lo que más se hace, a un toque: cada uno se abre aquí mismo, en su panel */
export function Accesos({ r }: { r: ResumenInicio }) {
  const { puede } = useSesion()
  const navigate = useNavigate()
  const abrirBuscador = useAbrirBuscador()
  const abrirEscaner = useAbrirEscaner()
  const [abierto, setAbierto] = useState<'ticket' | 'solicitud' | 'registro' | null>(null)
  const [registroUsado, setRegistroUsado] = useState(false)
  const cerrar = () => setAbierto(null)
  const esTi = !!r.soporte

  const accesos: Acceso[] = [
    ...(r.acciones.crearTicket
      ? [
          {
            titulo: esTi ? 'Nuevo ticket' : 'Pedir ayuda',
            detalle: esTi ? 'Registrar un problema' : 'Algo no funciona o tienes una duda',
            icono: TicketPlus,
            color: 'bg-primary/10 text-primary',
            hacer: () => setAbierto('ticket'),
          },
        ]
      : []),
    ...(r.acciones.crearSolicitud
      ? [
          {
            titulo: 'Nueva solicitud',
            detalle: 'Pedir equipos o accesos',
            icono: ClipboardPlus,
            color: 'bg-violet-500/12 text-violet-700 dark:text-violet-300',
            hacer: () => setAbierto('solicitud'),
          },
        ]
      : []),
    ...(puede('inventario.equipos.crear')
      ? [
          {
            titulo: 'Registrar equipos',
            detalle: 'Uno o varios, con su compra',
            icono: PackagePlus,
            color: 'bg-chart-4/12 text-chart-4',
            hacer: () => {
              setRegistroUsado(true)
              setAbierto('registro')
            },
          },
        ]
      : []),
    ...(puede('inventario.equipos.ver-detalle') && abrirBuscador && abrirEscaner
      ? [
          {
            titulo: 'Buscar equipo',
            detalle: 'Por etiqueta, serie o persona',
            icono: ScanLine,
            color: 'bg-chart-3/12 text-chart-3',
            // En el celular se escanea; en la computadora se escribe
            hacer: () =>
              window.matchMedia('(max-width: 767px)').matches ? abrirEscaner() : abrirBuscador(),
          },
        ]
      : []),
  ]

  return (
    <>
      {accesos.length > 0 && (
        <ul
          aria-label="Accesos rápidos"
          className="grid auto-cols-fr gap-3 max-lg:grid-cols-2 lg:grid-flow-col lg:gap-4"
        >
          {accesos.map(({ titulo, detalle, icono: Icono, color, hacer }) => (
            <li key={titulo} className="min-w-0">
              <button
                type="button"
                onClick={hacer}
                className="hoja flex h-full w-full items-center gap-3 p-3 text-left transition-colors outline-none hover:border-primary focus-visible:ring-2 focus-visible:ring-ring max-md:flex-col max-md:items-start md:p-4"
              >
                <span className={cn('grid size-11 shrink-0 place-items-center rounded-xl', color)}>
                  <Icono className="size-6" aria-hidden />
                </span>
                <span className="min-w-0">
                  <span className="block font-semibold">{titulo}</span>
                  <span className="block text-sm text-pretty text-muted-foreground max-md:hidden">
                    {detalle}
                  </span>
                </span>
              </button>
            </li>
          ))}
        </ul>
      )}
      <NuevoTicket
        abierto={abierto === 'ticket'}
        alCerrar={cerrar}
        alVer={(id) => navigate({ to: '/soporte/tickets', search: { t: id } })}
      />
      <NuevaSolicitud
        abierta={abierto === 'solicitud'}
        alCerrar={cerrar}
        alVer={(id) => navigate({ to: '/soporte/solicitudes', search: { vista: 'mias', s: id } })}
      />
      {registroUsado && (
        <Suspense fallback={null}>
          <PanelDeRegistro abierto={abierto === 'registro'} alCerrar={cerrar} />
        </Suspense>
      )}
    </>
  )
}
