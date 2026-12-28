import { ArrowLeft, ChevronRight, type LucideIcon } from 'lucide-react'
import { cn } from '@/lib/utils'

const TONOS = {
  azul: 'bg-primary/12 text-primary',
  violeta: 'bg-violet-500/14 text-violet-700 dark:text-violet-300',
  naranja: 'bg-orange-500/15 text-orange-700 dark:text-orange-300',
  verde: 'bg-emerald-500/14 text-emerald-700 dark:text-emerald-300',
  gris: 'bg-foreground/8 text-foreground/75',
  rojo: 'bg-destructive/12 text-destructive',
}

/** Una fila de la ventana de la foto; sirve igual en un botón, un enlace o la etiqueta de un interruptor */
export const FILA_DE_CUENTA =
  'flex min-h-12 w-full cursor-pointer items-center gap-3 rounded-2xl px-2.5 py-1.5 text-left text-sm outline-none transition-colors hover:bg-foreground/5 focus-visible:ring-2 focus-visible:ring-ring'

/** Lo que va dentro de la fila: el ícono en su círculo, de qué se trata y, al final, un dato o la flecha */
export function ContenidoDeFila({
  icono: Icono,
  dibujo,
  tono = 'azul',
  titulo,
  nota,
  compacta = false,
  children = <ChevronRight className="size-4 shrink-0 text-muted-foreground" aria-hidden />,
}: {
  icono?: LucideIcon
  /** En vez del ícono, uno ya armado (el del tipo de equipo) */
  dibujo?: React.ReactNode
  tono?: keyof typeof TONOS
  titulo: string
  nota?: string | null
  compacta?: boolean
  children?: React.ReactNode
}) {
  return (
    <>
      <span
        className={cn(
          'grid shrink-0 place-items-center rounded-full',
          compacta ? 'size-7.5' : 'size-9',
          TONOS[tono],
        )}
      >
        {dibujo ?? (Icono && <Icono className={compacta ? 'size-4' : 'size-4.5'} aria-hidden />)}
      </span>
      <span className="min-w-0 flex-1 leading-tight">
        <span className="line-clamp-2 font-medium text-pretty">{titulo}</span>
        {nota && <span className="block truncate text-xs text-muted-foreground">{nota}</span>}
      </span>
      {children}
    </>
  )
}

export function BotonVolver({ alVolver, className }: { alVolver: () => void; className?: string }) {
  return (
    <button
      type="button"
      aria-label="Volver"
      onClick={alVolver}
      className={cn(
        'grid size-10 shrink-0 place-items-center rounded-full bg-foreground/6 outline-none transition-colors hover:bg-foreground/12 focus-visible:ring-2 focus-visible:ring-ring',
        className,
      )}
    >
      <ArrowLeft className="size-5" aria-hidden />
    </button>
  )
}

/** Una vista de la ventana: la flecha para volver, su título y lo suyo, que se desplaza si no entra */
export function VistaDeCuenta({
  titulo,
  alVolver,
  children,
}: {
  titulo: string
  alVolver: () => void
  children: React.ReactNode
}) {
  return (
    <>
      <div className="flex shrink-0 items-center gap-2.5 p-2.5 pb-1.5">
        <BotonVolver alVolver={alVolver} />
        <h2 className="text-base font-semibold">{titulo}</h2>
      </div>
      <div className="min-h-0 overflow-y-auto overscroll-contain px-2.5 pt-1 pb-2.5">
        {children}
      </div>
    </>
  )
}
