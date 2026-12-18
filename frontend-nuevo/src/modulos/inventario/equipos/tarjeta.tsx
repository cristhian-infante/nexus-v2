import { cn } from '@/lib/utils'

/** Una sección de la ficha: título (con ícono opcional), acciones a la derecha y contenido */
export function Tarjeta({
  titulo,
  subtitulo,
  icono: Icono,
  acciones,
  className,
  children,
}: {
  titulo: string
  subtitulo?: React.ReactNode
  icono?: React.ComponentType<{ className?: string }>
  acciones?: React.ReactNode
  className?: string
  children: React.ReactNode
}) {
  return (
    <section className={cn('rounded-xl border bg-card p-4 shadow-xs sm:p-5', className)}>
      <div className="mb-4 flex items-start justify-between gap-2">
        <div className="min-w-0">
          <h2 className="flex items-center gap-2 font-semibold">
            {Icono && <Icono className="size-4 text-muted-foreground" aria-hidden />}
            {titulo}
          </h2>
          {subtitulo && <p className="text-xs text-muted-foreground">{subtitulo}</p>}
        </div>
        {acciones}
      </div>
      {children}
    </section>
  )
}
