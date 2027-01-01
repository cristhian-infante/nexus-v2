import { Fragment, useId, type CSSProperties, type PointerEvent } from 'react'
import { cn } from '@/lib/utils'
import { conSignificado, SIGNIFICADO } from '@/nucleo/significado'
import { nombreApp } from '@/nucleo/marca'

interface Props {
  /** Con las cinco palabras debajo del nombre: solo donde se alcanzan a leer */
  conFrase?: boolean
  /** El tamaño se da con el de la letra (`text-[…]`): todo el logo mide en em. El nombre toma el color del texto */
  className?: string
  /** Para lo que cambia de tamaño con la pantalla: la clase del nombre (p. ej. ocultarlo y dejar solo el símbolo) */
  claseNombre?: string
  /** La letra encendida, con su palabra en grande (.logo-vivo, en index.css); -1: ninguna */
  encendida?: number
  /** Con esto las letras responden al puntero o al toque */
  alSenalar?: (letra: number) => void
}

/** El logo: el símbolo OV y el nombre. Es un dibujo (nítido en cualquier tamaño); el original está en docs/marca */
export function Logo({ conFrase, className, claseNombre, encendida = -1, alSenalar }: Props) {
  const frase = conFrase && conSignificado()
  const senalar =
    frase && alSenalar
      ? (e: PointerEvent<HTMLElement>) => {
          const letra = (e.target as Element).closest<HTMLElement>('[data-letra]')?.dataset.letra
          if (letra) alSenalar(Number(letra))
        }
      : undefined

  return (
    <span
      role="img"
      aria-label={nombreApp()}
      onPointerOver={senalar}
      // Con el dedo queda encendida hasta tocar otra
      onPointerLeave={senalar && ((e) => e.pointerType === 'mouse' && alSenalar?.(-1))}
      className={cn(
        'flex w-fit items-center gap-[1.1em] text-base',
        senalar && 'logo-vivo',
        senalar && encendida >= 0 && 'con-letra',
        className,
      )}
    >
      <Simbolo />
      <span className={cn('flex items-center gap-[1.1em]', claseNombre)}>
        <span className="h-[3.9em] w-px bg-linear-to-b from-transparent via-[#38a9ff] to-transparent" />
        <span className="relative">
          <Nombre encendida={frase ? encendida : -1} />
          {frase && (
            <span className="logo-frase mt-[0.9em] block text-[0.635em] leading-normal font-medium tracking-[0.01em] whitespace-nowrap">
              {SIGNIFICADO.map(({ antes, letra, despues }, i) => (
                <Fragment key={letra}>
                  {i > 0 && ' '}
                  <span
                    data-letra={i}
                    className={cn(
                      'inline-block first-letter:uppercase',
                      encendida === i && 'encendida',
                      encendida >= 0 && encendida < i && 'despues',
                    )}
                    style={{ '--ancho': `${ANCHO_PALABRA[encendida] ?? 0}em` } as CSSProperties}
                  >
                    {(antes + letra + despues).toLowerCase()}
                    <span className="text-[#22c8ff]">.</span>
                  </span>
                </Fragment>
              ))}
            </span>
          )}
        </span>
      </span>
    </span>
  )
}

/** Cuánto se corren las palabras siguientes cuando una se agranda al doble: lo que ella mide, en em */
const ANCHO_PALABRA = [3.17, 4.2, 5.71, 4.84, 4.73]

