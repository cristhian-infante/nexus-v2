import type { CSSProperties } from 'react'
import { SIGNIFICADO } from '@/nucleo/significado'
import { cn } from '@/lib/utils'

/** Las letras del logo, dibujadas en una caja de 244 de alto, y lo que mide de largo el resto de su palabra */
const LETRAS: Record<string, { ancho: number; trazo: string; palabra: number }> = {
  O: {
    ancho: 268,
    trazo: 'M134 -5a134 127 0 1 0 .1 0zM134 45a77 77 0 1 1-.1 0z',
    palabra: 94,
  },
  R: {
    ancho: 239,
    trazo:
      'M4 0H148C202 0 231 40 231 84C231 118 208 146 175 157L239 244H175L113 162H56V244H0V146Q0 115 31 115H140C162 115 174 100 174 82S162 49 140 49H4Q0 49 0 45V4Q0 0 4 0z',
    palabra: 141,
  },
  V: { ancho: 283, trazo: 'M0 0H63L142 180L221 0H283L172 244H114z', palabra: 214 },
  E: { ancho: 206, trazo: 'M0 0H204V49H55V96H185V142H55V195H206V244H0z', palabra: 172 },
  X: {
    ancho: 258,
    trazo: 'M3 0H70L130 82L190 0H258L165 122L258 244H193L130 162L66 244H0L93 122z',
    palabra: 63,
  },
}
/** De cada cinta: dónde empieza, dónde termina y el color de su texto */
const COLORES = [
  ['#0a35b8', '#2a86ea', '#fff'],
  ['#1795e6', '#7fd2ff', '#0b1f4f'],
  ['#ff9f1a', '#ffd06b', '#0b1f4f'],
  ['#ff6547', '#ffa58c', '#0b1f4f'],
  ['#1fbf7e', '#7eeab8', '#0b1f4f'],
]
const ALTO_LETRA = 90
const ESCALA = ALTO_LETRA / 244
/** La columna blanca de la que salen las cintas */
const IZQUIERDA = 136
const DERECHA = 260
const CENTRO = (IZQUIERDA + DERECHA) / 2
const FILA = 126
const ALTO_CINTA = 94
/** "cone", lo único que va a la izquierda */
const ANTES = 98

/**
 * Qué significa ORVEX: las letras en una columna y, de cada una, la cinta que se desenrolla con el resto de su palabra.
 * El movimiento (.cintas, en index.css) ocurre una sola vez; quien pidió menos movimiento las ve ya desplegadas.
 */
export function Cintas({ className }: { className?: string }) {
  return (
    <svg
      viewBox="-14 0 544 630"
      role="img"
      aria-label={SIGNIFICADO.map((s, i) => {
        const palabra = s.antes + s.letra.toLowerCase() + s.despues
        return i ? palabra : palabra[0].toUpperCase() + palabra.slice(1)
      }).join(', ')}
      className={cn('cintas', className)}
    >
      <defs>
        <linearGradient id="cintas-letra" x1="0" y1="1" x2=".9" y2="0">
          <stop stopColor="#0a35b8" />
          <stop offset=".55" stopColor="#1473dc" />
          <stop offset="1" stopColor="#4fbdf6" />
        </linearGradient>
        <linearGradient id="cintas-sombra">
          <stop stopColor="#04143f" stopOpacity=".4" />
          <stop offset="1" stopColor="#04143f" stopOpacity="0" />
        </linearGradient>
        <linearGradient id="cintas-rollo">
          <stop stopColor="#000" stopOpacity=".28" />
          <stop offset=".45" stopColor="#fff" stopOpacity=".75" />
          <stop offset="1" stopColor="#000" stopOpacity=".22" />
        </linearGradient>
        {COLORES.map(([desde, hasta], i) => (
          <linearGradient key={desde} id={`cintas-${i}`}>
            <stop stopColor={desde} />
            <stop offset="1" stopColor={hasta} />
          </linearGradient>
        ))}
        <linearGradient id="cintas-antes" x1="1" x2="0">
          <stop stopColor={COLORES[4][0]} />
          <stop offset="1" stopColor={COLORES[4][1]} />
        </linearGradient>
      </defs>
      {SIGNIFICADO.map(({ antes, letra, despues }, i) => {
        const y = i * FILA + 16
        const texto = i * FILA + 94
        const fin = DERECHA + LETRAS[letra].palabra + 22
        const inicio = IZQUIERDA - ANTES - 22
        const [color, , tinta] = COLORES[i]
        return (
          <g key={letra} style={{ '--i': i, '--w': `${fin + 30 - DERECHA}px` } as CSSProperties}>
            <g className="cinta">
              <path
                d={`M${DERECHA - 14} ${y}H${fin + 30}L${fin} ${y + ALTO_CINTA}H${DERECHA - 14}z`}
                fill={`url(#cintas-${i})`}
              />
              <rect x={DERECHA} y={y} width="18" height={ALTO_CINTA} fill="url(#cintas-sombra)" />
              <text x={DERECHA + 10} y={texto} fill={tinta}>
                {despues}
              </text>
            </g>
            {[color, 'url(#cintas-rollo)'].map((relleno) => (
              <rect
                key={relleno}
                className="rollo"
                x={DERECHA - 9}
                y={y - 4}
                width="18"
                height={ALTO_CINTA + 8}
                rx="9"
                fill={relleno}
              />
            ))}
            {antes && (
              <g className="cinta-antes">
                <path
                  d={`M${IZQUIERDA + 14} ${y}H${inicio}L${inicio - 26} ${y + ALTO_CINTA}H${IZQUIERDA + 14}z`}
                  fill="url(#cintas-antes)"
                />
                <rect
                  x={IZQUIERDA - 18}
                  y={y}
                  width="18"
                  height={ALTO_CINTA}
                  fill="url(#cintas-sombra)"
                  transform={`rotate(180 ${IZQUIERDA - 9} ${y + ALTO_CINTA / 2})`}
                />
                <text x={IZQUIERDA - 10} y={texto} textAnchor="end" fill={tinta}>
                  {antes}
                </text>
              </g>
            )}
          </g>
        )
      })}
      <rect
        className="columna"
        x={IZQUIERDA}
        y="0"
        width={DERECHA - IZQUIERDA}
        height="630"
        rx="16"
        fill="#fff"
      />
      {SIGNIFICADO.map(({ letra }, i) => (
        <g key={letra} style={{ '--i': i } as CSSProperties}>
          <g
            transform={`translate(${CENTRO - (LETRAS[letra].ancho * ESCALA) / 2} ${i * FILA + 18}) scale(${ESCALA})`}
          >
            <path
              className="letra"
              fillRule="evenodd"
              d={LETRAS[letra].trazo}
              fill="url(#cintas-letra)"
            />
          </g>
        </g>
      ))}
    </svg>
  )
}
