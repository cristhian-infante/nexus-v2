import type { ReactNode, SVGProps } from 'react'

type Punto = [x: number, y: number, z: number]
type Color = string

/** De las medidas de la escena (ancho, fondo, alto) al plano del dibujo, en perspectiva isométrica */
const proyectar = ([x, y, z]: Punto): [number, number] => [(x - y) * 0.866, (x + y) * 0.5 - z]
const comoPuntos = (puntos: Punto[]) =>
  puntos
    .map((p) =>
      proyectar(p)
        .map((n) => n.toFixed(1))
        .join(','),
    )
    .join(' ')

function Plano({ puntos, ...resto }: { puntos: Punto[] } & SVGProps<SVGPolygonElement>) {
  return <polygon points={comoPuntos(puntos)} {...resto} />
}

/** Un bloque: de/a en cada eje, y los colores de arriba, de la izquierda y de la derecha */
function Caja({
  x: [x0, x1],
  y: [y0, y1],
  z: [z0, z1],
  colores: [arriba, izquierda, derecha],
}: {
  x: [number, number]
  y: [number, number]
  z: [number, number]
  colores: [Color, Color, Color]
}) {
  return (
    <>
      <Frente y={y1} x={[x0, x1]} z={[z0, z1]} fill={izquierda} />
      <Plano
        fill={derecha}
        puntos={[
          [x1, y0, z0],
          [x1, y1, z0],
          [x1, y1, z1],
          [x1, y0, z1],
        ]}
      />
      <Plano
        fill={arriba}
        puntos={[
          [x0, y0, z1],
          [x1, y0, z1],
          [x1, y1, z1],
          [x0, y1, z1],
        ]}
      />
    </>
  )
}

/** Un rectángulo que mira al frente: las pantallas y lo que hay en ellas */
function Frente({
  y,
  x: [x0, x1],
  z: [z0, z1],
  ...resto
}: {
  y: number
  x: [number, number]
  z: [number, number]
} & Omit<SVGProps<SVGPolygonElement>, 'x' | 'y' | 'z'>) {
  return (
    <Plano
      puntos={[
        [x0, y, z0],
        [x1, y, z0],
        [x1, y, z1],
        [x0, y, z1],
      ]}
      {...resto}
    />
  )
}

function Linea({
  de,
  a,
  color,
  grosor = 2,
}: {
  de: Punto
  a: Punto
  color: Color
  grosor?: number
}) {
  const [x1, y1] = proyectar(de)
  const [x2, y2] = proyectar(a)
  return (
    <line
      x1={x1}
      y1={y1}
      x2={x2}
      y2={y2}
      stroke={color}
      strokeWidth={grosor}
      strokeLinecap="round"
    />
  )
}

const BLANCO: [Color, Color, Color] = ['#E8F2F8', '#C6D8E4', '#93AFC2']
const GRIS: [Color, Color, Color] = ['#A9C0D0', '#8AA5B8', '#6F8BA0']
const AMBAR: [Color, Color, Color] = ['#FFD27A', '#F2B544', '#C98F2A']
const TURQUESA: [Color, Color, Color] = ['#8BE3F0', '#5FD0E3', '#2FA3B9']

function Piso() {
  const lineas: ReactNode[] = []
  for (let k = 25; k < 200; k += 25) {
    lineas.push(
      <Linea key={`x${k}`} de={[k, 0, 0]} a={[k, 200, 0]} color="#1B4362" grosor={0.7} />,
      <Linea key={`y${k}`} de={[0, k, 0]} a={[200, k, 0]} color="#1B4362" grosor={0.7} />,
    )
  }
  return (
    <>
      <Caja x={[0, 200]} y={[0, 200]} z={[-12, 0]} colores={['#12304A', '#0E2740', '#0B2036']} />
      {lineas}
    </>
  )
}

function Grua() {
  const tramos = Array.from({ length: 10 }, (_, i) => 5 + i * 19)
  const [luzX, luzY] = proyectar([18, 42, 214])
  return (
    <>
      <Caja x={[6, 30]} y={[30, 54]} z={[0, 5]} colores={['#2B6E8C', '#1F5873', '#184860']} />
      {tramos.map((z) => (
        <g key={z}>
          <Linea de={[12, 48, z]} a={[24, 48, z + 19]} color="#F2B544" grosor={1.6} />
          <Linea de={[24, 48, z]} a={[24, 36, z + 19]} color="#C98F2A" grosor={1.6} />
        </g>
      ))}
      <Linea de={[12, 48, 5]} a={[12, 48, 200]} color="#F2B544" grosor={2.6} />
      <Linea de={[24, 48, 5]} a={[24, 48, 200]} color="#F2B544" grosor={2.6} />
      <Linea de={[24, 36, 5]} a={[24, 36, 200]} color="#F2B544" grosor={2.6} />
      {/* El contrapeso y el brazo */}
      <Caja x={[-22, -4]} y={[36, 48]} z={[184, 200]} colores={['#5D7488', '#475C6E', '#3A4C5C']} />
      <Caja x={[-24, 185]} y={[38, 46]} z={[200, 207]} colores={AMBAR} />
      <circle
        cx={luzX}
        cy={luzY}
        r="4"
        fill="#FF6B57"
        className="motion-safe:animate-[ingreso-luz_1.6s_ease-in-out_infinite]"
      />
      {/* La pieza que cuelga y recorre el brazo */}
      <g className="motion-safe:animate-[ingreso-carga_7s_ease-in-out_infinite]">
        <Linea de={[95, 42, 200]} a={[95, 42, 178]} color="#A9BED0" grosor={1.4} />
        <Linea de={[95, 42, 178]} a={[75, 42, 166]} color="#A9BED0" grosor={1.2} />
        <Linea de={[95, 42, 178]} a={[115, 42, 166]} color="#A9BED0" grosor={1.2} />
        <Caja x={[68, 122]} y={[40, 44]} z={[146, 166]} colores={TURQUESA} />
        <Frente y={44} x={[74, 96]} z={[153, 158]} fill="#0E4A5C" />
      </g>
    </>
  )
}

