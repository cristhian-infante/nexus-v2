import { useDeferredValue, useEffect, useState } from 'react'
import { keepPreviousData, useQuery } from '@tanstack/react-query'
import { useNavigate } from '@tanstack/react-router'
import { Search } from 'lucide-react'
import {
  Command,
  CommandDialog,
  CommandEmpty,
  CommandGroup,
  CommandInput,
  CommandItem,
  CommandList,
} from '@/components/ui/command'
import { api } from '@/nucleo/api'
import { useAccionesDePantalla } from '@/nucleo/acciones-de-pantalla'
import { useSesion } from '@/nucleo/sesion'
import { menuVisible } from './navegacion'
import { nombreApp } from '@/nucleo/marca'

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
 * Buscador global (Ctrl+K o el botón de la barra): equipos, personas, tickets, actas y más (GET /api/buscar, desde
 * 2 letras) y las pantallas a las que el usuario tiene acceso.
 */
export function Buscador() {
  const [abierto, setAbierto] = useState(false)
  const navigate = useNavigate()
  const { puede } = useSesion()
  const grupos = menuVisible(puede)
  const accionesDePantalla = useAccionesDePantalla()
  const [texto, setTexto] = useState('')
  const consulta = useDeferredValue(texto.trim())
  const { data: busqueda, isFetching } = useQuery({
    queryKey: ['buscar', consulta],
    queryFn: () => api.get<ResultadoBusqueda>('/api/buscar', { q: consulta }),
    enabled: abierto && consulta.length >= 2,
    placeholderData: keepPreviousData,
    staleTime: 10_000,
  })
  const gruposDatos = consulta.length >= 2 ? (busqueda?.grupos ?? []) : []

  useEffect(() => {
    const alPulsar = (evento: KeyboardEvent) => {
      if ((evento.ctrlKey || evento.metaKey) && evento.key.toLowerCase() === 'k') {
        evento.preventDefault()
        setAbierto((actual) => !actual)
      }
    }
    window.addEventListener('keydown', alPulsar)
    return () => window.removeEventListener('keydown', alPulsar)
  }, [])

  const ir = (ruta: string) => {
    setAbierto(false)
    setTexto('')
    navigate({ to: ruta })
  }

  return (
    <>
      <button
        type="button"
        onClick={() => setAbierto(true)}
        className="inline-flex h-8 items-center gap-2 rounded-md border bg-muted/50 px-2.5 text-sm text-muted-foreground transition-colors hover:bg-muted md:w-56"
        aria-label="Buscar (Ctrl+K)"
      >
        <Search className="size-4" aria-hidden />
        <span className="hidden md:inline">Buscar</span>
        <kbd className="ml-auto hidden rounded border bg-background px-1.5 font-sans text-[11px] md:inline">
          Ctrl K
        </kbd>
      </button>
      <CommandDialog
        open={abierto}
        onOpenChange={setAbierto}
        title={`Buscar en ${nombreApp()}`}
        description="Busca un equipo, una persona, un ticket o una pantalla"
      >
        <Command>
          <CommandInput
            placeholder="Busca un equipo, una persona, un ticket o una pantalla"
            value={texto}
            onValueChange={setTexto}
          />
          <CommandList>
            <CommandEmpty>
              {isFetching ? 'Buscando…' : 'Nada coincide. Prueba con la serie, el DNI o el nombre.'}
            </CommandEmpty>
            {accionesDePantalla && accionesDePantalla.acciones.length > 0 && (
              <CommandGroup heading={`Acciones · ${accionesDePantalla.titulo}`}>
                {accionesDePantalla.acciones.map((accion) => {
                  const Icono = accion.icono
                  return (
                    <CommandItem
                      key={accion.id}
                      value={`${accion.titulo} ${accionesDePantalla.titulo}`}
                      onSelect={() => {
                        setAbierto(false)
                        setTexto('')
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
            {gruposDatos.map((grupo) => (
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
            {grupos.map((grupo, posicion) => (
              <CommandGroup
                key={grupo.titulo ?? posicion}
                heading={grupo.titulo ? `Pantallas · ${grupo.titulo}` : 'Pantallas'}
              >
                {grupo.items
                  .flatMap((item) => item.hijos ?? [item])
                  .map((item) => {
                    const Icono = item.icono
                    return (
                      <CommandItem
                        key={item.ruta}
                        value={`${item.titulo} ${grupo.titulo ?? ''}`}
                        onSelect={() => ir(item.ruta!)}
                      >
                        {Icono && <Icono aria-hidden />}
                        {item.titulo}
                      </CommandItem>
                    )
                  })}
              </CommandGroup>
            ))}
          </CommandList>
        </Command>
      </CommandDialog>
    </>
  )
}
