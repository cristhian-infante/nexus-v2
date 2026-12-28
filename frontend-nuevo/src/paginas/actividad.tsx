import { cn } from '@/lib/utils'
import { useAbrirAviso, useAvisos } from '@/nucleo/avisos'
import { haceCuanto } from './hace-cuanto'

/** Lo último que le avisó el sistema: los mismos avisos de la campana, en una línea de tiempo */
export function Actividad() {
  const { avisos, consulta } = useAvisos()
  const abrir = useAbrirAviso()
  if (!avisos.length)
    return (
      <p className="p-4 text-sm text-muted-foreground">
        {consulta.isPending ? 'Cargando…' : 'Aquí verás lo último que pasó con lo tuyo.'}
      </p>
    )
  return (
    <ol className="px-4 py-2">
      {avisos.slice(0, 4).map((a, i, todos) => (
        <li key={a.id} className="relative">
          {i < todos.length - 1 && (
            <span
              className="absolute top-6 -bottom-3 left-[0.6875rem] w-0.5 bg-border"
              aria-hidden
            />
          )}
          <button
            type="button"
            onClick={() => abrir(a)}
            className="relative flex w-full items-start gap-3 rounded-lg py-2 text-left text-sm outline-none hover:bg-muted/60 focus-visible:ring-2 focus-visible:ring-ring"
          >
            <span className="grid size-6 shrink-0 place-items-center rounded-full bg-accent">
              <span className="size-2.5 rounded-full bg-primary" aria-hidden />
            </span>
            <span className="min-w-0 flex-1">
              <span className={cn('block truncate', !a.leida && 'font-semibold')}>{a.titulo}</span>
              <span className="block truncate text-xs text-muted-foreground">
                {haceCuanto(a.creadaEn)}, {a.mensaje}
              </span>
            </span>
            {a.codigo && (
              <span className="shrink-0 rounded-md bg-accent px-2 py-0.5 text-xs font-semibold text-primary">
                {a.codigo}
              </span>
            )}
          </button>
        </li>
      ))}
    </ol>
  )
}
