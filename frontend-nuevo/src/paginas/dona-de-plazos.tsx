import { useQuery } from '@tanstack/react-query'
import { Link } from '@tanstack/react-router'
import { ChevronRight } from 'lucide-react'
import { Skeleton } from '@/components/ui/skeleton'
import { cn } from '@/lib/utils'
import type { ResumenInicio } from './inicio-modelo'
import { consultaPlazos } from './plazos-consulta'
import { contarPlazos, type GrupoPlazo } from './plazos-modelo'

const TRAMOS: { id: GrupoPlazo; titulo: string; trazo: string; punto: string }[] = [
  { id: 'vencidos', titulo: 'Vencidos', trazo: 'stroke-destructive', punto: 'bg-destructive' },
  { id: 'por_vencer', titulo: 'Por vencer', trazo: 'stroke-chart-4', punto: 'bg-chart-4' },
  { id: 'resto', titulo: 'Sin apuro', trazo: 'stroke-primary', punto: 'bg-primary' },
]

/** Los tickets abiertos según su plazo. Al elegir un tramo, la lista de al lado muestra solo esos */
export function DonaDePlazos({
  soporte,
  tramo,
  alElegir,
}: {
  soporte: NonNullable<ResumenInicio['soporte']>
  tramo: GrupoPlazo | null
  alElegir: (tramo: GrupoPlazo | null) => void
}) {
  const { data, isError, dataUpdatedAt } = useQuery(consultaPlazos)
  const cuentas = data && contarPlazos(data.tickets, data.total, dataUpdatedAt)

  return (
    <>
      {/* Si falla, la lista de al lado ya dice por qué */}
      {!isError && (
        <div className="flex items-center gap-4 p-4 max-xl:flex-wrap">
          {!data || !cuentas ? (
            <Skeleton className="h-32 w-full" />
          ) : (
            <>
              <div className="relative mx-auto grid size-32 shrink-0 place-items-center">
                <svg viewBox="0 0 120 120" className="absolute inset-0 -rotate-90" aria-hidden>
                  <circle
                    cx="60"
                    cy="60"
                    r="50"
                    fill="none"
                    strokeWidth="14"
                    className="stroke-muted"
                  />
                  {TRAMOS.map(({ id, trazo }, i) => {
                    if (!cuentas[id]) return null
                    const parte = (cuentas[id] / data.total) * 100
                    const antes = TRAMOS.slice(0, i).reduce((n, t) => n + cuentas[t.id], 0)
                    // Un respiro entre tramos, salvo si uno ocupa todo
                    const largo = parte === 100 ? 100 : Math.max(parte - 1.2, 0.6)
                    return (
                      <circle
                        key={id}
                        cx="60"
                        cy="60"
                        r="50"
                        fill="none"
                        strokeWidth="14"
                        pathLength="100"
                        strokeDasharray={`${largo} ${100 - largo}`}
                        strokeDashoffset={-(antes / data.total) * 100}
                        className={cn(
                          trazo,
                          'transition-opacity',
                          tramo && tramo !== id && 'opacity-25',
                        )}
                      />
                    )
                  })}
                </svg>
                <span className="text-center">
                  <b className="block text-3xl leading-none font-semibold tabular-nums">
                    {data.total}
                  </b>
                  <span className="text-xs text-muted-foreground">
                    {data.total === 1 ? 'abierto' : 'abiertos'}
                  </span>
                </span>
              </div>
              <ul className="min-w-40 flex-1">
                {TRAMOS.map(({ id, titulo, punto }) => (
                  <li key={id}>
                    <button
                      type="button"
                      aria-pressed={tramo === id}
                      disabled={!cuentas[id]}
                      onClick={() => alElegir(tramo === id ? null : id)}
                      className="flex min-h-10 w-full items-center gap-2.5 rounded-lg px-2.5 text-left text-sm outline-none enabled:hover:bg-muted focus-visible:ring-2 focus-visible:ring-ring aria-pressed:bg-accent aria-pressed:text-accent-foreground"
                    >
                      <span className={cn('size-2.5 shrink-0 rounded-full', punto)} aria-hidden />
                      <span className="flex-1">{titulo}</span>
                      <b className="font-semibold tabular-nums">{cuentas[id]}</b>
                    </button>
                  </li>
                ))}
              </ul>
            </>
          )}
        </div>
      )}
      <ul className="divide-y border-t">
        {[
          { titulo: 'Sin asignar', valor: soporte.sinAsignar, vista: 'sin_asignar' },
          { titulo: 'Creados hoy', valor: soporte.creadosHoy },
          { titulo: 'Resueltos en 7 días', valor: soporte.resueltosSemana, vista: 'cerrados' },
        ].map(({ titulo, valor, vista }) => {
          const contenido = (
            <>
              <span className="flex-1">{titulo}</span>
              <b className="font-semibold tabular-nums">{valor}</b>
              {vista ? (
                <ChevronRight className="size-4 text-muted-foreground" aria-hidden />
              ) : (
                <span className="w-4" />
              )}
            </>
          )
          const clase = 'flex min-h-10 items-center gap-2 px-4 text-sm'
          return (
            <li key={titulo}>
              {vista ? (
                <Link
                  to="/soporte/tickets"
                  search={{ vista } as never}
                  className={cn(clase, 'hover:bg-muted/60')}
                >
                  {contenido}
                </Link>
              ) : (
                <span className={clase}>{contenido}</span>
              )}
            </li>
          )
        })}
      </ul>
    </>
  )
}
