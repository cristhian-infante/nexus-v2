import {
  AppWindow,
  Clock,
  Database,
  Ellipsis,
  Globe,
  HardDrive,
  KeyRound,
  Laptop,
  type LucideIcon,
  Mail,
  Monitor,
  PauseCircle,
  Phone,
  Printer,
  Shield,
  Smartphone,
  Tag,
  TriangleAlert,
  Wifi,
} from 'lucide-react'
import { iniciales } from '@/diseno/navegacion'
import { cn } from '@/lib/utils'
import {
  colorDePrioridad,
  plazoDelTicket,
  plazoUsado,
  type EstadoTicket,
  type PlazoTicket,
} from './modelo'

/** Los íconos que el catálogo de categorías puede elegir (los mismos de la versión actual) */
const ICONOS: Record<string, LucideIcon> = {
  laptop: Laptop,
  monitor: Monitor,
  printer: Printer,
  smartphone: Smartphone,
  phone: Phone,
  wifi: Wifi,
  globe: Globe,
  mail: Mail,
  'app-window': AppWindow,
  database: Database,
  'hard-drive': HardDrive,
  'key-round': KeyRound,
  shield: Shield,
  tag: Tag,
  ellipsis: Ellipsis,
}

export function IconoCategoria({
  icono,
  className,
}: {
  icono: string | null | undefined
  className?: string
}) {
  const Icono = (icono && ICONOS[icono]) || Tag
  return <Icono className={cn('size-3.5 shrink-0', className)} aria-hidden />
}

/** Colores estables por persona (el mismo técnico, el mismo color en toda la bandeja) */
const COLORES = [
  'bg-sky-600',
  'bg-emerald-600',
  'bg-violet-600',
  'bg-rose-600',
  'bg-amber-600',
  'bg-teal-600',
  'bg-indigo-600',
  'bg-fuchsia-600',
]

function colorDePersona(semilla: number | string) {
  let suma = 0
  for (const letra of String(semilla)) suma = (suma * 31 + letra.charCodeAt(0)) >>> 0
  return COLORES[suma % COLORES.length]
}

/** Avatar con iniciales; sin persona, un círculo punteado ("sin asignar") */
export function Avatar({
  nombre,
  id,
  className,
}: {
  nombre: string | null | undefined
  id?: number | null
  className?: string
}) {
  if (!nombre) {
    return (
      <span
        className={cn(
          'grid size-6 shrink-0 place-items-center rounded-full border border-dashed',
          className,
        )}
        title="Sin asignar"
      >
        <span className="sr-only">Sin asignar</span>
      </span>
    )
  }
  return (
    <span
      className={cn(
        'grid size-6 shrink-0 place-items-center rounded-full text-[10px] font-semibold text-white',
        colorDePersona(id ?? nombre),
        className,
      )}
      title={nombre}
      aria-hidden
    >
      {iniciales(nombre)}
    </span>
  )
}

const TONO_PLAZO = {
  vencido: 'bg-red-500/10 text-red-700 dark:text-red-400',
  alerta: 'bg-amber-500/15 text-amber-800 dark:text-amber-300',
  normal: 'text-muted-foreground',
} as const

/** El plazo del ticket en palabras ("Vence en 2 h", "Vencido hace 1 día", "Plazo en pausa") */
export function Plazo({ sla, className }: { sla: PlazoTicket | null; className?: string }) {
  const plazo = plazoDelTicket(sla)
  if (!plazo) return null
  const Icono =
    sla?.estado === 'pausada' ? PauseCircle : plazo.tono === 'vencido' ? TriangleAlert : Clock
  return (
    <span
      className={cn(
        'inline-flex shrink-0 items-center gap-1 rounded-full px-2 py-0.5 text-[11px] font-medium whitespace-nowrap tabular-nums',
        TONO_PLAZO[plazo.tono],
        className,
      )}
    >
      <Icono className="size-3" aria-hidden />
      {plazo.texto}
    </span>
  )
}

/** Barra del plazo de resolución: cuánto ya se usó, con el color de su estado */
export function BarraDePlazo({ creadoEn, sla }: { creadoEn: string; sla: PlazoTicket | null }) {
  const plazo = plazoDelTicket(sla)
  const usado = plazoUsado(creadoEn, sla)
  if (!plazo) return null
  const color =
    sla?.estado === 'pausada'
      ? 'bg-muted-foreground/40'
      : plazo.tono === 'vencido'
        ? 'bg-red-500'
        : plazo.tono === 'alerta'
          ? 'bg-amber-500'
          : 'bg-emerald-500'
  return (
    <div>
      <div className="flex justify-between text-xs text-muted-foreground">
        <span>Plazo de resolución</span>
        <span
          className={cn(
            'font-medium tabular-nums',
            plazo.tono === 'vencido' && 'text-red-700 dark:text-red-400',
            plazo.tono === 'alerta' && 'text-amber-800 dark:text-amber-300',
          )}
        >
          {plazo.texto}
        </span>
      </div>
      {usado !== null && (
        <div
          className="mt-1 h-1.5 overflow-hidden rounded-full bg-muted"
          role="progressbar"
          aria-label="Plazo usado"
          aria-valuenow={Math.round(usado)}
          aria-valuemin={0}
          aria-valuemax={100}
        >
          <div
            className={cn('h-full rounded-full', color)}
            style={{ width: `${Math.max(usado, 3)}%` }}
          />
        </div>
      )}
    </div>
  )
}

const TONO_ESTADO: Record<EstadoTicket, string> = {
  nuevo: 'border text-muted-foreground',
  en_progreso: 'bg-sky-500/10 text-sky-700 dark:text-sky-400',
  esperando_usuario: 'bg-amber-500/15 text-amber-800 dark:text-amber-300',
  resuelto: 'bg-emerald-500/10 text-emerald-700 dark:text-emerald-400',
  cerrado: 'bg-muted text-muted-foreground',
}

export function EstadoDeTicket({ estado, etiqueta }: { estado: EstadoTicket; etiqueta: string }) {
  return (
    <span
      className={cn(
        'shrink-0 rounded-full px-2 py-0.5 text-[11px] font-medium whitespace-nowrap',
        TONO_ESTADO[estado],
      )}
    >
      {etiqueta}
    </span>
  )
}

export function PuntoDePrioridad({ prioridad }: { prioridad: string }) {
  return (
    <span className={cn('size-2 shrink-0 rounded-full', colorDePrioridad(prioridad))} aria-hidden />
  )
}
