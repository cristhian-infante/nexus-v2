import { useState } from 'react'
import { useQueryClient } from '@tanstack/react-query'
import { ChevronDown, Flag, UserRoundPlus, X } from 'lucide-react'
import { Button } from '@/components/ui/button'
import {
  Command,
  CommandEmpty,
  CommandGroup,
  CommandInput,
  CommandItem,
  CommandList,
} from '@/components/ui/command'
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
} from '@/components/ui/dropdown-menu'
import { Popover, PopoverContent, PopoverTrigger } from '@/components/ui/popover'
import { api } from '@/nucleo/api'
import {
  API_TICKETS,
  PRIORIDADES,
  hacerEnLote,
  type ResumenTicket,
  type TecnicoConCarga,
} from './modelo'
import { Avatar, PuntoDePrioridad } from './piezas'

/** La barra que aparece al marcar tickets: asignarlos o cambiarles la prioridad de una vez */
export function BarraDeLote({
  elegidos,
  tecnicos,
  todosMarcados,
  alMarcarTodos,
  alTerminar,
}: {
  elegidos: ResumenTicket[]
  tecnicos: TecnicoConCarga[]
  todosMarcados: boolean
  alMarcarTodos: (marcar: boolean) => void
  /** Se quitan de la selección los que ya se cambiaron */
  alTerminar: (hechos: number[]) => void
}) {
  const queryClient = useQueryClient()
  const [asignando, setAsignando] = useState(false)
  const [ocupado, setOcupado] = useState(false)
  const n = elegidos.length
  const menosCarga = tecnicos[0]?.id

  const correr = async (
    accion: (t: ResumenTicket) => Promise<unknown>,
    hecho: (n: number) => string,
  ) => {
    setOcupado(true)
    try {
      const salieron = await hacerEnLote(elegidos, accion, hecho)
      void queryClient.invalidateQueries({ queryKey: ['tickets'] })
      alTerminar(salieron.map((t) => t.id))
    } finally {
      setOcupado(false)
    }
  }

  return (
    <div
      role="toolbar"
      aria-label="Acciones para los tickets marcados"
      className="flex flex-wrap items-center gap-1.5 max-lg:fixed max-lg:inset-x-3 max-lg:bottom-[calc(5.25rem+env(safe-area-inset-bottom))] max-lg:z-30 max-lg:rounded-xl max-lg:border max-lg:bg-popover max-lg:p-2 max-lg:shadow-lg"
    >
      <input
        type="checkbox"
        className="size-4 accent-primary"
        aria-label={todosMarcados ? 'Desmarcar todos' : 'Marcar todos los de la página'}
        checked={todosMarcados}
        onChange={(e) => alMarcarTodos(e.target.checked)}
      />
      <span className="mr-1 text-sm font-medium tabular-nums">
        {n === 1 ? '1 marcado' : `${n} marcados`}
      </span>

      <Popover open={asignando} onOpenChange={setAsignando}>
        <PopoverTrigger asChild>
          <Button variant="outline" size="sm" className="h-8" disabled={ocupado}>
            <UserRoundPlus aria-hidden />
            Asignar
            <ChevronDown className="text-muted-foreground" aria-hidden />
          </Button>
        </PopoverTrigger>
        <PopoverContent className="w-80 p-0" align="start">
          <Command>
            <CommandInput placeholder="Buscar técnico" />
            <CommandList>
              <CommandEmpty>Nadie coincide.</CommandEmpty>
              <CommandGroup heading="Por carga de trabajo">
                {tecnicos.map((tec) => (
                  <CommandItem
                    key={tec.id}
                    value={tec.name}
                    onSelect={() => {
                      setAsignando(false)
                      void correr(
                        (t) => api.post(`${API_TICKETS}/${t.id}/asignar`, { asignadoId: tec.id }),
                        (hechos) =>
                          `${hechos === 1 ? '1 ticket asignado' : `${hechos} tickets asignados`} a ${tec.name}.`,
                      )
                    }}
                  >
                    <Avatar nombre={tec.name} id={tec.id} className="size-5 text-[9px]" />
                    <span className="flex-1 truncate">{tec.name}</span>
                    {tec.id === menosCarga && (
                      <span className="rounded-full bg-emerald-500/10 px-1.5 text-[10px] text-emerald-700 dark:text-emerald-400">
                        menos carga
                      </span>
                    )}
                    <span className="text-xs text-muted-foreground tabular-nums">
                      {tec.activos}
                    </span>
                  </CommandItem>
                ))}
              </CommandGroup>
            </CommandList>
          </Command>
        </PopoverContent>
      </Popover>

      <DropdownMenu>
        <DropdownMenuTrigger asChild>
          <Button variant="outline" size="sm" className="h-8" disabled={ocupado}>
            <Flag aria-hidden />
            Prioridad
            <ChevronDown className="text-muted-foreground" aria-hidden />
          </Button>
        </DropdownMenuTrigger>
        <DropdownMenuContent align="start">
          {PRIORIDADES.map((p) => (
            <DropdownMenuItem
              key={p.valor}
              onSelect={() =>
                void correr(
                  (t) => api.patch(`${API_TICKETS}/${t.id}`, { prioridad: p.valor }),
                  (hechos) =>
                    `Prioridad ${p.titulo.toLowerCase()} en ${hechos === 1 ? '1 ticket' : `${hechos} tickets`}: los plazos se recalcularon.`,
                )
              }
            >
              <PuntoDePrioridad prioridad={p.valor} />
              {p.titulo}
            </DropdownMenuItem>
          ))}
        </DropdownMenuContent>
      </DropdownMenu>

      <Button
        variant="ghost"
        size="sm"
        className="h-8"
        disabled={ocupado}
        onClick={() => alMarcarTodos(false)}
      >
        <X aria-hidden />
        Quitar selección
      </Button>
    </div>
  )
}