function Simbolo() {
  const id = useId()
  return (
    <svg viewBox="20 20 1610 890" className="h-[4em] w-[7.24em] shrink-0" aria-hidden>
      <defs>
        <linearGradient
          id={`${id}ovA`}
          gradientUnits="userSpaceOnUse"
          x1="560"
          y1="86"
          x2="1060"
          y2="860"
        >
          <stop offset="0" stopColor="#74ecfb" />
          <stop offset="0.3" stopColor="#22d3ff" />
          <stop offset="0.62" stopColor="#0a8dff" />
          <stop offset="0.86" stopColor="#0062ff" />
          <stop offset="1" stopColor="#0a78ff" />
        </linearGradient>
        <linearGradient
          id={`${id}ovB`}
          gradientUnits="userSpaceOnUse"
          x1="0"
          y1="192"
          x2="0"
          y2="888"
        >
          <stop offset="0" stopColor="#001a94" />
          <stop offset="0.16" stopColor="#0034d6" />
          <stop offset="0.34" stopColor="#0066ff" />
          <stop offset="0.58" stopColor="#00a8ff" />
          <stop offset="0.8" stopColor="#22d8ff" />
          <stop offset="1" stopColor="#3fe4fb" />
        </linearGradient>
        <linearGradient
          id={`${id}ovC`}
          gradientUnits="userSpaceOnUse"
          x1="262"
          y1="0"
          x2="893"
          y2="0"
        >
          <stop offset="0" stopColor="#00147c" />
          <stop offset="0.24" stopColor="#0044e0" />
          <stop offset="0.55" stopColor="#008cff" />
          <stop offset="0.8" stopColor="#0070ff" />
          <stop offset="1" stopColor="#0034cc" />
        </linearGradient>
        <linearGradient
          id={`${id}ovD`}
          gradientUnits="userSpaceOnUse"
          x1="1500"
          y1="42"
          x2="1100"
          y2="560"
        >
          <stop offset="0" stopColor="#5fe6fb" />
          <stop offset="0.5" stopColor="#14c0ff" />
          <stop offset="1" stopColor="#0a86ff" />
        </linearGradient>
        <linearGradient
          id={`${id}ovE`}
          gradientUnits="userSpaceOnUse"
          x1="1440"
          y1="300"
          x2="1060"
          y2="860"
        >
          <stop offset="0" stopColor="#0a86ff" />
          <stop offset="0.35" stopColor="#0068ff" />
          <stop offset="1" stopColor="#12a6ff" />
        </linearGradient>
      </defs>
      <path
        fill={`url(#${id}ovB)`}
        d="M650 330L612 265C470 258 262 350 262 566C262 740 400 868 640 868C590 882 540 888 480 888C235 888 58 745 50 575C62 350 230 190 430 190C540 190 600 240 650 330Z"
      />
      <path
        fill={`url(#${id}ovC)`}
        d="M800 600L893 730C800 816 690 872 590 872C390 872 262 740 262 566C262 548 264 534 268 520C280 640 390 720 530 720C640 720 735 670 800 600Z"
      />
      <path
        fill={`url(#${id}ovA)`}
        d="M50 575C30 310 235 86 545 86C665 86 745 118 806 200L1110 618Q1128 640 1147 622L1462 272L1118 842Q1070 898 1034 846L652 312C590 226 530 192 430 192C230 192 62 350 50 575Z"
      />
      <path
        fill={`url(#${id}ovE)`}
        d="M1147 622L1462 272L1118 842Q1070 898 1034 846C1048 760 1080 690 1147 622Z"
      />
      <path
        fill={`url(#${id}ovD)`}
        d="M1028 432L1318 98Q1366 42 1432 42H1604L1138 548Q1125 562 1112 547Z"
      />
    </svg>
  )
}

/** El espacio de cada letra, que es donde responde al puntero, y su trazo. La X va aparte: tiene dos colores */
const LETRAS = [
  {
    desde: 0,
    hasta: 328,
    trazo:
      'M116 18H216C284 18 312 52 312 111.500S284 205 216 205H116C48 205 20 171 20 111.500S48 18 116 18ZM122 59C84 59 70 78 70 111.500S84 164 122 164H210C248 164 262 145 262 111.500S248 59 210 59Z',
  },
  {
    desde: 328,
    hasta: 595,
    trazo:
      'M343 22H520C568 22 592 44 592 82C592 119 566 140 512 140L592 204H524L410 107H506C529 107 541 99 541 83S529 59 506 59H390V204H343Z',
  },
  { desde: 595, hasta: 905, trazo: 'M598 20H655L742 155L833 20H891L768 204H716Z' },
  {
    desde: 905,
    hasta: 1130,
    trazo:
      'M925 22H1118V59H960V93H1104L1082 128H960V163H1118V204H925Q914 204 914 193V33Q914 22 925 22Z',
  },
]

function Nombre({ encendida }: { encendida: number }) {
  const id = useId()
  const clase = (i: number) => cn('logo-letra', encendida === i && 'encendida')
  return (
    <svg
      viewBox="18 14 1422 194"
      className="block h-[2.013em] w-[14.75em] overflow-visible"
      aria-hidden
    >
      <defs>
        <linearGradient
          id={`${id}xA`}
          gradientUnits="userSpaceOnUse"
          x1="1146"
          y1="20"
          x2="1400"
          y2="206"
        >
          <stop offset="0" stopColor="#22cbff" />
          <stop offset="0.5" stopColor="#0e97ff" />
          <stop offset="1" stopColor="#0a80ff" />
        </linearGradient>
        <linearGradient
          id={`${id}xB`}
          gradientUnits="userSpaceOnUse"
          x1="1430"
          y1="16"
          x2="1150"
          y2="206"
        >
          <stop offset="0" stopColor="#3fdcff" />
          <stop offset="0.55" stopColor="#0a8cff" />
          <stop offset="1" stopColor="#22c0ff" />
        </linearGradient>
      </defs>
      {LETRAS.map(({ desde, hasta, trazo }, i) => (
        <g key={desde} data-letra={i} className={clase(i)}>
          <rect x={desde} y="-30" width={hasta - desde} height="270" fill="transparent" />
          <path fill="currentColor" fillRule="evenodd" d={trazo} />
        </g>
      ))}
      <g data-letra="4" className={clase(4)}>
        <rect x="1130" y="-30" width="330" height="270" fill="transparent" />
        <path fill={`url(#${id}xA)`} d="M1146 20H1224L1437 206H1360Z" />
        <path fill={`url(#${id}xB)`} d="M1386 16H1437L1212 206H1142L1352 28Q1367 16 1386 16Z" />
      </g>
    </svg>
  )
}
