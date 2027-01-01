import { useEffect, useRef, useState, type PointerEvent } from 'react'
import { getRouteApi } from '@tanstack/react-router'
import { ChevronDown, CirclePlay } from 'lucide-react'
import { urlApi } from '@/nucleo/api'
import { descripcionApp, esloganApp } from '@/nucleo/marca'
import { INICIAR_SESION } from '@/nucleo/sesion'
import { Logo } from '@/diseno/logo'
import { cn } from '@/lib/utils'
import { COMO_INGRESAR } from './guia/capitulos'
import { duracion, Escritura, type Tramo } from './escritura'
import { VentanaGuia } from './guia/video-guia'
import { encenderNucleo } from './nucleo'

const ruta = getRouteApi('/ingresar')

/** Las empresas del grupo, en el orden en que se leen. Los más detallados van más grandes para que se entiendan */
const EMPRESAS = [
  { nombre: 'Oceano Fishing Services', logo: 'oceanofishing.png' },
  { nombre: 'Oceano Seafood', logo: 'osf.svg' },
  { nombre: 'Pesquera Altair', logo: 'pesquera_altair.png' },
  { nombre: 'Bluefish', logo: 'BLUEFISH-logo.png' },
  { nombre: 'Port Logistics', logo: 'plx.png' },
  { nombre: 'Oceano Corp', logo: 'oceanocorp.png' },
  { nombre: 'Las Colinas del Chipe', logo: 'colinas_del_chipe.png', className: 'h-12 max-w-36' },
]

const AYUDA = [
  {
    duda: 'Olvidé mi contraseña',
    respuesta: 'Es la misma de tu correo. TI te ayuda a cambiarla.',
  },
  {
    duda: 'Dice que no tengo acceso',
    respuesta: 'Tu cuenta aún no está activa aquí. Avisa a TI.',
  },
]

export function saludo(hora: number) {
  if (hora < 12) {
    return 'Buenos días'
  }
  return hora < 19 ? 'Buenas tardes' : 'Buenas noches'
}

/** Portada de ingreso: el login es con Microsoft, en el servidor. */
export function Ingresar() {
  const { motivo } = ruta.useSearch()
  return <Portada motivo={motivo} />
}

/** El eslogan, una frase por línea y con su última palabra en celeste */
function enLineas(eslogan: string): Tramo[] {
  const frases = (eslogan.match(/[^.]+\.*/g) ?? [eslogan]).map((f) => f.trim()).filter(Boolean)
  const ultima = frases.pop() ?? ''
  const corte = ultima.lastIndexOf(' ') + 1
  return [
    ...frases.map((texto) => ({ texto, className: 'block' })),
    ...(corte ? [{ texto: ultima.slice(0, corte) }] : []),
    { texto: ultima.slice(corte), className: 'text-[#3fd0ff]' },
  ]
}

/** En milisegundos: primero se escribe el título, luego la descripción y al final se presentan las letras del logo */
const INICIO = 500
/** En el celular, cuando el núcleo ya salió del centro */
const INICIO_CON_ARRANQUE = 1750
const RITMO_TITULO = 58
const RITMO_DESCRIPCION = 13
const POR_LETRA = 620

/** La letra encendida del logo: se presentan una vez, una por una, y después siguen al puntero */
function useLetras(inicio: number) {
  const [letra, setLetra] = useState(-1)
  const presentacion = useRef<number[]>([])

  const detener = () => presentacion.current.forEach(clearTimeout)
  useEffect(() => {
    if (matchMedia('(prefers-reduced-motion: reduce)').matches) return
    presentacion.current = [0, 1, 2, 3, 4, -1].map((l, i) =>
      window.setTimeout(() => setLetra(l), inicio + i * POR_LETRA),
    )
    return detener
  }, [inicio])

  const senalar = (l: number) => {
    detener()
    setLetra(l)
  }
  return { letra, senalar }
}

