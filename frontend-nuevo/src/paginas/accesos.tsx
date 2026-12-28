import { useState } from 'react'
import { useNavigate } from '@tanstack/react-router'
import { ClipboardPlus, FilePenLine, Search, Ticket, type LucideIcon } from 'lucide-react'
import { useAbrirBuscador, useAbrirEscaner } from '@/compartido/abrir-escaner'
import { cn } from '@/lib/utils'
import { NuevaSolicitud } from '@/modulos/soporte/solicitudes/nueva-solicitud'
import { NuevoTicket } from '@/modulos/soporte/tickets/nuevo-ticket'
import { useSesion } from '@/nucleo/sesion'
import type { ResumenInicio } from './inicio-modelo'

interface Acceso {
  titulo: string
  detalle: string
  icono: LucideIcon
  /** Cuántos esperan */
  cuenta?: number
  hacer: () => void
}

/** Lo que más se hace, a un toque: cada uno se abre aquí mismo, en su panel */
export function Accesos({
  r,
  mosaico = false,
}: {
  r: ResumenInicio
  /** Dos por fila, al lado de las cifras de TI: ahí basta el nombre */
  mosaico?: boolean
}) {
  const { puede } = useSesion()
  const navigate = useNavigate()
  const abrirBuscador = useAbrirBuscador()
  const abrirEscaner = useAbrirEscaner()
  const [abierto, setAbierto] = useState<'ticket' | 'solicitud' | null>(null)
  const cerrar = () => setAbierto(null)
  const esTi = !!r.soporte

  const accesos: Acceso[] = [
    ...(r.acciones.crearTicket
      ? [
          {
            titulo: esTi ? 'Crear ticket' : 'Pedir ayuda',
            detalle: esTi
              ? 'Registrar un incidente o problema'
              : 'Algo no funciona o tienes una duda',
            icono: Ticket,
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
            hacer: () => setAbierto('solicitud'),
          },
        ]
      : []),
    ...(puede('inventario.equipos.ver-detalle') && abrirBuscador && abrirEscaner
      ? [
          {
            titulo: 'Consultar equipo',
            detalle: 'Por etiqueta, serie o persona',
            icono: Search,
            // En el celular se escanea; en la computadora se escribe
            hacer: () =>
              window.matchMedia('(max-width: 767px)').matches ? abrirEscaner() : abrirBuscador(),
          },
        ]
      : []),
    {
      titulo: 'Firmar acta',
      detalle: 'Revisar tus documentos pendientes',
      icono: FilePenLine,
      cuenta: r.mios.actasPorFirmar,
      hacer: () => navigate({ to: '/inventario/actas', search: { vista: 'MIAS' } }),
    },
  ]

  return (
    <>
      {accesos.length > 0 && (
        <ul
          aria-label="Accesos rápidos"
          className={cn(
            'grid h-full auto-cols-fr gap-2.5 max-md:grid-flow-col max-md:gap-2',
            mosaico
              ? 'md:max-lg:grid-flow-col lg:grid-cols-2'
              : 'md:max-lg:grid-cols-2 lg:grid-flow-col',
          )}
        >
          {accesos.map(({ titulo, detalle, icono: Icono, cuenta, hacer }) => (
            <li key={titulo} className="min-w-0">
              <button
                type="button"
                onClick={hacer}
                className={cn(
                  'hoja flex h-full w-full items-center gap-2.5 text-left outline-none hover:brightness-[0.98] focus-visible:ring-2 focus-visible:ring-ring max-md:flex-col max-md:gap-1.5 max-md:px-1 max-md:py-2.5 max-md:text-center',
                  mosaico ? 'px-3.5 py-2' : 'p-3',
                )}
              >
                <span
                  className={cn(
                    'relative grid shrink-0 place-items-center text-primary max-md:size-9 max-md:rounded-full max-md:bg-accent',
                    !mosaico && 'size-9 rounded-full bg-accent',
                  )}
                >
                  <Icono className="size-5" aria-hidden />
                  {!!cuenta && (
                    <span className="absolute -top-1.5 -right-1.5 grid h-5.5 min-w-5.5 place-items-center rounded-full bg-[#d92d2a] px-1.5 text-xs font-bold text-white tabular-nums">
                      {cuenta}
                      <span className="sr-only"> por firmar.</span>
                    </span>
                  )}
                </span>
                <span className="min-w-0">
                  <span className="block text-sm leading-tight font-medium max-md:text-xs">
                    {titulo}
                  </span>
                  {!mosaico && (
                    <span className="block text-sm text-pretty text-muted-foreground max-md:hidden">
                      {detalle}
                    </span>
                  )}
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
    </>
  )
}
