import { useQuery } from '@tanstack/react-query'
import { Link } from '@tanstack/react-router'
import { Skeleton } from '@/components/ui/skeleton'
import { cn } from '@/lib/utils'
import { ErrorApi } from '@/nucleo/api'
import { useSesion } from '@/nucleo/sesion'
import { consultaPlazos } from './plazos-consulta'
import { contarPlazos, type GrupoPlazo } from './plazos-modelo'
import { consultaTendencia } from './tendencia'

const TRAMOS: { id: GrupoPlazo; titulo: string; vista: string; trazo: string; punto: string }[] = [
  {
    id: 'resto',
    titulo: 'Dentro del plazo',
    vista: 'activos',
    trazo: 'stroke-[#1a86f0]',
    punto: 'bg-[#1a86f0]',
  },
  {
    id: 'por_vencer',
    titulo: 'Próximos a vencer',
    vista: 'activos',
    trazo: 'stroke-[#f79a1f]',
    punto: 'bg-[#f79a1f]',
  },
  {
    id: 'vencidos',
    titulo: 'Vencidos',
    vista: 'vencidos',
    trazo: 'stroke-[#e5403d]',
    punto: 'bg-[#e5403d]',
  },
]

/** Los tickets abiertos según su plazo y, para quien ve los reportes, cuántos se resolvieron a tiempo */
export function DonaDePlazos() {
  const { puede } = useSesion()
  const { data, error, dataUpdatedAt } = useQuery(consultaPlazos)
  if (error)
    return (
      <p role="alert" className="p-4 text-sm text-muted-foreground">
        {ErrorApi.desde(error).message}
      </p>
    )
  if (!data) return <Skeleton className="m-4 h-36" />
  const cuentas = contarPlazos(data.tickets, data.total, dataUpdatedAt)
  const parteDe = (n: number) => (data.total ? (n / data.total) * 100 : 0)

  return (
    <div className="flex flex-1 flex-col">
      <div className="flex min-w-0 flex-1 items-center gap-4 px-4 py-2 max-sm:gap-3">
        <div className="relative grid size-24 shrink-0 place-items-center">
          <svg viewBox="0 0 120 120" className="absolute inset-0 -rotate-90" aria-hidden>
            <circle cx="60" cy="60" r="49" fill="none" strokeWidth="13" className="stroke-muted" />
            {TRAMOS.map(({ id, trazo }, i) => {
              if (!cuentas[id]) return null
              const parte = parteDe(cuentas[id])
              const antes = TRAMOS.slice(0, i).reduce((n, t) => n + parteDe(cuentas[t.id]), 0)
              return (
                <circle
                  key={id}
                  cx="60"
                  cy="60"
                  r="49"
                  fill="none"
                  strokeWidth="13"
                  pathLength="100"
                  strokeDasharray={`${parte} ${100 - parte}`}
                  strokeDashoffset={-antes}
                  className={trazo}
                />
              )
            })}
          </svg>
          <span className="text-center">
            <b className="block text-2xl leading-none font-semibold tabular-nums">{data.total}</b>
            <span className="text-xs text-muted-foreground">en total</span>
          </span>
        </div>
        <ul className="min-w-0 flex-1">
          {TRAMOS.map(({ id, titulo, vista, punto }) => (
            <li key={id}>
              <Link
                to="/soporte/tickets"
                search={{ vista } as never}
                className="grid min-h-8 grid-cols-[auto_minmax(0,1fr)_2rem_2.75rem] items-center gap-2.5 rounded-lg px-2 text-sm outline-none hover:bg-muted focus-visible:ring-2 focus-visible:ring-ring"
              >
                <span className={cn('size-2.5 rounded-full', punto)} aria-hidden />
                <span className="leading-tight">{titulo}</span>
                <b className="text-right font-semibold tabular-nums">{cuentas[id]}</b>
                <span className="text-right text-muted-foreground tabular-nums">
                  {Math.round(parteDe(cuentas[id]))}%
                </span>
              </Link>
            </li>
          ))}
        </ul>
      </div>
      {puede('soporte.reportes.ver') && <Cumplimiento />}
    </div>
  )
}

/** De los resueltos en las últimas dos semanas, cuántos cumplieron su plazo */
function Cumplimiento() {
  const { data } = useQuery(consultaTendencia)
  const valor = data?.reporte?.kpis.cumplimientoResolucion
  if (valor === undefined || valor === null) return null
  return (
    <p className="px-4 pb-3 text-sm text-muted-foreground">
      <b className="font-semibold text-foreground">{Math.round(valor)}%</b> resuelto a tiempo en 2
      semanas
    </p>
  )
}
