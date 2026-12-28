import { useQuery } from '@tanstack/react-query'
import { Link } from '@tanstack/react-router'
import {
  ArrowDown,
  ArrowUp,
  CircleCheck,
  FileText,
  Monitor,
  Ticket,
  TriangleAlert,
  UsersRound,
  type LucideIcon,
} from 'lucide-react'
import { cn } from '@/lib/utils'
import { useSesion } from '@/nucleo/sesion'
import type { ResumenInicio } from './inicio-modelo'
import {
  abiertosPorDia,
  cambio,
  consultaTendencia,
  puntosDeCurva,
  resueltosPorSemana,
  type Cambio,
} from './tendencia'

interface Cifra {
  titulo: string
  valor: number
  icono: LucideIcon
  /** El color del ícono y de su dibujo */
  color: string
  fondo: string
  nota?: string
  /** Contra el día o la semana anterior; `bueno` dice si conviene que suba */
  cambio?: Cambio & { bueno: boolean }
  /** Su curva de los últimos 14 días */
  curva?: number[]
  /** Qué parte es de un total, de 0 a 1: para lo que no tiene historia */
  parte?: number
  to: string
  search: Record<string, string>
}

/** Las cifras del día: cada una lleva a su lista ya filtrada */
export function Cifras({ r }: { r: ResumenInicio }) {
  const { puede } = useSesion()
  const { soporte, estadisticas, mios } = r
  const { data } = useQuery({
    ...consultaTendencia,
    enabled: !!soporte && puede('soporte.reportes.ver'),
  })
  const dias = data?.reporte?.serie.agrupacion === 'dia' ? data.reporte.serie.puntos : []
  const abiertos = dias.length > 1 && soporte ? abiertosPorDia(dias, soporte.abiertos) : null
  const semanas = dias.length > 1 ? resueltosPorSemana(dias) : null
  const libres = estadisticas?.estados.find((e) => e.estado === 'DISPONIBLE')?.total ?? 0
  const deAbiertos = (n: number) => (soporte?.abiertos ? n / soporte.abiertos : 0)
  const tickets = (vista: string) => ({ to: '/soporte/tickets', search: { vista } })

  const cifras: Cifra[] = [
    ...(soporte
      ? [
          {
            titulo: 'Tickets abiertos',
            valor: soporte.abiertos,
            icono: Ticket,
            color: 'text-[#1877f2] dark:text-[#6db1ff]',
            fondo: 'bg-[#1877f2]/12',
            ...(abiertos
              ? {
                  curva: abiertos,
                  cambio: { ...cambio(soporte.abiertos, abiertos.at(-2)!, 'ayer'), bueno: false },
                }
              : { nota: `${soporte.creadosHoy} creados hoy` }),
            ...tickets('activos'),
          },
          {
            titulo: 'Vencidos',
            valor: soporte.vencidos,
            icono: TriangleAlert,
            color: 'text-[#dc2f2f] dark:text-[#ff8d85]',
            fondo: 'bg-[#dc2f2f]/12',
            nota: `de ${soporte.abiertos} abiertos`,
            parte: deAbiertos(soporte.vencidos),
            ...tickets('vencidos'),
          },
          {
            titulo: 'Sin asignar',
            valor: soporte.sinAsignar,
            icono: UsersRound,
            color: 'text-[#d9720b] dark:text-[#f7ab5e]',
            fondo: 'bg-[#f08a24]/14',
            nota: `de ${soporte.abiertos} abiertos`,
            parte: deAbiertos(soporte.sinAsignar),
            ...tickets('sin_asignar'),
          },
          {
            titulo: 'Resueltos',
            valor: soporte.resueltosSemana,
            icono: CircleCheck,
            color: 'text-[#12894d] dark:text-[#69cf9c]',
            fondo: 'bg-[#16a35c]/13',
            ...(semanas
              ? {
                  curva: dias.map((d) => d.resueltos),
                  cambio: { ...cambio(semanas.esta, semanas.anterior, 'semana'), bueno: true },
                }
              : { nota: 'en 7 días' }),
            ...tickets('cerrados'),
          },
          {
            titulo: 'Actas por firmar',
            valor: mios.actasPorFirmar,
            icono: FileText,
            color: 'text-[#b97a00] dark:text-[#f2c75c]',
            fondo: 'bg-[#f0b429]/16',
            nota: mios.actasPorFirmar ? 'esperan tu firma' : 'estás al día',
            to: '/inventario/actas',
            search: { vista: 'MIAS' },
          },
        ]
      : []),
    ...(estadisticas && puede('inventario.equipos.ver')
      ? [
          {
            titulo: 'Equipos',
            valor: estadisticas.total,
            icono: Monitor,
            color: 'text-[#6d35e0] dark:text-[#b79bff]',
            fondo: 'bg-[#7c4dff]/13',
            nota: `${libres} disponibles`,
            parte: estadisticas.total ? 1 - libres / estadisticas.total : 0,
            to: '/inventario/equipos',
            search: {},
          },
        ]
      : []),
  ]
  if (cifras.length < 2) return null
  return (
    <ul
      aria-label="Cifras del día"
      className="grid gap-3 max-xl:grid-cols-3 max-md:grid-cols-2 xl:auto-cols-fr xl:grid-flow-col xl:gap-4"
    >
      {cifras.map(({ titulo, valor, icono: Icono, color, fondo, to, search, ...c }) => (
        <li key={titulo} className="min-w-0">
          <Link
            to={to}
            search={search as never}
            className="hoja relative flex h-full min-w-0 items-start gap-3 overflow-hidden p-3 max-md:gap-2 outline-none transition-colors hover:border-primary/50 focus-visible:ring-2 focus-visible:ring-ring"
          >
            <span
              className={cn(
                'grid size-11 shrink-0 place-items-center rounded-xl max-md:size-8 max-md:rounded-lg max-md:[&>svg]:size-5',
                fondo,
                color,
              )}
            >
              <Icono className="size-6" aria-hidden />
            </span>
            <span className="min-w-0 flex-1">
              <span className="block truncate text-sm">{titulo}</span>
              <span className="flex items-end justify-between gap-2">
                <b className="text-[1.75rem] leading-tight font-bold tabular-nums">
                  {valor.toLocaleString('es-PE')}
                </b>
                {c.curva ? (
                  <Curva valores={c.curva} className={color} />
                ) : (
                  c.parte !== undefined && <Anillo parte={c.parte} className={color} />
                )}
              </span>
              {c.cambio ? (
                <span
                  className={cn(
                    'flex items-center gap-1 text-xs whitespace-nowrap max-md:-ml-10',
                    c.cambio.sube === null
                      ? 'text-muted-foreground'
                      : c.cambio.sube === c.cambio.bueno
                        ? 'text-chart-3'
                        : 'text-destructive',
                  )}
                >
                  {c.cambio.sube !== null &&
                    (c.cambio.sube ? (
                      <ArrowUp className="size-3.5" aria-hidden />
                    ) : (
                      <ArrowDown className="size-3.5" aria-hidden />
                    ))}
                  {c.cambio.texto}
                </span>
              ) : (
                <span className="block truncate text-xs text-muted-foreground max-md:-ml-10">
                  {c.nota}
                </span>
              )}
            </span>
          </Link>
        </li>
      ))}
    </ul>
  )
}

