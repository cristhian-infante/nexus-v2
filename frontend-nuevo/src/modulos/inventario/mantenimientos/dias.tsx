import { cn } from '@/lib/utils'
import type { FilaProgramacion } from './modelo'

const DOS = (n: number) => String(n).padStart(2, '0')
/** La fecha local como la manda el servidor: 2026-12-23 */
const iso = (d: Date) => `${d.getFullYear()}-${DOS(d.getMonth() + 1)}-${DOS(d.getDate())}`

/** De lunes a sábado; el domingo ya muestra la semana que empieza */
export function diasDeLaSemana(hoy: Date) {
  const lunes = new Date(hoy.getFullYear(), hoy.getMonth(), hoy.getDate())
  lunes.setDate(lunes.getDate() + (hoy.getDay() === 0 ? 1 : 1 - hoy.getDay()))
  return Array.from({ length: 6 }, (_, i) => {
    const dia = new Date(lunes)
    dia.setDate(lunes.getDate() + i)
    return iso(dia)
  })
}

export const cubreElDia = (f: Pick<FilaProgramacion, 'fechaInicio' | 'fechaFin'>, dia: string) =>
  f.fechaInicio.slice(0, 10) <= dia && dia <= f.fechaFin.slice(0, 10)

/** Los días de esta semana, en el celular: tocar uno deja solo lo programado ese día; tocarlo otra vez, todo */
export function Dias({
  filas,
  elegido,
  alElegir,
}: {
  filas: FilaProgramacion[]
  elegido: string | null
  alElegir: (dia: string | null) => void
}) {
  const hoy = iso(new Date())
  return (
    <div role="group" aria-label="Días de esta semana" className="grid grid-cols-6 gap-1.5">
      {diasDeLaSemana(new Date()).map((dia) => {
        const fecha = new Date(`${dia}T00:00`)
        const hay = filas.some((f) => cubreElDia(f, dia))
        const marcado = dia === elegido
        return (
          <button
            key={dia}
            type="button"
            aria-pressed={marcado}
            aria-label={`${fecha.toLocaleDateString('es-PE', { weekday: 'long', day: 'numeric' })}${hay ? '' : ', sin mantenimientos'}`}
            onClick={() => alElegir(marcado ? null : dia)}
            className={cn(
              'flex flex-col items-center gap-0.5 rounded-2xl border bg-card py-2 transition-[background-color,box-shadow] duration-200 outline-none focus-visible:ring-2 focus-visible:ring-ring',
              dia === hoy && 'border-primary',
              marcado && 'border-transparent bg-(image:--elegido) text-white shadow-(--brillo)',
            )}
          >
            <span className={cn('text-xs', !marcado && 'text-muted-foreground')}>
              {fecha.toLocaleDateString('es-PE', { weekday: 'short' }).replace('.', '')}
            </span>
            <span className="font-semibold">{fecha.getDate()}</span>
            <span
              className={cn(
                'size-1.5 rounded-full',
                !hay ? 'bg-transparent' : marcado ? 'bg-white' : 'bg-primary',
              )}
              aria-hidden
            />
          </button>
        )
      })}
    </div>
  )
}
