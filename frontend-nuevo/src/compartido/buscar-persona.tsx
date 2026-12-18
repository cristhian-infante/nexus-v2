import { useDeferredValue, useState } from 'react'
import { useQuery } from '@tanstack/react-query'
import { Search } from 'lucide-react'
import { Button } from '@/components/ui/button'
import { InputGroup, InputGroupAddon, InputGroupInput } from '@/components/ui/input-group'
import { api } from '@/nucleo/api'
import { iniciales } from '@/diseno/navegacion'

/** Persona activa encontrada por DNI o nombre (GET /api/organizacion/personas/buscar) */
export interface PersonaEncontrada {
  id: number
  nombre: string
  tipoDocumento: string | null
  numeroDocumento: string | null
  empresa: string | null
  sede: string | null
  cargo: string | null
}

/** Elegir a una persona activa por DNI o nombre (reservar, asignar, vender…) */
export function BuscarPersona({
  id,
  elegida,
  alElegir,
  invalido,
}: {
  id: string
  elegida: PersonaEncontrada | null
  alElegir: (persona: PersonaEncontrada | null) => void
  invalido?: boolean
}) {
  const [texto, setTexto] = useState('')
  const buscado = useDeferredValue(texto.trim())
  const resultados = useQuery({
    queryKey: ['personas', 'buscar', buscado],
    queryFn: () =>
      api.get<PersonaEncontrada[]>('/api/organizacion/personas/buscar', { texto: buscado }),
    enabled: buscado.length >= 2 && !elegida,
  })

  if (elegida) {
    return (
      <div className="flex items-start justify-between gap-3 rounded-lg border border-primary/40 bg-primary/5 p-2.5">
        <div className="min-w-0 text-sm">
          <p className="font-medium">{elegida.nombre}</p>
          <p className="truncate text-xs text-muted-foreground">
            {[
              elegida.numeroDocumento && `DNI ${elegida.numeroDocumento}`,
              elegida.cargo,
              elegida.empresa,
            ]
              .filter(Boolean)
              .join(' · ')}
          </p>
        </div>
        <Button type="button" variant="ghost" size="sm" onClick={() => alElegir(null)}>
          Cambiar
        </Button>
      </div>
    )
  }

  return (
    <div className="flex flex-col gap-1.5">
      <InputGroup>
        <InputGroupAddon>
          <Search aria-hidden />
        </InputGroupAddon>
        <InputGroupInput
          id={id}
          type="search"
          autoComplete="off"
          placeholder="DNI o nombre"
          aria-invalid={invalido || undefined}
          value={texto}
          onChange={(e) => setTexto(e.target.value)}
        />
      </InputGroup>
      {buscado.length >= 2 && resultados.isFetching && !resultados.data && (
        <p className="text-xs text-muted-foreground">Buscando…</p>
      )}
      {resultados.data && resultados.data.length === 0 && (
        <p className="text-xs text-muted-foreground">
          No hay personas activas con ese DNI o nombre.
        </p>
      )}
      {resultados.data && resultados.data.length > 0 && (
        <ul
          className="max-h-56 overflow-y-auto rounded-lg border"
          aria-label="Personas encontradas"
        >
          {resultados.data.map((p) => (
            <li key={p.id}>
              <button
                type="button"
                onClick={() => alElegir(p)}
                className="flex w-full items-center gap-2.5 px-2.5 py-2 text-left text-sm hover:bg-muted focus-visible:bg-muted focus-visible:outline-none"
              >
                <span className="grid size-7 shrink-0 place-items-center rounded-full bg-marca-claro/15 text-[11px] font-semibold text-primary">
                  {iniciales(p.nombre)}
                </span>
                <span className="min-w-0">
                  <span className="block truncate">{p.nombre}</span>
                  <span className="block truncate text-xs text-muted-foreground">
                    {[p.numeroDocumento, p.cargo].filter(Boolean).join(' · ')}
                  </span>
                </span>
              </button>
            </li>
          ))}
        </ul>
      )}
    </div>
  )
}
