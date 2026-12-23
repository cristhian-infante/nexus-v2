import { useDeferredValue, useState } from 'react'
import { keepPreviousData, useQuery } from '@tanstack/react-query'
import { useNavigate } from '@tanstack/react-router'
import { Command } from 'cmdk'
import { Search } from 'lucide-react'
import { CommandEmpty, CommandGroup, CommandItem, CommandList } from '@/components/ui/command'
import { useAccionesDePantalla } from '@/nucleo/acciones-de-pantalla'
import { api } from '@/nucleo/api'
import { useSesion } from '@/nucleo/sesion'
import { menuVisible } from './navegacion'

/** Lo que responde GET /api/buscar: grupos (equipos, personas, tickets, actas…) ya filtrados por permisos */
interface ResultadoBusqueda {
  q: string
  grupos: {
    tipo: string
    etiqueta: string
    resultados: {
      tipo: string
      codigo: string
      titulo: string
      subtitulo: string | null
      ruta: string
      exacto: boolean
    }[]
  }[]
}

/**
 * Un solo buscador de equipos, personas, tickets y actas (GET /api/buscar, desde 2 letras), pantallas y acciones de
 * donde se está. Se abre desde la barra o con Ctrl+K; mientras no se escribe, muestra a dónde se puede ir.
 */
export function Todo({ alCerrar }: { alCerrar: () => void }) {
  const navigate = useNavigate()
  const { puede } = useSesion()
  const grupos = menuVisible(puede)
  const deAqui = useAccionesDePantalla()
  const [texto, setTexto] = useState('')
  const consulta = useDeferredValue(texto.trim())
  const { data: busqueda, isFetching } = useQuery({
    queryKey: ['buscar', consulta],
    queryFn: () => api.get<ResultadoBusqueda>('/api/buscar', { q: consulta }),
    enabled: consulta.length >= 2,
    placeholderData: keepPreviousData,
    staleTime: 10_000,
  })
  const encontrados = consulta.length >= 2 ? (busqueda?.grupos ?? []) : []

  const ir = (ruta: string, search?: Record<string, string>) => {
    alCerrar()
    navigate({ to: ruta, search } as never)
  }

  return (
    <Command label="Buscar en todo el sistema" className="flex max-h-[72dvh] flex-col">
      <div className="flex h-15 shrink-0 items-center gap-3 border-b px-4.5">
        <Search className="size-5 shrink-0 text-primary" aria-hidden />
        <Command.Input
          autoFocus
          value={texto}
          onValueChange={setTexto}
          placeholder="Busca un equipo, una persona o un ticket"
          className="h-full min-w-0 flex-1 bg-transparent text-[1.05rem] outline-none placeholder:text-muted-foreground"
        />
        <kbd className="hidden rounded-md border px-1.5 font-sans text-xs text-muted-foreground sm:inline">
          Esc
        </kbd>
      </div>
      <CommandList className="max-h-none min-h-0 flex-1 overflow-y-auto p-2">
        <CommandEmpty>
          {isFetching ? 'Buscando…' : 'Nada coincide. Prueba con la serie, el DNI o el nombre.'}
        </CommandEmpty>
        {deAqui && deAqui.acciones.length > 0 && (
          <CommandGroup heading={`Hacer en ${deAqui.titulo}`}>
            {deAqui.acciones.map((accion) => {
              const Icono = accion.icono
              return (
                <CommandItem
                  key={accion.id}
                  value={`${accion.titulo} ${deAqui.titulo}`}
                  onSelect={() => {
                    alCerrar()
                    accion.ejecutar()
                  }}
                >
                  <Icono aria-hidden />
                  {accion.titulo}
                </CommandItem>
              )
            })}
          </CommandGroup>
        )}
        {encontrados.map((grupo) => (
          <CommandGroup key={grupo.tipo} heading={grupo.etiqueta}>
            {grupo.resultados.map((resultado, i) => (
              <CommandItem
                key={`${resultado.ruta}-${i}`}
                // El servidor ya filtró: con el texto buscado en el valor, la lista no los vuelve a esconder
                value={`${consulta} ${resultado.titulo} ${resultado.ruta} ${i}`}
                // Las licencias no traen a cuál van: se filtra la lista por su programa
                onSelect={() =>
                  ir(
                    resultado.ruta,
                    resultado.tipo === 'licencia' ? { q: resultado.titulo } : undefined,
                  )
                }
              >
                <div className="min-w-0">
                  <div className="truncate">{resultado.titulo}</div>
                  {resultado.subtitulo && (
                    <div className="truncate text-xs text-muted-foreground">
                      {resultado.subtitulo}
                    </div>
                  )}
                </div>
              </CommandItem>
            ))}
          </CommandGroup>
        ))}
        <CommandGroup heading={texto.trim() ? 'Pantallas' : 'Ir a'}>
          {grupos
            .flatMap((g) => g.items.map((item) => ({ ...item, grupo: g.titulo })))
            .map((item) => {
              const Icono = item.icono
              return (
                <CommandItem
                  key={item.ruta}
                  value={`${item.titulo} ${item.grupo ?? ''}`}
                  onSelect={() => ir(item.ruta!)}
                >
                  {Icono && <Icono className="size-5! text-primary!" aria-hidden />}
                  <span className="min-w-0">
                    <span className="block font-medium">{item.titulo}</span>
                    {item.descripcion && (
                      <span className="block truncate text-xs text-muted-foreground">
                        {item.descripcion}
                      </span>
                    )}
                  </span>
                </CommandItem>
              )
            })}
        </CommandGroup>
      </CommandList>
    </Command>
  )
}
