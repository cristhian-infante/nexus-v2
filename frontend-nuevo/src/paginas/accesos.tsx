import { useState } from 'react'
import { useNavigate } from '@tanstack/react-router'
import {
  ChevronRight,
  ClipboardPlus,
  FilePenLine,
  Search,
  Ticket,
  type LucideIcon,
} from 'lucide-react'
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
  /** El color del ícono y el de su tarjeta */
  color: string
  tarjeta: string
  /** Cuántos esperan */
  cuenta?: number
  hacer: () => void
}

/** Lo que más se hace, a un toque: cada uno se abre aquí mismo, en su panel */
export function Accesos({ r }: { r: ResumenInicio }) {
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
            color: 'bg-[#1877f2]/18 text-[#0b63d6] dark:text-[#6db1ff]',
            tarjeta: 'border-[#1877f2]/25! bg-[color-mix(in_srgb,#1877f2_10%,var(--card))]!',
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
            color: 'bg-[#7c4dff]/16 text-[#6d35e0] dark:text-[#b79bff]',
            tarjeta: 'border-[#7c4dff]/22! bg-[color-mix(in_srgb,#7c4dff_8%,var(--card))]!',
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
            color: 'bg-[#16a35c]/18 text-[#12894d] dark:text-[#69cf9c]',
            tarjeta: 'border-[#16a35c]/25! bg-[color-mix(in_srgb,#16a35c_9%,var(--card))]!',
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
      color: 'bg-[#f08a24]/20 text-[#d9720b] dark:text-[#f7ab5e]',
      tarjeta: 'border-[#f08a24]/28! bg-[color-mix(in_srgb,#f08a24_10%,var(--card))]!',
      hacer: () => navigate({ to: '/inventario/actas', search: { vista: 'MIAS' } }),
    },
  ]

  return (
    <>
      {accesos.length > 0 && (
        <ul
          aria-label="Accesos rápidos"
          className="grid auto-cols-fr gap-3 max-md:grid-flow-col max-md:gap-2 md:max-lg:grid-cols-2 lg:grid-flow-col lg:gap-4"
        >
          {accesos.map(({ titulo, detalle, icono: Icono, color, tarjeta, cuenta, hacer }) => (
            <li key={titulo} className="min-w-0">
              <button
                type="button"
                onClick={hacer}
                className={cn(
                  // Su color va mezclado con el de la tarjeta, no transparente: la franja pasa por detrás
                  'hoja flex h-full w-full items-center gap-3 p-3 text-left outline-none hover:brightness-[0.98] focus-visible:ring-2 focus-visible:ring-ring max-md:flex-col max-md:gap-2 max-md:px-1 max-md:text-center',
                  tarjeta,
                )}
              >
                <span
                  className={cn(
                    'relative grid size-13 max-md:size-11 shrink-0 place-items-center rounded-xl',
                    color,
                  )}
                >
                  <Icono className="size-7" aria-hidden />
                  {!!cuenta && (
                    <span className="absolute -top-1.5 -right-1.5 grid h-5.5 min-w-5.5 place-items-center rounded-full bg-[#d92d2a] px-1.5 text-xs font-bold text-white tabular-nums">
                      {cuenta}
                      <span className="sr-only"> por firmar.</span>
                    </span>
                  )}
                </span>
                <span className="min-w-0">
                  <span className="block font-bold max-md:text-xs max-md:leading-tight max-md:font-semibold">
                    {titulo}
                  </span>
                  <span className="block text-sm text-pretty text-muted-foreground max-md:hidden">
                    {detalle}
                  </span>
                </span>
                <ChevronRight
                  className="ml-auto size-5 shrink-0 text-primary max-md:hidden"
                  aria-hidden
                />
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
