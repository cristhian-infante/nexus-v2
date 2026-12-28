import { useState } from 'react'
import { useQuery } from '@tanstack/react-query'
import { Button } from '@/components/ui/button'
import { Hand } from 'lucide-react'
import { Skeleton } from '@/components/ui/skeleton'
import { useGuardar } from '@/compartido/guardar'
import { useVistaRapida } from '@/compartido/vista-rapida'
import { cn } from '@/lib/utils'
import { API_TICKETS, plazoDelTicket, type ResumenTicket } from '@/modulos/soporte/tickets/modelo'
import { Avatar, IconoCategoria } from '@/modulos/soporte/tickets/piezas'
import { api, ErrorApi } from '@/nucleo/api'
import { useSesion } from '@/nucleo/sesion'
import { consultaPlazos } from './plazos-consulta'
import { conPlazoCorriendo, TONO_PLAZO } from './plazos-modelo'
import { IconoDeRenglon } from './tarjeta'

/** Los tickets abiertos con su plazo corriendo: cuánto les queda o cuánto se pasaron. Se abren al lado. */
export function Plazos() {
  const { abrir } = useVistaRapida()
  const { puede } = useSesion()
  const { guardando, guardar } = useGuardar('tickets', 'inicio')
  const [tomando, setTomando] = useState<number | null>(null)
  const consulta = useQuery(consultaPlazos)
  const ahora = consulta.dataUpdatedAt

  // Como "Iniciar atención" en el ticket: queda a su nombre, en atención, y se avisa a quien lo reportó
  const tomar = async (t: ResumenTicket) => {
    setTomando(t.id)
    const listo = await guardar(
      () => api.post(`${API_TICKETS}/${t.id}/tomar`, {}),
      `${t.codigo} es tuyo y está en atención.`,
    )
    setTomando(null)
    if (listo) abrir('ticket', String(t.id))
  }

  if (consulta.isError) {
    return (
      <p role="alert" className="p-4 text-sm text-muted-foreground">
        {ErrorApi.desde(consulta.error).message}
      </p>
    )
  }
  if (!consulta.data) return <Skeleton className="m-4 h-72" />
  const seToma = (t: ResumenTicket) => !t.asignado && puede('soporte.tickets.atender')
  const tickets = conPlazoCorriendo(consulta.data.tickets, ahora)
  if (tickets.length === 0) {
    return (
      <p className="px-4 py-12 text-center text-sm text-muted-foreground">
        Ningún ticket abierto tiene un plazo corriendo.
      </p>
    )
  }
  return (
    <ul className="px-2 pb-2 text-sm">
      {tickets.map((t) => {
        const plazo = plazoDelTicket(t.sla, new Date(ahora))
        return (
          <li
            key={t.id}
            onClick={() => abrir('ticket', String(t.id))}
            className="grid cursor-pointer grid-cols-[auto_minmax(0,1fr)] items-center gap-x-3 gap-y-1 rounded-lg px-2 py-1 transition-colors hover:bg-muted/70 md:min-h-11 md:grid-cols-[auto_minmax(0,1fr)_minmax(0,12.5rem)_9rem]"
          >
            <IconoDeRenglon>
              <IconoCategoria icono={t.categoriaIcono} className="size-4" />
            </IconoDeRenglon>
            <span className="min-w-0">
              <button
                type="button"
                title={t.titulo}
                className="block max-w-full truncate rounded text-left leading-snug font-medium outline-none focus-visible:ring-2 focus-visible:ring-ring"
              >
                {t.titulo}
              </button>
              <span className="block truncate text-xs text-muted-foreground">
                {t.codigo}
                {t.creador && `, de ${t.creador}`}
                {t.sede && <span className="max-2xl:hidden">, {t.sede}</span>}
              </span>
            </span>
            <span className="flex min-w-0 items-center gap-2 max-md:col-start-2 max-md:row-start-2">
              {t.asignado ? (
                <>
                  <Avatar nombre={t.asignado} id={t.asignadoId} />
                  <span className="min-w-0 flex-1 truncate">{t.asignado}</span>
                </>
              ) : seToma(t) ? (
                <Button
                  variant="secondary"
                  size="sm"
                  className="h-7"
                  aria-label={`Tomar ${t.codigo}`}
                  disabled={guardando}
                  onClick={(e) => {
                    e.stopPropagation()
                    void tomar(t)
                  }}
                >
                  <Hand aria-hidden />
                  {tomando === t.id ? 'Tomando…' : 'Tomar'}
                </Button>
              ) : (
                <span className="text-muted-foreground">Sin asignar</span>
              )}
            </span>
            <span
              className={cn(
                'truncate text-xs font-medium max-md:col-start-2 md:text-right',
                TONO_PLAZO[plazo?.tono ?? 'normal'],
              )}
            >
              {plazo?.texto ?? 'Sin plazo'}
            </span>
          </li>
        )
      })}
    </ul>
  )
}
