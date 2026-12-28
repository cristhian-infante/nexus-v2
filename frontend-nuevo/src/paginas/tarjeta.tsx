import type { ReactNode } from 'react'
import { Link } from '@tanstack/react-router'
import { ArrowRight } from 'lucide-react'

/** Un renglón de una lista de Inicio: sin líneas, se ilumina al pasar */
export const RENGLON =
  'flex w-full items-center gap-3 rounded-lg px-2 py-1.5 text-left outline-none transition-colors hover:bg-muted/70 focus-visible:ring-2 focus-visible:ring-ring'

/** El ícono de un renglón, en su círculo celeste */
export function IconoDeRenglon({ children }: { children: ReactNode }) {
  return (
    <span className="grid size-8 shrink-0 place-items-center rounded-full bg-accent text-primary">
      {children}
    </span>
  )
}

/** Una hoja de Inicio: su título, a la derecha un dato o un enlace, y debajo su contenido */
export function Tarjeta({
  titulo,
  extra,
  children,
}: {
  titulo: string
  extra?: ReactNode
  children: ReactNode
}) {
  return (
    <section aria-label={titulo} className="hoja flex h-full min-w-0 flex-col overflow-hidden">
      <div className="flex min-h-10 items-center gap-2.5 px-4 pt-1">
        <h2 className="text-sm font-semibold">{titulo}</h2>
        {extra && <span className="ml-auto shrink-0">{extra}</span>}
      </div>
      {children}
    </section>
  )
}

/** "Ver todos los tickets →", al lado del título */
export function VerTodo({
  to,
  search = {},
  children,
}: {
  to: string
  search?: Record<string, string>
  children: string
}) {
  return (
    <Link
      to={to}
      search={search as never}
      className="flex items-center gap-1 rounded text-sm font-medium text-primary outline-none hover:underline focus-visible:ring-2 focus-visible:ring-ring"
    >
      {children}
      <ArrowRight className="size-4" aria-hidden />
    </Link>
  )
}
