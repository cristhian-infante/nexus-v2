import { Tooltip, TooltipContent, TooltipTrigger } from '@/components/ui/tooltip'
import { cn } from '@/lib/utils'
import { ESTADOS, type EstadoEquipo } from './modelo'

/** El estado con su color; si se sabe por qué está así (Inoperativo, En mantenimiento…), se ve al pasar el mouse */
export function EstadoDeEquipo({
  estado,
  motivo,
  className,
}: {
  estado: EstadoEquipo
  motivo?: string | null
  className?: string
}) {
  const chip = (
    <span
      className={cn(
        'inline-flex items-center gap-1.5 rounded-full border px-2 py-0.5 text-xs whitespace-nowrap',
        motivo && 'cursor-help',
        className,
      )}
    >
      <span className={cn('size-1.5 rounded-full', ESTADOS[estado]?.punto)} aria-hidden />
      {ESTADOS[estado]?.nombre ?? estado}
    </span>
  )
  if (!motivo) {
    return chip
  }
  return (
    <Tooltip>
      <TooltipTrigger asChild>{chip}</TooltipTrigger>
      <TooltipContent className="max-w-64">{motivo}</TooltipContent>
    </Tooltip>
  )
}