/** El monitor con el sistema en la pantalla; en obra, le falta la última pieza */
function Monitor({ enObra }: { enObra: boolean }) {
  return (
    <>
      <Caja x={[80, 150]} y={[68, 112]} z={[0, 5]} colores={['#D5E4EE', '#A9C0D0', '#8AA5B8']} />
      <Caja x={[106, 124]} y={[82, 92]} z={[5, 34]} colores={GRIS} />
      <Caja x={[45, 185]} y={[80, 90]} z={[30, 132]} colores={BLANCO} />
      <Frente y={90} x={[50, 180]} z={[37, 127]} fill="#0B3A5B" />
      <Frente y={90} x={[50, 180]} z={[117, 127]} fill="#2FA3B9" />
      <Frente y={90} x={[56, 78]} z={[44, 111]} fill="#154F78" />
      {[
        [100, 75],
        [91, 70],
        [82, 74],
        [73, 68],
      ].map(([z, x]) => (
        <Frente key={z} y={90} x={[60, x]} z={[z, z + 4]} fill="#5FD0E3" />
      ))}
      <Frente y={90} x={[85, 114]} z={[82, 111]} fill="#5FD0E3" />
      <Frente y={90} x={[119, 148]} z={[82, 111]} fill="#EAF3FA" />
      {enObra ? (
        <Frente
          y={90}
          x={[153, 175]}
          z={[82, 111]}
          fill="none"
          stroke="#5FD0E3"
          strokeWidth="1.4"
          strokeDasharray="4 3"
        />
      ) : (
        <Frente y={90} x={[153, 175]} z={[82, 111]} fill="#F2B544" />
      )}
      {[
        [70, 170],
        [60, 150],
        [50, 160],
      ].map(([z, x]) => (
        <Frente key={z} y={90} x={[85, x]} z={[z, z + 5]} fill="#3E7EA8" />
      ))}
    </>
  )
}

function Laptop() {
  return (
    <>
      <Caja x={[128, 182]} y={[130, 166]} z={[0, 4]} colores={BLANCO} />
      <Plano
        fill="#7D97AA"
        puntos={[
          [133, 136, 4],
          [177, 136, 4],
          [177, 152, 4],
          [133, 152, 4],
        ]}
      />
      <Caja x={[128, 182]} y={[127, 130]} z={[4, 40]} colores={BLANCO} />
      <Frente y={130} x={[132, 178]} z={[8, 37]} fill="#0B3A5B" />
      <Frente y={130} x={[137, 162]} z={[26, 31]} fill="#5FD0E3" />
      <Frente y={130} x={[137, 172]} z={[17, 21]} fill="#3E7EA8" />
    </>
  )
}

function VallaYCono() {
  const [conoX, conoY] = proyectar([108, 178, 0])
  return (
    <>
      <Caja x={[24, 28]} y={[152, 156]} z={[0, 30]} colores={BLANCO} />
      <Caja x={[78, 82]} y={[152, 156]} z={[0, 30]} colores={BLANCO} />
      <Caja x={[16, 90]} y={[156, 159]} z={[14, 28]} colores={AMBAR} />
      {[22, 38, 54, 70].map((x) => (
        <Plano
          key={x}
          fill="#0A1628"
          puntos={[
            [x, 159, 14],
            [x + 7, 159, 14],
            [x + 13, 159, 28],
            [x + 6, 159, 28],
          ]}
        />
      ))}
      <g transform={`translate(${conoX} ${conoY})`}>
        <ellipse rx="12" ry="6" fill="#C04A2E" />
        <path d="M-8-1L-1.5-27H1.5L8-1Q0 4-8-1Z" fill="#FF6B4A" />
        <path d="M-5.4-11L-3.4-19H3.4L5.4-11Q0-8-5.4-11Z" fill="#fff" />
      </g>
    </>
  )
}

/** El dibujo de la portada: el monitor sobre el que se arma el sistema. Es decorativo: no se anuncia */
export function DibujoIngreso({ enObra, className }: { enObra: boolean; className?: string }) {
  return (
    <svg viewBox="-190 -222 380 440" className={className} aria-hidden>
      <Piso />
      {enObra && <Grua />}
      <Monitor enObra={enObra} />
      <Laptop />
      {enObra && <VallaYCono />}
    </svg>
  )
}