/** Los últimos 14 días en una línea; el número y su cambio ya están escritos */
function Curva({ valores, className }: { valores: number[]; className: string }) {
  const linea = puntosDeCurva(valores)
    .map(([x, y]) => `${x.toFixed(1)},${y.toFixed(1)}`)
    .join(' L')
  return (
    <svg
      viewBox="0 0 100 40"
      preserveAspectRatio="none"
      className={cn('h-9 w-[45%] max-w-24 min-w-10', className)}
      aria-hidden
    >
      <path d={`M${linea} L100,40 L0,40 Z`} fill="currentColor" opacity="0.13" />
      <path
        d={`M${linea}`}
        fill="none"
        stroke="currentColor"
        strokeWidth="2"
        strokeLinejoin="round"
        strokeLinecap="round"
        vectorEffect="non-scaling-stroke"
      />
    </svg>
  )
}

function Anillo({ parte, className }: { parte: number; className: string }) {
  const lleno = Math.min(Math.max(parte, 0), 1) * 100
  return (
    <svg viewBox="0 0 36 36" className={cn('size-9 shrink-0 -rotate-90', className)} aria-hidden>
      <g fill="none" stroke="currentColor" strokeWidth="5">
        <circle cx="18" cy="18" r="14" opacity="0.15" />
        {lleno > 0 && (
          <circle cx="18" cy="18" r="14" pathLength="100" strokeDasharray={`${lleno} 100`} />
        )}
      </g>
    </svg>
  )
}
