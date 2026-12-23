import { cn } from '@/lib/utils'

/** Un tramo del anillo: algo que toca hacer hoy, o que ya se cerró */
export interface Tramo {
  clave: string
  titulo: string
  tono: 'urgente' | 'atencion' | 'normal' | 'cerrado'
}

/** Rojo lo urgente, ámbar lo que espera, gris azulado lo que va en su curso y azul lo cerrado */
const TRAZO: Record<Tramo['tono'], string> = {
  urgente: 'stroke-anillo-urgente',
  atencion: 'stroke-anillo-espera',
  normal: 'stroke-anillo-curso',
  cerrado: 'stroke-anillo-cerrado',
}
export const FONDO: Record<Tramo['tono'], string> = {
  urgente: 'bg-anillo-urgente',
  atencion: 'bg-anillo-espera',
  normal: 'bg-anillo-curso',
  cerrado: 'bg-anillo-cerrado',
}

/**
 * El anillo del logo hecho día: un tramo por cada cosa. Cuando no queda nada por cerrar se une y deja ver el símbolo.
 * Es un dibujo de apoyo: la lista de al lado dice lo mismo con texto, así que el lector de pantalla lo omite.
 */
export function Anillo({
  tramos,
  separacion = 7,
  activo,
  alMarcar,
  alElegir,
  className,
}: {
  tramos: Tramo[]
  /** Grados entre tramos */
  separacion?: number
  activo?: string | null
  alMarcar?: (clave: string | null) => void
  alElegir?: (clave: string) => void
  className?: string
}) {
  const completo = tramos.every((t) => t.tono === 'cerrado')
  const lista: Tramo[] = tramos.length
    ? tramos
    : [{ clave: 'nada', titulo: '', tono: 'cerrado' as const }]
  const paso = 360 / lista.length
  const hueco = completo || lista.length === 1 ? 0 : separacion
  return (
    <svg viewBox="0 0 320 320" className={cn('-rotate-90', className)} aria-hidden>
      {lista.map((t, i) => (
        <circle
          key={t.clave}
          cx="160"
          cy="160"
          r="127"
          pathLength="360"
          fill="none"
          strokeWidth={activo === t.clave ? 64 : 56}
          strokeDasharray={`${paso - hueco} ${360 - paso + hueco}`}
          strokeDashoffset={-(i * paso + hueco / 2)}
          className={cn(
            'transition-[stroke,stroke-width,stroke-dasharray] duration-500 ease-out motion-reduce:transition-none',
            TRAZO[t.tono],
            alElegir && t.tono !== 'cerrado' && 'cursor-pointer',
          )}
          onPointerEnter={alMarcar && (() => alMarcar(t.clave))}
          onPointerLeave={alMarcar && (() => alMarcar(null))}
          onClick={alElegir && t.tono !== 'cerrado' ? () => alElegir(t.clave) : undefined}
        />
      ))}
    </svg>
  )
}
