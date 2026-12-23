import type { LucideIcon } from 'lucide-react'

/**
 * Una bandeja en la que la persona todavía no tiene nada: ocupa toda la pantalla y dice qué verá ahí, sin buscador,
 * filtros ni un panel vacío al lado. `children`: el botón para empezar, si hay algo que pueda hacer.
 */
export function SinNadaAun({
  icono: Icono,
  titulo,
  texto,
  children,
}: {
  icono: LucideIcon
  titulo: string
  texto: string
  children?: React.ReactNode
}) {
  return (
    <div className="flex flex-col items-center gap-2 px-6 py-20 text-center">
      <span className="grid size-12 place-items-center rounded-full bg-primary/10 text-primary">
        <Icono className="size-6" aria-hidden />
      </span>
      <p className="mt-1 font-medium">{titulo}</p>
      <p className="max-w-sm text-sm text-pretty text-muted-foreground">{texto}</p>
      {children && <div className="mt-3">{children}</div>}
    </div>
  )
}
