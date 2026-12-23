import { useQuery } from '@tanstack/react-query'
import { Skeleton } from '@/components/ui/skeleton'
import { useVistaRapida } from '@/compartido/vista-rapida'
import { cn } from '@/lib/utils'
import {
  API_TICKETS,
  parametrosBandeja,
  plazoDelTicket,
  type Bandeja,
} from '@/modulos/soporte/tickets/modelo'
import { api, ErrorApi } from '@/nucleo/api'
import {
  diasDeLaLinea,
  LUGAR_DE_AHORA,
  paraLaLinea,
  tramosDePlazo,
  type Tramo,
} from './plazos-modelo'

const COLOR: Record<Tramo['tipo'], string> = {
  usado: 'bg-linear-to-r from-[#1b5ce0] to-[#37a6ff]',
  pasado: 'bg-destructive',
  queda: 'bg-primary/12 inset-ring inset-ring-primary/35',
}

/** Los tickets abiertos de TI sobre una línea de tiempo: cuánto les queda y cuánto se pasaron. Se abren al lado. */
export function Plazos() {
  const { abrir } = useVistaRapida()
  const parametros = parametrosBandeja({ vista: 'activos' }, true)
  const consulta = useQuery({
    queryKey: ['tickets', 'bandeja', parametros],
    queryFn: () => api.get<Bandeja>(API_TICKETS, parametros),
    refetchInterval: 60_000,
  })
  const ahora = consulta.dataUpdatedAt

  if (consulta.isError) {
    return (
      <p role="alert" className="py-6 text-sm text-muted-foreground">
        {ErrorApi.desde(consulta.error).message}
      </p>
    )
  }
  if (!consulta.data) return <Skeleton className="my-4 h-72" />
  const tickets = paraLaLinea(consulta.data.tickets.datos, ahora)
  if (tickets.length === 0) {
    return (
      <p className="py-10 text-center text-sm text-muted-foreground">
        Ningún ticket abierto tiene un plazo corriendo.
      </p>
    )
  }
  return (
    <div className="relative pt-8 pb-1">
      <div
        aria-hidden
        className="pointer-events-none absolute inset-y-0 right-0 left-0 sm:left-[calc(15rem+1rem)]"
      >
        {diasDeLaLinea(ahora).map((d) => (
          <span key={d.lugar} className="absolute inset-y-0" style={{ left: `${d.lugar}%` }}>
            {/* Cerca de "Ahora" el día no entra: queda su raya */}
            {Math.abs(d.lugar - LUGAR_DE_AHORA) > 7 && (
              <span
                className={cn(
                  'absolute top-2 -translate-x-1/2 text-xs whitespace-nowrap text-muted-foreground',
                  Math.abs(d.lugar - LUGAR_DE_AHORA) < 14 && 'max-lg:hidden',
                )}
              >
                {d.titulo}
              </span>
            )}
            <span className="absolute top-8 bottom-0 w-px bg-border max-sm:hidden" />
          </span>
        ))}
        <span className="absolute inset-y-0 z-1" style={{ left: `${LUGAR_DE_AHORA}%` }}>
          <span className="absolute top-2 -translate-x-1/2 text-xs font-semibold">Ahora</span>
          <span className="absolute top-8 bottom-0 w-0.5 -translate-x-1/2 bg-foreground max-sm:hidden" />
        </span>
      </div>
      <ul>
        {tickets.map((t) => {
          const plazo = plazoDelTicket(t.sla, new Date(ahora))
          return (
            <li key={t.id}>
              <button
                type="button"
                onClick={() => abrir('ticket', String(t.id))}
                className="-mx-2 grid w-[calc(100%+1rem)] items-center gap-x-4 gap-y-1.5 rounded-xl px-2 py-2 text-left outline-none hover:bg-primary/7 focus-visible:ring-2 focus-visible:ring-ring sm:h-14 sm:grid-cols-[15rem_minmax(0,1fr)]"
              >
                <span className="min-w-0">
                  <span className="block truncate text-sm font-medium">{t.titulo}</span>
                  <span
                    className={cn(
                      'block truncate text-xs text-muted-foreground',
                      plazo?.tono === 'vencido' && 'text-destructive',
                    )}
                  >
                    {plazo?.texto}
                    <span className="text-muted-foreground">
                      {t.asignado ? `, ${t.asignado}` : ', sin asignar'}
                    </span>
                  </span>
                </span>
                <span className="relative block h-6 overflow-hidden rounded-md" aria-hidden>
                  {tramosDePlazo(t.creadoEn, t.sla!.venceEn!, ahora).map((tramo) => (
                    <span
                      key={tramo.tipo}
                      className={cn(
                        'absolute inset-y-0 first:rounded-l-md last:rounded-r-md',
                        COLOR[tramo.tipo],
                        tramo.tipo === 'usado' &&
                          plazo?.tono === 'vencido' &&
                          'bg-muted-foreground/40 bg-none',
                      )}
                      style={{ left: `${tramo.desde}%`, width: `${tramo.ancho}%` }}
                    />
                  ))}
                </span>
              </button>
            </li>
          )
        })}
      </ul>
    </div>
  )
}
