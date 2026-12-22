import { useQuery } from '@tanstack/react-query'
import { Users } from 'lucide-react'
import { Input } from '@/components/ui/input'
import { Campo } from '@/compartido/panel'
import { cn } from '@/lib/utils'
import { api } from '@/nucleo/api'
import {
  API_VACACIONES,
  crucesCon,
  diasDelPeriodo,
  enDias,
  ESTADOS,
  MAXIMO_DIAS,
  type CalendarioDelEquipo,
  type EstadoVacacion,
} from './modelo'

export const EstadoDeVacaciones = ({ estado }: { estado: EstadoVacacion }) => (
  <span
    className={cn(
      'shrink-0 rounded-full px-2 py-0.5 text-[11px] font-medium whitespace-nowrap',
      ESTADOS[estado].clase,
    )}
  >
    {ESTADOS[estado].titulo}
  </span>
)

export const consultaCalendario = (desde: string, hasta: string) => ({
  queryKey: ['vacaciones', 'calendario', desde, hasta],
  queryFn: () => api.get<CalendarioDelEquipo>(`${API_VACACIONES}/calendario`, { desde, hasta }),
})

/** Avisa quién más sale en esas fechas. Solo avisa: no impide pedirlas ni aprobarlas */
export function AvisoDeCruce({
  inicio,
  fin,
  userId,
  nota,
}: {
  inicio: string
  fin: string
  /** De quién son las fechas; sin él, de quien mira */
  userId?: number
  nota: string
}) {
  const dias = diasDelPeriodo(inicio, fin)
  const { data } = useQuery({
    ...consultaCalendario(inicio, fin),
    enabled: dias !== null && dias <= MAXIMO_DIAS,
  })
  const cruces = data ? crucesCon(data, inicio, fin, userId) : []
  if (!cruces.length) return null
  return (
    <div
      role="status"
      className="flex items-start gap-2 rounded-lg bg-amber-500/10 px-3 py-2 text-sm text-pretty text-amber-900 dark:text-amber-200"
    >
      <Users className="mt-0.5 size-4 shrink-0" aria-hidden />
      <p>
        Esos días también {cruces.length === 1 ? 'sale' : 'salen'}{' '}
        {cruces.map((c, i) => (
          <span key={`${c.nombre}${c.rango}`}>
            {i > 0 && (i === cruces.length - 1 ? ' y ' : ', ')}
            <strong className="font-medium">{c.nombre}</strong> ({c.rango}
            {c.porAprobar && ', por aprobar'})
          </span>
        ))}
        . {nota}
      </p>
    </div>
  )
}

/** Desde y hasta, con cuántos días son */
export function FechasDelPeriodo({
  inicio,
  fin,
  errores,
  alCambiar,
}: {
  inicio: string
  fin: string
  errores: Record<string, string>
  alCambiar: (cambios: { inicio?: string; fin?: string }) => void
}) {
  const dias = diasDelPeriodo(inicio, fin)
  const excede = dias !== null && dias > MAXIMO_DIAS
  return (
    <div className="flex flex-col gap-1.5">
      <div className="grid grid-cols-2 gap-3">
        <Campo etiqueta="Desde" htmlFor="vacacion-desde" error={errores.fechaInicio}>
          <Input
            id="vacacion-desde"
            type="date"
            value={inicio}
            aria-invalid={!!errores.fechaInicio || undefined}
            onChange={(e) =>
              alCambiar({
                inicio: e.target.value,
                // Un "hasta" anterior ya no sirve
                ...(fin && fin < e.target.value && { fin: e.target.value }),
              })
            }
          />
        </Campo>
        <Campo etiqueta="Hasta" htmlFor="vacacion-hasta" error={errores.fechaFin}>
          <Input
            id="vacacion-hasta"
            type="date"
            min={inicio || undefined}
            value={fin}
            aria-invalid={!!errores.fechaFin || undefined}
            onChange={(e) => alCambiar({ fin: e.target.value })}
          />
        </Campo>
      </div>
      {dias !== null && (
        <p
          className={cn(
            'text-xs tabular-nums',
            excede ? 'text-destructive' : 'text-muted-foreground',
          )}
        >
          {enDias(dias)}
          {excede && `: no pueden pasar de ${MAXIMO_DIAS} seguidos`}
        </p>
      )}
    </div>
  )
}
