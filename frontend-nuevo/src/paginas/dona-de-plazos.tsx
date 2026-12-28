import { useQuery } from '@tanstack/react-query'
import { Link } from '@tanstack/react-router'
import { ShieldAlert, ShieldCheck } from 'lucide-react'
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
    <div className="flex flex-1 max-sm:flex-col">
      <div className="flex min-w-0 flex-1 items-center gap-5 p-4 max-sm:gap-3">
        <div className="relative grid size-34 shrink-0 place-items-center max-sm:size-28">
          <svg viewBox="0 0 120 120" className="absolute inset-0 -rotate-90" aria-hidden>
            <circle cx="60" cy="60" r="49" fill="none" strokeWidth="19" className="stroke-muted" />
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
                  strokeWidth="19"
                  pathLength="100"
                  strokeDasharray={`${parte} ${100 - parte}`}
                  strokeDashoffset={-antes}
                  className={trazo}
                />
              )
            })}
          </svg>
          <span className="text-center">
            <b className="block text-3xl leading-none font-bold tabular-nums">{data.total}</b>
            <span className="text-sm">en total</span>
          </span>
        </div>
        <ul className="min-w-0 flex-1">
          {TRAMOS.map(({ id, titulo, vista, punto }) => (
            <li key={id}>
              <Link
                to="/soporte/tickets"
                search={{ vista } as never}
                className="grid min-h-11 grid-cols-[auto_minmax(0,1fr)_2rem_2.75rem] items-center gap-2.5 rounded-lg px-2 text-sm outline-none hover:bg-muted focus-visible:ring-2 focus-visible:ring-ring"
              >
                <span className={cn('size-3 rounded-full', punto)} aria-hidden />
                <span className="leading-tight">{titulo}</span>
                <b className="text-right text-base font-bold tabular-nums">{cuentas[id]}</b>
                <span className="text-right text-muted-foreground tabular-nums">
                  {Math.round(parteDe(cuentas[id]))}%
                </span>
              </Link>
            </li>
          ))}
        </ul>
      </div>
      {puede('soporte.reportes.ver') && (
        <Cumplimiento vencidos={cuentas.vencidos} total={data.total} />
      )}
    </div>
  )
}

/**
 * Cómo van los plazos: lo resuelto a tiempo en las últimas dos semanas, siempre que no haya muchos vencidos aún
 * abiertos (esos no cuentan en lo resuelto y no se puede decir que todo va bien).
 */
function Cumplimiento({ vencidos, total }: { vencidos: number; total: number }) {
  const { data } = useQuery(consultaTendencia)
  const valor = data?.reporte?.kpis.cumplimientoResolucion
  if (valor === undefined) return null
  const muchosVencidos = vencidos > 0 && vencidos / total >= 0.2
  const bien = !muchosVencidos && (valor === null || valor >= 80)
  const Icono = bien ? ShieldCheck : ShieldAlert
  return (
    <div className="flex p-3 sm:w-[38%] sm:border-l">
      <div
        className={cn(
          'flex flex-1 flex-col justify-center gap-3 rounded-xl p-4',
          bien ? 'bg-accent' : 'bg-chart-4/10',
        )}
      >
        <div className="flex items-center gap-3">
          <Icono
            className={cn('size-9 shrink-0', bien ? 'text-primary' : 'text-chart-4')}
            strokeWidth={1.75}
            aria-hidden
          />
          <p className="min-w-0 text-sm text-muted-foreground">
            <b className="block font-bold text-foreground">
              {muchosVencidos
                ? 'Plazos por recuperar'
                : valor === null
                  ? 'Sin resueltos aún'
                  : bien
                    ? 'Plazos en buen estado'
                    : 'Plazos por mejorar'}
            </b>
            {muchosVencidos
              ? `${vencidos} de ${total} abiertos ya vencieron`
              : valor === null
                ? 'En las últimas 2 semanas'
                : `${Math.round(valor)}% resuelto a tiempo en 2 semanas`}
          </p>
        </div>
        {(muchosVencidos || valor !== null) && (
          <span className="h-2.5 overflow-hidden rounded-full bg-foreground/10" aria-hidden>
            <span
              className={cn('block h-full rounded-full', bien ? 'bg-primary' : 'bg-chart-4')}
              style={{ width: `${muchosVencidos ? (vencidos / total) * 100 : valor}%` }}
            />
          </span>
        )}
      </div>
    </div>
  )
}
