import { useDeferredValue, useState } from 'react'
import { keepPreviousData, useQuery } from '@tanstack/react-query'
import { Link, useNavigate } from '@tanstack/react-router'
import { Command } from 'cmdk'
import { Pin, Search, Settings } from 'lucide-react'
import { CommandEmpty, CommandGroup, CommandItem, CommandList } from '@/components/ui/command'
import { cn } from '@/lib/utils'
import { useAccionesDePantalla } from '@/nucleo/acciones-de-pantalla'
import { api } from '@/nucleo/api'
import { useSesion } from '@/nucleo/sesion'
import { useFijados } from './fijados'
import type { GrupoMenu } from './menu'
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
 * Todo el sistema en una hoja: los módulos por área (el pin los pone en la barra) y, al escribir, un solo buscador de
 * equipos, personas, tickets, actas (GET /api/buscar, desde 2 letras), pantallas y acciones de donde se está.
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

  const ir = (ruta: string) => {
    alCerrar()
    navigate({ to: ruta })
  }

  return (
    <Command label="Buscar en todo el sistema">
      <div className="flex h-13 items-center gap-3 rounded-full bg-muted px-5 focus-within:ring-2 focus-within:ring-ring">
        <Search className="size-5 shrink-0 text-muted-foreground" aria-hidden />
        <Command.Input
          autoFocus
          value={texto}
          onValueChange={setTexto}
          placeholder="Busca un equipo, una persona, un ticket o una pantalla"
          className="h-full min-w-0 flex-1 bg-transparent text-base outline-none placeholder:text-muted-foreground"
        />
        <kbd className="hidden rounded-md border bg-popover px-1.5 font-sans text-xs text-muted-foreground md:inline">
          Ctrl K
        </kbd>
      </div>

      {!texto.trim() ? (
        <Modulos grupos={grupos} alCerrar={alCerrar} />
      ) : (
        <CommandList className="mt-3 max-h-[min(28rem,55dvh)]">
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
              {grupo.resultados.map((resultado) => (
                <CommandItem
                  key={resultado.tipo + resultado.codigo}
                  // El servidor ya filtró: con el texto buscado en el valor, la lista no los vuelve a esconder
                  value={`${consulta} ${resultado.titulo} ${resultado.codigo}`}
                  onSelect={() => ir(resultado.ruta)}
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
          <CommandGroup heading="Pantallas">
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
                    {Icono && <Icono aria-hidden />}
                    {item.titulo}
                  </CommandItem>
                )
              })}
            <CommandItem value="Configuración tema" onSelect={() => ir('/configuracion')}>
              <Settings aria-hidden />
              Configuración
            </CommandItem>
          </CommandGroup>
        </CommandList>
      )}
    </Command>
  )
}

function Modulos({ grupos, alCerrar }: { grupos: GrupoMenu[]; alCerrar: () => void }) {
  const conTitulo = grupos.filter((g) => g.titulo)
  const { fijados, alternar } = useFijados(conTitulo.flatMap((g) => g.items.map((i) => i.ruta!)))
  return (
    <>
      <div
        className={cn(
          'mt-5 grid grid-cols-2 gap-x-3 gap-y-5',
          conTitulo.length > 3 ? 'md:grid-cols-4' : 'md:grid-cols-3',
        )}
      >
        {conTitulo.map((grupo) => (
          <section key={grupo.titulo} aria-label={grupo.titulo} className="min-w-0">
            <h3 className="mb-1.5 px-2 text-sm font-medium text-muted-foreground">
              {grupo.titulo}
            </h3>
            <ul>
              {grupo.items.map((item) => {
                const fijado = fijados.includes(item.ruta!)
                const Icono = item.icono
                return (
                  <li key={item.ruta} className="flex items-center rounded-xl hover:bg-accent">
                    <Link
                      to={item.ruta}
                      onClick={alCerrar}
                      className="flex min-h-11 min-w-0 flex-1 items-center gap-2.5 rounded-xl px-2 text-sm font-medium outline-none focus-visible:ring-2 focus-visible:ring-ring"
                    >
                      {Icono && <Icono className="size-5 shrink-0 text-primary" aria-hidden />}
                      <span className="leading-tight">{item.titulo}</span>
                    </Link>
                    <button
                      type="button"
                      aria-pressed={fijado}
                      aria-label={`Fijar ${item.titulo} en la barra`}
                      title={fijado ? 'Quitar de la barra' : 'Fijar en la barra'}
                      onClick={() => alternar(item.ruta!)}
                      className="hidden size-10 shrink-0 place-items-center rounded-xl outline-none focus-visible:ring-2 focus-visible:ring-ring md:grid"
                    >
                      <Pin
                        aria-hidden
                        className={cn(
                          'size-4',
                          fijado ? 'fill-primary text-primary' : 'text-muted-foreground/50',
                        )}
                      />
                    </button>
                  </li>
                )
              })}
            </ul>
          </section>
        ))}
      </div>
      <div className="mt-4 border-t pt-2">
        <Link
          to="/configuracion"
          onClick={alCerrar}
          className="inline-flex min-h-11 items-center gap-2.5 rounded-xl px-2 text-sm font-medium outline-none hover:bg-accent focus-visible:ring-2 focus-visible:ring-ring"
        >
          <Settings className="size-5 text-primary" aria-hidden />
          Configuración
        </Link>
      </div>
    </>
  )
}
