import { ChevronDown, ChevronUp, X } from 'lucide-react'
import { Button } from '@/components/ui/button'
import { Sheet, SheetContent, SheetDescription, SheetTitle } from '@/components/ui/sheet'
import { Skeleton } from '@/components/ui/skeleton'
import { usePantallaAncha } from '@/compartido/pantalla'
import { cn } from '@/lib/utils'
import { ErrorApi } from '@/nucleo/api'

/** La lista al centro y lo elegido al lado; en el celular, lo elegido se abre desde abajo */
export function ListaYPanel({
  nombre,
  error,
  cargando,
  panel,
  sinElegir,
  alCerrar,
  children,
}: {
  nombre: string
  error: Error | null
  cargando: boolean
  panel: React.ReactNode
  sinElegir: string
  alCerrar: () => void
  children: React.ReactNode
}) {
  const ancha = usePantallaAncha()
  return (
    <div className="grid min-h-0 flex-1 gap-3 lg:grid-cols-[minmax(0,1fr)_minmax(22rem,28rem)]">
      <section
        aria-label={nombre}
        className="flex min-h-0 flex-col overflow-y-auto rounded-xl border bg-card"
      >
        <Contenido error={error} cargando={cargando}>
          {children}
        </Contenido>
      </section>
      {ancha ? (
        <aside className="flex min-h-0 flex-col overflow-hidden rounded-xl border bg-card">
          {panel ?? (
            <p className="m-auto max-w-60 p-6 text-center text-sm text-pretty text-muted-foreground">
              {sinElegir}
            </p>
          )}
        </aside>
      ) : (
        <Sheet open={!!panel} onOpenChange={(a) => !a && alCerrar()}>
          <SheetContent side="bottom" className="h-[88dvh] gap-0 rounded-t-2xl p-0">
            <SheetTitle className="sr-only">{nombre}</SheetTitle>
            <SheetDescription className="sr-only">Lo elegido en la lista.</SheetDescription>
            {panel}
          </SheetContent>
        </Sheet>
      )}
    </div>
  )
}

export function Contenido({
  error,
  cargando,
  children,
}: {
  error: Error | null
  cargando: boolean
  children: React.ReactNode
}) {
  if (error)
    return (
      <p role="alert" className="p-6 text-sm text-muted-foreground">
        {ErrorApi.desde(error).message}
      </p>
    )
  if (cargando)
    return (
      <div className="flex flex-col gap-1 p-3">
        {Array.from({ length: 6 }, (_, i) => (
          <Skeleton key={i} className="h-12 w-full" />
        ))}
      </div>
    )
  return children
}

/** Una fila de la lista */
export function FilaDeLista({
  abierta,
  activa = true,
  icono,
  nombre,
  detalle,
  alAbrir,
  children,
}: {
  abierta: boolean
  activa?: boolean
  icono?: React.ReactNode
  nombre: string
  detalle?: string | null
  alAbrir: () => void
  children?: React.ReactNode
}) {
  return (
    <button
      type="button"
      aria-current={abierta ? 'true' : undefined}
      onClick={alAbrir}
      className={cn(
        'flex w-full items-center gap-3 px-4 py-2.5 text-left transition-colors',
        abierta ? 'bg-accent' : 'hover:bg-muted/60',
      )}
    >
      {icono && (
        <span
          className={cn(
            'grid size-9 shrink-0 place-items-center rounded-lg bg-accent text-primary',
            !activa && 'opacity-50',
          )}
        >
          {icono}
        </span>
      )}
      <span className="min-w-0 flex-1">
        <span
          className={cn('block truncate text-sm font-medium', !activa && 'text-muted-foreground')}
        >
          {nombre}
        </span>
        {detalle && <span className="block truncate text-xs text-muted-foreground">{detalle}</span>}
      </span>
      {children}
      {!activa && <Etiqueta>No se ofrece</Etiqueta>}
    </button>
  )
}

export function Etiqueta({ aviso, children }: { aviso?: boolean; children: React.ReactNode }) {
  return (
    <span
      className={cn(
        'shrink-0 rounded-full px-2 py-0.5 text-xs font-medium',
        aviso
          ? 'bg-amber-500/15 text-amber-800 dark:text-amber-300'
          : 'bg-muted text-muted-foreground',
      )}
    >
      {children}
    </span>
  )
}

/** Arriba del panel: el nombre, su interruptor si lo tiene y cerrar */
export function CabeceraDePanel({
  titulo,
  alCerrar,
  children,
}: {
  titulo: string
  alCerrar: () => void
  children?: React.ReactNode
}) {
  return (
    <header className="flex items-center gap-3 border-b py-3 pr-12 pl-4 lg:pr-2">
      <h2 className="min-w-0 flex-1 text-base font-semibold text-balance">{titulo}</h2>
      {children}
      <Button
        type="button"
        variant="ghost"
        size="icon"
        className="hidden size-8 lg:inline-flex"
        aria-label="Cerrar"
        onClick={alCerrar}
      >
        <X aria-hidden />
      </Button>
    </header>
  )
}

/** Subir o bajar uno en la lista */
export function Mover({
  nombre,
  indice,
  cuantos,
  ocupado,
  alMover,
}: {
  nombre: string
  indice: number
  cuantos: number
  ocupado: boolean
  alMover: (paso: 1 | -1) => void
}) {
  const clase =
    'grid h-5 w-7 place-items-center rounded text-muted-foreground transition-colors enabled:hover:bg-accent enabled:hover:text-primary disabled:opacity-30'
  return (
    <span className="flex shrink-0 flex-col">
      <button
        type="button"
        className={clase}
        aria-label={`Subir ${nombre}`}
        disabled={ocupado || indice === 0}
        onClick={() => alMover(-1)}
      >
        <ChevronUp className="size-4" aria-hidden />
      </button>
      <button
        type="button"
        className={clase}
        aria-label={`Bajar ${nombre}`}
        disabled={ocupado || indice === cuantos - 1}
        onClick={() => alMover(1)}
      >
        <ChevronDown className="size-4" aria-hidden />
      </button>
    </span>
  )
}
