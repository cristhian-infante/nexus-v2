import { Check, PlusCircle } from 'lucide-react'
import { Badge } from '@/components/ui/badge'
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
import { Separator } from '@/components/ui/separator'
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
          className={cn('h-8 border-dashed', elegidos.length > 0 && 'border-solid')}
        >
          <PlusCircle aria-hidden />
          {titulo}
          {elegidos.length > 0 && (
            <>
              <Separator orientation="vertical" className="mx-0.5 h-4" />
              {elegidos.length > 2 ? (
                <Badge variant="secondary" className="rounded-sm px-1 font-normal">
                  {elegidos.length} elegidos
                </Badge>
              ) : (
                nombres.map((nombre) => (
                  <Badge
                    key={nombre}
                    variant="secondary"
                    className="max-w-32 truncate rounded-sm px-1 font-normal"
                  >
                    {nombre}
                  </Badge>
                ))
              )}
            </>
          )}
        </Button>
      </PopoverTrigger>
      <PopoverContent className="w-64 p-0" align="start">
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
