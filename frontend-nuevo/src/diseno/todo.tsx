import { useDeferredValue, useState } from 'react'
import { keepPreviousData, useQuery } from '@tanstack/react-query'
import { Link, useNavigate } from '@tanstack/react-router'
import { Command } from 'cmdk'
import { Search, Settings } from 'lucide-react'
import { CommandEmpty, CommandGroup, CommandItem, CommandList } from '@/components/ui/command'
import { cn } from '@/lib/utils'
import { useAccionesDePantalla } from '@/nucleo/acciones-de-pantalla'
import { api } from '@/nucleo/api'
import { useSesion } from '@/nucleo/sesion'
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
 * Un solo buscador de equipos, personas, tickets y actas (GET /api/buscar, desde 2 letras), pantallas y acciones de
 * donde se está. En Inicio va a la vista (`enLinea`) y sus resultados caen debajo; en el resto, en una hoja (Ctrl+K),
 * con los módulos por área mientras no se escribe.
 */
export function Todo({
  alCerrar = () => undefined,
  enLinea = false,
}: {
  alCerrar?: () => void
  enLinea?: boolean
}) {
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
    setTexto('')
    alCerrar()
    navigate({ to: ruta })
  }

  return (
    <Command
      label="Buscar en todo el sistema"
      className="relative text-foreground"
      onKeyDown={(evento) => evento.key === 'Escape' && enLinea && setTexto('')}
      onBlur={(evento) => {
        if (enLinea && !evento.currentTarget.contains(evento.relatedTarget)) setTexto('')
      }}
    >
      <div
        className={cn(
          'flex items-center gap-3 px-5 focus-within:ring-2',
          enLinea
            ? 'vidrio h-15 rounded-[1.2rem] focus-within:ring-white/70'
            : 'h-13 rounded-2xl bg-muted focus-within:ring-ring',
        )}
      >
        <Search className="size-5 shrink-0 text-muted-foreground" aria-hidden />
        <Command.Input
          autoFocus={!enLinea}
          value={texto}
          onValueChange={setTexto}
          placeholder="Busca un equipo, una persona o un ticket"
          className="h-full min-w-0 flex-1 bg-transparent text-base outline-none placeholder:text-muted-foreground"
        />
        <kbd className="hidden rounded-md border bg-popover px-1.5 font-sans text-xs text-muted-foreground md:inline">
          Ctrl K
        </kbd>
      </div>

      {!texto.trim() ? (
        !enLinea && <Modulos grupos={grupos} alCerrar={alCerrar} />
      ) : (
        <CommandList
          // Sin quitarle el foco al cuadro al elegir con el mouse
          onMouseDown={(evento) => evento.preventDefault()}
          className={cn(
            'max-h-[min(28rem,55dvh)]',
            enLinea
              ? 'absolute inset-x-0 top-full z-30 mt-2 rounded-2xl border bg-popover p-2 text-popover-foreground shadow-2xl'
              : 'mt-3',
          )}
        >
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
  const enlace =
    'flex min-h-11 items-center gap-2.5 rounded-xl px-2 text-sm font-medium outline-none hover:bg-accent focus-visible:ring-2 focus-visible:ring-ring'
  return (
    <>
      <div className="mt-5 grid grid-cols-2 gap-x-3 gap-y-5 md:grid-cols-4">
        {grupos
          .filter((g) => g.titulo)
          .map((grupo) => (
            <section key={grupo.titulo} aria-label={grupo.titulo} className="min-w-0">
              <h3 className="mb-1.5 px-2 text-sm font-medium text-muted-foreground">
                {grupo.titulo}
              </h3>
              <ul>
                {grupo.items.map((item) => {
                  const Icono = item.icono
                  return (
                    <li key={item.ruta}>
                      <Link to={item.ruta} onClick={alCerrar} className={enlace}>
                        {Icono && <Icono className="size-5 shrink-0 text-primary" aria-hidden />}
                        <span className="leading-tight">{item.titulo}</span>
                      </Link>
                    </li>
                  )
                })}
              </ul>
            </section>
          ))}
      </div>
      <div className="mt-4 flex border-t pt-2">
        <Link to="/configuracion" onClick={alCerrar} className={enlace}>
          <Settings className="size-5 text-primary" aria-hidden />
          Configuración
        </Link>
      </div>
    </>
  )
}
