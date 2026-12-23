import { Check, ChevronDown } from 'lucide-react'
import { Button } from '@/components/ui/button'
import {
  Command,
  CommandEmpty,
  CommandGroup,
  CommandInput,
  CommandItem,
  CommandList,
  CommandSeparator,
  CommandShortcut,
} from '@/components/ui/command'
import { Popover, PopoverContent, PopoverTrigger } from '@/components/ui/popover'
import { cn } from '@/lib/utils'

export interface OpcionFiltro {
  valor: string
  etiqueta: string
  /** Cuántas filas quedan con esta opción (con la búsqueda y los demás filtros); sin cantidad, no se muestra */
  cantidad?: number
}

/**
 * Filtro de selección múltiple a la vista (docs/guia-nueva-version.md § 4): el botón dice qué está elegido y cada
 * opción, cuántas filas tiene. Las opciones sin filas se ocultan, salvo las ya elegidas (para poder quitarlas).
 */
export function FiltroMultiple({
  titulo,
  opciones,
  elegidos,
  alCambiar,
}: {
  titulo: string
  opciones: OpcionFiltro[]
  elegidos: string[]
  alCambiar: (valores: string[]) => void
}) {
  const visibles = opciones.filter(
    (opcion) =>
      opcion.cantidad === undefined || opcion.cantidad > 0 || elegidos.includes(opcion.valor),
  )
  const nombres = opciones.filter((o) => elegidos.includes(o.valor)).map((o) => o.etiqueta)
  const alternar = (valor: string) =>
    alCambiar(elegidos.includes(valor) ? elegidos.filter((v) => v !== valor) : [...elegidos, valor])

  return (
    <Popover>
      <PopoverTrigger asChild>
        <Button
          variant="outline"
          size="sm"
          className={cn(
            'group h-8',
            elegidos.length > 0 &&
              'border-primary bg-accent text-primary hover:bg-accent hover:text-primary dark:border-primary dark:bg-accent',
          )}
        >
          {titulo}
          {elegidos.length > 0 && (
            <span className="max-w-44 truncate font-normal">
              {elegidos.length > 2 ? `${elegidos.length} elegidos` : nombres.join(', ')}
            </span>
          )}
          <ChevronDown
            className="size-3.5 transition-transform group-aria-expanded:rotate-180"
            aria-hidden
          />
        </Button>
      </PopoverTrigger>
      <PopoverContent className="w-68 p-1" align="start">
        <Command>
          {opciones.length > 7 && <CommandInput placeholder={titulo} />}
          <CommandList>
            <CommandEmpty>Ninguna opción coincide.</CommandEmpty>
            <CommandGroup>
              {visibles.map((opcion) => {
                const elegido = elegidos.includes(opcion.valor)
                return (
                  <CommandItem
                    key={opcion.valor}
                    value={`${opcion.etiqueta} ${opcion.valor}`}
                    onSelect={() => alternar(opcion.valor)}
                  >
                    <span
                      className={cn(
                        'flex size-4 shrink-0 items-center justify-center rounded-[4px] border border-input',
                        elegido && 'border-primary bg-primary text-primary-foreground',
                      )}
                      aria-hidden
                    >
                      {elegido && <Check className="size-3 text-current" />}
                    </span>
                    <span className="min-w-0 flex-1 truncate">{opcion.etiqueta}</span>
                    {opcion.cantidad !== undefined && (
                      // Como atajo: así el ✓ propio del item no le quita espacio y las cifras quedan a la derecha
                      <CommandShortcut className="min-w-8 text-right font-mono tracking-normal tabular-nums">
                        {opcion.cantidad}
                      </CommandShortcut>
                    )}
                  </CommandItem>
                )
              })}
            </CommandGroup>
            {elegidos.length > 0 && (
              <>
                <CommandSeparator />
                <CommandGroup>
                  <CommandItem
                    onSelect={() => alCambiar([])}
                    className="justify-center text-center"
                  >
                    Quitar filtro
                  </CommandItem>
                </CommandGroup>
              </>
            )}
          </CommandList>
        </Command>
      </PopoverContent>
    </Popover>
  )
}
