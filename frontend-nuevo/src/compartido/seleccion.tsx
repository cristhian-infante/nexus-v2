import { useState } from 'react'
import { Check, ChevronDownIcon } from 'lucide-react'
import {
  Command,
  CommandEmpty,
  CommandInput,
  CommandItem,
  CommandList,
} from '@/components/ui/command'
import { Popover, PopoverContent, PopoverTrigger } from '@/components/ui/popover'
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@/components/ui/select'
import { cn } from '@/lib/utils'

/** Desde cuántas opciones la lista se vuelve buscable (con menos, se ven todas de un vistazo) */
export const OPCIONES_PARA_BUSCAR = 10

/** Radix no admite un valor vacío en sus opciones: "sin elegir" viaja con esta marca */
const VACIO = '__vacio__'

export interface OpcionDeSeleccion {
  valor: string
  titulo: string
}

/**
 * Lista desplegable con el diseño de la aplicación (en vez del menú nativo del navegador). El valor '' es "sin
 * elegir": si hay una opción con valor '' (p. ej. "Automático"), se puede volver a ella. Con muchas opciones
 * (cargos, sedes…) se abre con un buscador en vez de una lista larga que hay que recorrer.
 */
export function Seleccion({
  id,
  valor,
  alCambiar,
  opciones,
  placeholder = 'Elige…',
  invalido,
  disabled,
  tamano = 'default',
  className,
  'aria-label': etiquetaAccesible,
}: {
  id?: string
  valor: string
  alCambiar: (valor: string) => void
  opciones: OpcionDeSeleccion[]
  placeholder?: string
  invalido?: boolean
  disabled?: boolean
  tamano?: 'sm' | 'default'
  className?: string
  'aria-label'?: string
}) {
  const conVacio = opciones.some((o) => o.valor === '')
  if (opciones.length > OPCIONES_PARA_BUSCAR) {
    return (
      <SeleccionConBuscador
        id={id}
        valor={valor}
        alCambiar={alCambiar}
        opciones={opciones}
        placeholder={placeholder}
        invalido={invalido}
        disabled={disabled}
        tamano={tamano}
        className={className}
        aria-label={etiquetaAccesible}
      />
    )
  }
  return (
    <Select
      value={valor === '' ? (conVacio ? VACIO : '') : valor}
      disabled={disabled}
      onValueChange={(nuevo) => alCambiar(nuevo === VACIO ? '' : nuevo)}
    >
      <SelectTrigger
        id={id}
        size={tamano}
        aria-label={etiquetaAccesible}
        aria-invalid={invalido || undefined}
        className={cn('w-full', className)}
      >
        <SelectValue placeholder={placeholder} />
      </SelectTrigger>
      <SelectContent position="popper" className="max-h-72">
        {opciones.map((o) => (
          <SelectItem key={o.valor || VACIO} value={o.valor || VACIO}>
            {o.titulo}
          </SelectItem>
        ))}
      </SelectContent>
    </Select>
  )
}

/** La misma lista, pero se escribe para encontrar la opción */
function SeleccionConBuscador({
  id,
  valor,
  alCambiar,
  opciones,
  placeholder,
  invalido,
  disabled,
  tamano,
  className,
  'aria-label': etiquetaAccesible,
}: {
  id?: string
  valor: string
  alCambiar: (valor: string) => void
  opciones: OpcionDeSeleccion[]
  placeholder: string
  invalido?: boolean
  disabled?: boolean
  tamano: 'sm' | 'default'
  className?: string
  'aria-label'?: string
}) {
  const [abierta, setAbierta] = useState(false)
  const elegida = opciones.find((o) => o.valor === valor)
  return (
    <Popover open={abierta} onOpenChange={setAbierta}>
      <PopoverTrigger asChild>
        <button
          id={id}
          type="button"
          role="combobox"
          aria-expanded={abierta}
          aria-label={etiquetaAccesible}
          aria-invalid={invalido || undefined}
          disabled={disabled}
          className={cn(
            'flex w-full items-center justify-between gap-1.5 rounded-md border border-input bg-transparent py-2 pr-2 pl-2.5 text-left text-sm shadow-xs transition-[color,box-shadow] outline-none focus-visible:border-ring focus-visible:ring-3 focus-visible:ring-ring/50 disabled:cursor-not-allowed disabled:opacity-50 aria-invalid:border-destructive aria-invalid:ring-3 aria-invalid:ring-destructive/20 dark:bg-input/30 dark:hover:bg-input/50',
            tamano === 'sm' ? 'h-8' : 'h-9',
            className,
          )}
        >
          <span className={cn('truncate', !elegida && 'text-muted-foreground')}>
            {elegida?.titulo ?? placeholder}
          </span>
          <ChevronDownIcon className="size-4 shrink-0 text-muted-foreground" aria-hidden />
        </button>
      </PopoverTrigger>
      <PopoverContent align="start" className="w-(--radix-popover-trigger-width) min-w-64 p-0">
        <Command>
          <CommandInput placeholder="Escribe para buscar…" />
          <CommandList className="max-h-72">
            <CommandEmpty>Nada coincide.</CommandEmpty>
            {opciones.map((o) => (
              <CommandItem
                key={o.valor || VACIO}
                value={`${o.titulo} ${o.valor || VACIO}`}
                onSelect={() => {
                  alCambiar(o.valor)
                  setAbierta(false)
                }}
              >
                <span className="min-w-0 flex-1 wrap-anywhere">{o.titulo}</span>
                {o.valor === valor && <Check className="size-4" aria-hidden />}
              </CommandItem>
            ))}
          </CommandList>
        </Command>
      </PopoverContent>
    </Popover>
  )
}
