import { Check } from 'lucide-react'
import { Label } from '@/components/ui/label'
import {
  Sheet,
  SheetContent,
  SheetDescription,
  SheetFooter,
  SheetHeader,
  SheetTitle,
} from '@/components/ui/sheet'
import { useIsMobile } from '@/hooks/use-mobile'
import { cn } from '@/lib/utils'
import { avisoDeErrores, useIrAlError } from './ir-al-error'

/** El panel lateral de las acciones: a la derecha en escritorio, desde abajo en el celular */
export function PanelLateral({
  abierto,
  alCerrar,
  ancho = 'md',
  ajustado = false,
  children,
}: {
  abierto: boolean
  alCerrar: () => void
  ancho?: 'md' | 'lg' | 'xl'
  /** Termina donde acaba su contenido, en vez de llegar hasta abajo */
  ajustado?: boolean
  children: React.ReactNode
}) {
  const movil = useIsMobile()
  return (
    <Sheet open={abierto} onOpenChange={(a) => !a && alCerrar()}>
      <SheetContent
        side={movil ? 'bottom' : 'right'}
        data-ajustado={ajustado || undefined}
        className={
          movil
            ? cn('rounded-t-2xl', ajustado ? 'max-h-[92dvh]' : 'h-[92dvh]')
            : cn(
                'w-full',
                ancho === 'md' && 'data-[side=right]:sm:max-w-md',
                ancho === 'lg' && 'data-[side=right]:sm:max-w-xl',
                ancho === 'xl' && 'data-[side=right]:sm:max-w-3xl',
              )
        }
      >
        {children}
      </SheetContent>
    </Sheet>
  )
}

/** El formulario dentro del panel: título, campos con su propio desplazamiento y los botones abajo */
export function FormularioDePanel({
  titulo,
  descripcion,
  alEnviar,
  pie,
  children,
}: {
  titulo: string
  descripcion?: React.ReactNode
  alEnviar: () => void
  pie: React.ReactNode
  children: React.ReactNode
}) {
  const errores = useIrAlError<HTMLFormElement>()
  return (
    <form
      ref={errores.zona}
      noValidate
      className="flex min-h-0 flex-1 flex-col"
      onSubmit={(evento) => {
        evento.preventDefault()
        errores.alEnviar()
        alEnviar()
      }}
    >
      <SheetHeader className="border-b pr-14">
        <SheetTitle>{titulo}</SheetTitle>
        {descripcion && <SheetDescription className="text-pretty">{descripcion}</SheetDescription>}
      </SheetHeader>
      <div className="flex flex-1 flex-col gap-4 overflow-y-auto p-4">{children}</div>
      <SheetFooter className="flex-row flex-wrap border-t">
        {errores.cuantos > 0 && (
          <p role="alert" className="w-full text-sm text-destructive">
            {avisoDeErrores(errores.cuantos)}
          </p>
        )}
        {pie}
      </SheetFooter>
    </form>
  )
}

/** Un campo con su etiqueta, su ayuda y el error que devolvió el servidor */
export function Campo({
  etiqueta,
  htmlFor,
  error,
  ayuda,
  className,
  children,
}: {
  etiqueta: React.ReactNode
  htmlFor?: string
  error?: string
  ayuda?: React.ReactNode
  className?: string
  children: React.ReactNode
}) {
  return (
    <div
      data-con-error={error ? '' : undefined}
      className={cn('flex min-w-0 flex-col gap-1.5', className)}
    >
      {htmlFor ? (
        <Label htmlFor={htmlFor}>{etiqueta}</Label>
      ) : (
        <span className="text-sm font-medium">{etiqueta}</span>
      )}
      {children}
      {error ? (
        <p className="text-sm text-destructive">{error}</p>
      ) : (
        ayuda && <p className="text-xs text-pretty text-muted-foreground">{ayuda}</p>
      )}
    </div>
  )
}

/** Elegir una opción entre tarjetas (estado, resultado, modalidad…): cada una con su explicación */
export function Opciones<T extends string>({
  nombre,
  valor,
  opciones,
  alElegir,
  columnas = 2,
}: {
  nombre: string
  valor: T | null
  opciones: { valor: T; titulo: string; detalle?: string; icono?: React.ReactNode }[]
  alElegir: (valor: T) => void
  columnas?: 1 | 2 | 3
}) {
  return (
    <div
      role="radiogroup"
      className={cn(
        'grid gap-2',
        columnas === 2 && 'sm:grid-cols-2',
        columnas === 3 && 'sm:grid-cols-3',
      )}
    >
      {opciones.map((opcion) => {
        const elegida = valor === opcion.valor
        return (
          <label
            key={opcion.valor}
            className={cn(
              'relative flex cursor-pointer items-start gap-3 rounded-lg border p-3 text-sm transition-colors hover:bg-muted/60 has-focus-visible:outline-2 has-focus-visible:outline-ring',
              elegida && 'border-primary bg-primary/5 ring-1 ring-primary',
            )}
          >
            <input
              type="radio"
              name={nombre}
              className="sr-only"
              checked={elegida}
              onChange={() => alElegir(opcion.valor)}
            />
            {opcion.icono}
            <span className="min-w-0 flex-1">
              <span className="block font-medium">{opcion.titulo}</span>
              {opcion.detalle && (
                <span className="block text-xs text-pretty text-muted-foreground">
                  {opcion.detalle}
                </span>
              )}
            </span>
            {elegida && <Check className="size-4 shrink-0 text-primary" aria-hidden />}
          </label>
        )
      })}
    </div>
  )
}
