import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@/components/ui/select'
import { cn } from '@/lib/utils'

/** Radix no admite un valor vacío en sus opciones: "sin elegir" viaja con esta marca */
const VACIO = '__vacio__'

export interface OpcionDeSeleccion {
  valor: string
  titulo: string
}

/**
 * Lista desplegable con el diseño de la aplicación (en vez del menú nativo del navegador). El valor '' es "sin
 * elegir": si hay una opción con valor '' (p. ej. "Automático"), se puede volver a ella.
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
