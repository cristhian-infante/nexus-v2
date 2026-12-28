import type { ReactNode } from 'react'
import { Link } from '@tanstack/react-router'
import { ArrowRight, type LucideIcon } from 'lucide-react'
import { cn } from '@/lib/utils'

/** Una tarjeta de Inicio: su ícono y su título, a la derecha un dato o un enlace, y debajo su contenido */
export function Tarjeta({
  titulo,
  icono: Icono,
  extra,
  urgente,
  children,
}: {
  titulo: string
  icono?: LucideIcon
  extra?: ReactNode
  /** En rojo: tiene algo vencido */
  urgente?: boolean
  children: ReactNode
}) {
  return (
    <section
      aria-label={titulo}
      className={cn(
        'hoja flex h-full min-w-0 flex-col overflow-hidden',
        urgente && 'border-destructive/30!',
      )}
    >
      <div
        className={cn(
          'flex min-h-12 items-center gap-2.5 border-b px-4 py-2',
          urgente && 'border-destructive/20 bg-destructive/8',
        )}
      >
        {Icono && (
          <Icono
            className={cn('size-5.5 shrink-0', urgente ? 'text-destructive' : 'text-primary')}
            aria-hidden
          />
        )}
        <h2 className="text-base font-bold">{titulo}</h2>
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
