import { useQuery } from '@tanstack/react-query'
import { Skeleton } from '@/components/ui/skeleton'
import { useVistaRapida } from '@/compartido/vista-rapida'
import { cn } from '@/lib/utils'
import {
  API_TICKETS,
  parametrosBandeja,
  plazoDelTicket,
  plazoUsado,
  type Bandeja,
} from '@/modulos/soporte/tickets/modelo'
import { Avatar, IconoCategoria } from '@/modulos/soporte/tickets/piezas'
import { api, ErrorApi } from '@/nucleo/api'
import { conPlazoCorriendo } from './plazos-modelo'

const TEXTO = {
  vencido: 'text-destructive',
  alerta: 'text-chart-4',
  normal: '',
} as const
const BARRA = { vencido: 'bg-destructive', alerta: 'bg-chart-4', normal: 'bg-primary' } as const

/** Los tickets abiertos con su plazo corriendo: cuánto les queda o cuánto se pasaron. Se abren al lado. */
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
      <p role="alert" className="p-4 text-sm text-muted-foreground">
        {ErrorApi.desde(consulta.error).message}
      </p>
    )
  }
  if (!consulta.data) return <Skeleton className="m-4 h-72" />
  const tickets = conPlazoCorriendo(consulta.data.tickets.datos, ahora)
  if (tickets.length === 0) {
    return (
      <p className="px-4 py-12 text-center text-sm text-muted-foreground">
        Ningún ticket abierto tiene un plazo corriendo.
      </p>
    )
  }
  return (
    <table className="w-full table-fixed text-sm">
      <thead className="border-b bg-muted/60 text-left text-xs text-muted-foreground max-md:hidden">
        <tr className="*:px-2 *:py-2.5 *:font-medium *:first:pl-4 *:last:pr-4">
          <th className="w-24">Código</th>
          <th>Asunto</th>
          <th className="w-[17%] max-xl:hidden">Solicitante</th>
          <th className="w-[23%]">Responsable</th>
          <th className="w-24 max-2xl:hidden">Sede</th>
          <th className="w-56">Plazo</th>
        </tr>
      </thead>
      <tbody className="divide-y">
        {tickets.map((t) => {
          const plazo = plazoDelTicket(t.sla, new Date(ahora))
          const tono = plazo?.tono ?? 'normal'
          return (
            <tr
              key={t.id}
              onClick={() => abrir('ticket', String(t.id))}
              className="cursor-pointer transition-colors hover:bg-muted/60 max-md:grid max-md:grid-cols-[1fr_auto] max-md:px-4 max-md:py-2.5 md:h-12 md:*:px-2 md:*:first:pl-4 md:*:last:pr-4"
            >
              <td className="whitespace-nowrap text-muted-foreground max-md:row-start-2 max-md:mt-0.5 max-md:text-xs">
                {t.codigo}
              </td>
              <td className="min-w-0 max-md:col-span-2">
                <button
                  type="button"
                  title={t.titulo}
                  className="flex w-full min-w-0 items-center gap-2.5 rounded text-left font-medium outline-none focus-visible:ring-2 focus-visible:ring-ring"
                >
                  <IconoCategoria
                    icono={t.categoriaIcono}
                    className="size-4.5 text-muted-foreground"
                  />
                  <span className="truncate">{t.titulo}</span>
                </button>
              </td>
              <td className="truncate max-xl:hidden">{t.creador}</td>
              <td className="max-md:hidden">
                {t.asignado ? (
                  <span className="flex min-w-0 items-center gap-2">
                    <Avatar nombre={t.asignado} id={t.asignadoId} />
                    <span className="truncate">{t.asignado}</span>
                  </span>
                ) : (
                  <span className="text-muted-foreground">Sin asignar</span>
                )}
              </td>
              <td className="truncate max-2xl:hidden">{t.sede}</td>
              <td className="max-md:text-xs">
                <span className="flex items-center gap-2.5">
                  <span
                    aria-hidden
                    className="h-1 w-12 shrink-0 overflow-hidden rounded-full bg-border max-md:hidden"
                  >
                    <span
                      className={cn('block h-full rounded-full', BARRA[tono])}
                      style={{ width: `${Math.max(plazoUsado(t.creadoEn, t.sla) ?? 0, 6)}%` }}
                    />
                  </span>
                  <span className={cn('truncate whitespace-nowrap', TEXTO[tono])}>
                    {plazo?.texto}
                  </span>
                </span>
              </td>
            </tr>
          )
        })}
      </tbody>
    </table>
  )
}
