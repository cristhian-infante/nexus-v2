import { fecha } from '@/nucleo/formato'
import { cn } from '@/lib/utils'
import type { ReservaDelEquipo } from './modelo'

/** Para quién está reservado, para qué y hasta cuándo (vista rápida y ficha); las acciones van como hijos */
export function CuadroDeReserva({
  reserva: r,
  className,
  children,
}: {
  reserva: ReservaDelEquipo
  className?: string
  children?: React.ReactNode
}) {
  return (
    <section
      aria-label="Reserva"
      className={cn(
        'rounded-lg border border-violet-500/30 bg-violet-500/5 p-3 text-sm',
        className,
      )}
    >
      <h3 className="text-xs font-medium text-violet-700 dark:text-violet-300">Reservado para</h3>
      <p className="mt-0.5 font-medium">{r.persona.nombre ?? '—'}</p>
      {(r.persona.cargo || r.persona.documento) && (
        <p className="text-xs text-muted-foreground">
          {[r.persona.documento && `DNI ${r.persona.documento}`, r.persona.cargo]
            .filter(Boolean)
            .join(' · ')}
        </p>
      )}
      <p className="mt-2">
        {r.paraQueTexto}
        {r.detalle ? `: ${r.detalle}` : ''}
      </p>
      <p className="mt-0.5 text-xs text-muted-foreground tabular-nums">
        {r.hasta ? `Hasta el ${fecha(r.hasta)}` : 'Sin fecha límite'}
        {r.reservadoPor ? ` · lo reservó ${r.reservadoPor}` : ''} el {fecha(r.reservadoEn)}
      </p>
      {r.vencida && (
        <p className="mt-2 font-medium text-amber-700 dark:text-amber-400">
          La reserva venció: entrégalo o libéralo.
        </p>
      )}
      {children && <div className="mt-3 flex flex-wrap gap-2">{children}</div>}
    </section>
  )
}