/** La luz de la tarjeta sigue al puntero (.tarjeta-ingreso, en index.css) */
function iluminar(e: PointerEvent<HTMLElement>) {
  const caja = e.currentTarget.getBoundingClientRect()
  e.currentTarget.style.setProperty('--luz-x', `${e.clientX - caja.left}px`)
  e.currentTarget.style.setProperty('--luz-y', `${e.clientY - caja.top}px`)
}

/** Siempre oscura: detrás va el núcleo (nucleo.ts), que se acomoda entre el título y la tarjeta de vidrio */
export function Portada({ motivo }: { motivo?: string }) {
  const [guia, setGuia] = useState(false)
  // En el celular el símbolo nace en el centro y todo entra después; con un aviso que leer, se muestra de una vez
  const [conArranque] = useState(() => !motivo && matchMedia('(width < 64rem)').matches)
  const inicio = conArranque ? INICIO_CON_ARRANQUE : INICIO
  const titular = enLineas(esloganApp())
  const descripcion = [{ texto: descripcionApp() }]
  const trasTitular = inicio + duracion(titular, RITMO_TITULO)
  const { letra, senalar } = useLetras(trasTitular + duracion(descripcion, RITMO_DESCRIPCION))
  const fondo = useRef<HTMLCanvasElement>(null)
  const nucleo = useRef<HTMLCanvasElement>(null)
  const logo = useRef<HTMLDivElement>(null)
  const titulo = useRef<HTMLHeadingElement>(null)
  const textos = useRef<HTMLDivElement>(null)
  const empresas = useRef<HTMLUListElement>(null)
  const tarjeta = useRef<HTMLElement>(null)

  useEffect(
    () =>
      encenderNucleo(
        fondo.current!,
        nucleo.current!,
        {
          logo: logo.current!,
          titulo: titulo.current!,
          textos: textos.current!,
          empresas: empresas.current!,
          tarjeta: tarjeta.current!,
        },
        conArranque,
      ),
    [conArranque],
  )

  return (
    <main
      data-arranque={conArranque || undefined}
      className="relative isolate grid min-h-dvh grid-rows-[minmax(0,1fr)_auto] overflow-hidden ingreso text-white lg:grid-cols-[minmax(0,1fr)_auto] lg:grid-rows-1"
    >
      <canvas ref={fondo} aria-hidden className="ingreso-fondo absolute inset-0 -z-10 size-full" />
      <canvas ref={nucleo} aria-hidden className="absolute inset-0 -z-10 size-full" />
      <section className="flex min-w-0 flex-col justify-between gap-6 px-6 pt-7 pb-5 lg:gap-10 lg:py-12 lg:pr-0 lg:pl-14">
        <div ref={logo} className="ingreso-logo self-start">
          <Logo
            conFrase
            encendida={letra}
            alSenalar={senalar}
            className="text-[0.64rem] lg:text-[1.15rem]"
          />
        </div>
        {/* En el celular el núcleo queda en lo que hay entre el logo y el título: necesita ese aire */}
        <div ref={textos} className="mt-24 lg:mt-0">
          <h1
            ref={titulo}
            className="w-fit text-[min(2rem,8.4vw)] leading-[1.06] font-[750] tracking-[-0.022em] [font-stretch:122%] lg:text-[clamp(2.2rem,3.15vw,3.6rem)]"
          >
            <Escritura tramos={titular} desde={inicio} ritmo={RITMO_TITULO} />
          </h1>
          <p className="mt-5 hidden max-w-[31ch] text-lg text-pretty text-[#c3d6f3] lg:block">
            <Escritura tramos={descripcion} desde={trasTitular} ritmo={RITMO_DESCRIPCION} ultimo />
          </p>
        </div>
        <ul
          ref={empresas}
          aria-label="Empresas del grupo"
          className="hidden flex-wrap items-center gap-x-6 gap-y-4 max-[1360px]:max-w-lg lg:flex"
        >
          {EMPRESAS.map(({ nombre, logo, className }) => (
            <li key={nombre}>
              <img
                src={`/images/logos/${logo}`}
                alt={nombre}
                className={cn(
                  'h-8 max-w-30 object-contain opacity-80 brightness-0 invert',
                  className,
                )}
              />
            </li>
          ))}
        </ul>
      </section>

      <section
        ref={tarjeta}
        onPointerMove={iluminar}
        className="tarjeta-ingreso relative flex flex-col justify-center rounded-t-[1.75rem] border border-white/20 bg-white/10 px-6 pt-8 pb-[max(2rem,env(safe-area-inset-bottom))] shadow-[0_30px_80px_-20px_rgb(3_10_30/0.7),inset_0_1px_0_rgb(255_255_255/0.18)] backdrop-blur-xl backdrop-saturate-150 max-lg:border-x-0 max-lg:border-b-0 lg:mr-14 lg:w-[26rem] lg:self-center lg:rounded-[1.25rem] lg:p-10"
      >
        <h2 className="text-[1.65rem] font-bold tracking-tight [font-stretch:122%] lg:text-[1.8rem]">
          {saludo(new Date().getHours())}
        </h2>
        <p className="mt-2 text-base text-pretty text-[#d3e0f3]">
          Ingresa con la misma cuenta de tu correo de la empresa.
        </p>
        {motivo && (
          <p
            role="alert"
            className="mt-6 rounded-xl border border-[#ffb4ab]/40 bg-[#5c1712]/80 px-4 py-3.5 text-[0.95rem] text-pretty text-[#ffe1dd]"
          >
            {motivo}
          </p>
        )}
        <a
          href={urlApi(INICIAR_SESION)}
          className={cn(
            'flex h-14 items-center justify-center gap-3 rounded-[0.85rem] bg-white px-4 text-[1.06rem] font-semibold text-[#0d2347] transition-[background-color,scale] hover:bg-[#e3eefc] focus-visible:outline-2 focus-visible:outline-offset-3 focus-visible:outline-white active:scale-[0.985]',
            motivo ? 'mt-4' : 'mt-7',
          )}
        >
          <LogoMicrosoft />
          Ingresar con Microsoft
        </a>
        <button
          type="button"
          onClick={() => setGuia(true)}
          className="mt-3 flex min-h-11 cursor-pointer items-center justify-center gap-2 rounded-md font-medium text-[#d3e0f3] transition-colors hover:text-white focus-visible:outline-2 focus-visible:outline-white"
        >
          <CirclePlay className="size-5" aria-hidden />
          ¿Primera vez? Mira cómo se usa
        </button>
        <details className="group mt-3 border-t border-white/20 pt-3">
          <summary className="flex min-h-11 cursor-pointer list-none items-center justify-between rounded-md font-medium focus-visible:outline-2 focus-visible:outline-white [&::-webkit-details-marker]:hidden">
            ¿No puedes ingresar?
            <ChevronDown
              aria-hidden
              className="size-5 text-[#d3e0f3] transition-[rotate] group-open:rotate-180"
            />
          </summary>
          <dl className="mt-1 grid gap-3.5 text-[0.95rem]">
            {AYUDA.map(({ duda, respuesta }) => (
              <div key={duda}>
                <dt className="font-medium">{duda}</dt>
                <dd className="text-[#d3e0f3]">{respuesta}</dd>
              </div>
            ))}
          </dl>
        </details>
      </section>
      <VentanaGuia abierta={guia} alCerrar={() => setGuia(false)} desde={COMO_INGRESAR} />
    </main>
  )
}

function LogoMicrosoft() {
  return (
    <svg viewBox="0 0 18 18" className="size-[19px]" aria-hidden>
      <path fill="#F25022" d="M0 0h8.5v8.5H0z" />
      <path fill="#7FBA00" d="M9.5 0H18v8.5H9.5z" />
      <path fill="#00A4EF" d="M0 9.5h8.5V18H0z" />
      <path fill="#FFB900" d="M9.5 9.5H18V18H9.5z" />
    </svg>
  )
}
