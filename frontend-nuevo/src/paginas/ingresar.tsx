import { useState } from 'react'
import { getRouteApi } from '@tanstack/react-router'
import { ChevronDown, CirclePlay } from 'lucide-react'
import { urlApi } from '@/nucleo/api'
import { INICIAR_SESION } from '@/nucleo/sesion'
import { nombreApp } from '@/nucleo/marca'
import { conSignificado } from '@/nucleo/significado'
import { cn } from '@/lib/utils'
import { Cintas } from './cintas'
import { COMO_INGRESAR } from './guia/capitulos'
import { VentanaGuia } from './guia/video-guia'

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

/** Siempre oscura: el fondo es una carta de navegación (.ingreso, en index.css) y la tarjeta es vidrio sobre ella */
export function Portada({ motivo }: { motivo?: string }) {
  const [guia, setGuia] = useState(false)
  return (
    <main className="grid min-h-dvh grid-rows-[minmax(0,1fr)_auto] ingreso text-white lg:grid-cols-[minmax(0,1fr)_auto] lg:grid-rows-1">
      <section className="flex min-w-0 flex-col justify-between gap-6 px-6 py-8 lg:gap-10 lg:p-14">
        <img
          src="/images/marca/logo-horizontal-blanco.png"
          alt={nombreApp()}
          className="h-9 w-auto self-start lg:h-12"
        />
        {/* En el celular las cintas van arriba, en lo que deja libre la tarjeta; en la computadora, al lado */}
        <div className="flex min-h-0 flex-1 flex-col justify-end gap-6 lg:flex-row-reverse lg:items-center lg:gap-8">
          {conSignificado() && (
            <div className="relative lugar-cintas min-h-0 flex-1 lg:h-[min(38rem,100%)] lg:min-w-0">
              <Cintas />
            </div>
          )}
          <div className="shrink-0">
            <h1 className="text-[2.35rem] leading-[1.04] font-semibold tracking-tight lg:text-[2.6rem] lg:whitespace-nowrap min-[1400px]:text-5xl 2xl:text-6xl">
              <span className="block">Todo conectado.</span>{' '}
              <span className="block">Todo respaldado.</span>
            </h1>
            <p className="mt-5 hidden max-w-[34ch] text-lg text-pretty text-[#bccfe9] lg:block">
              Equipos, actas, solicitudes y ayuda de TI, con cada entrega firmada y cada cambio
              registrado.
            </p>
          </div>
        </div>
        <ul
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

      <section className="flex flex-col justify-center rounded-t-[1.75rem] border border-white/20 bg-white/10 px-6 pt-8 pb-[max(2rem,env(safe-area-inset-bottom))] shadow-[0_30px_80px_-20px_rgb(3_10_30/0.7),inset_0_1px_0_rgb(255_255_255/0.18)] backdrop-blur-xl backdrop-saturate-150 max-lg:border-x-0 max-lg:border-b-0 lg:mr-14 lg:w-[26rem] lg:self-center lg:rounded-[1.25rem] lg:p-10">
        <h2 className="text-[1.65rem] font-semibold tracking-tight lg:text-3xl">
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
