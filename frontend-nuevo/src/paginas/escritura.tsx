import type { CSSProperties } from 'react'
import { cn } from '@/lib/utils'

export interface Tramo {
  texto: string
  className?: string
}

interface Props {
  tramos: Tramo[]
  /** En milisegundos: cuándo empieza y cuánto tarda cada letra */
  desde: number
  ritmo: number
  /** Al terminar, el cursor parpadea y se va */
  ultimo?: boolean
}

/** Lo que se demora después de cada punto */
const PAUSA = 300

export function duracion(tramos: Tramo[], ritmo: number) {
  return tramos.reduce(
    (total, { texto }) => total + texto.length * ritmo + (texto.split('.').length - 1) * PAUSA,
    0,
  )
}

/**
 * Un texto que se escribe solo, letra por letra (.escritura, en index.css). Ocupa su lugar desde el inicio, así que
 * nada se mueve; quien usa lector de pantalla o pidió menos movimiento lo tiene completo de entrada.
 */
export function Escritura({ tramos, desde, ritmo, ultimo }: Props) {
  let cuando = desde
  return (
    <>
      <span className="sr-only">{tramos.map((t) => t.texto.trim()).join(' ')}</span>
      <span aria-hidden className="escritura">
        {tramos.map(({ texto, className }, t) => (
          <span key={texto} className={className}>
            {[...texto].map((letra, i) => {
              const dura = ritmo + (letra === '.' ? PAUSA : 0)
              const estilo = { '--cuando': `${cuando}ms`, '--dura': `${dura}ms` } as CSSProperties
              cuando += dura
              const esUltima = ultimo && t === tramos.length - 1 && i === texto.length - 1
              return (
                <span key={i} style={estilo} className={cn(esUltima && 'ultima')}>
                  {letra}
                </span>
              )
            })}
          </span>
        ))}
      </span>
    </>
  )
}
