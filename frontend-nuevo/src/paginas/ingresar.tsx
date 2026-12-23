import { getRouteApi } from '@tanstack/react-router'
import { ChevronDown } from 'lucide-react'
import { urlApi } from '@/nucleo/api'
import { INICIAR_SESION } from '@/nucleo/sesion'
import { nombreApp } from '@/nucleo/marca'
import { cn } from '@/lib/utils'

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

/** El fondo es una carta de navegación: las líneas de profundidad del mar (public/images/ingreso/carta.svg) */
export function Portada({ motivo }: { motivo?: string }) {
  return (
    <main className="grid min-h-dvh grid-rows-[minmax(0,1fr)_auto] bg-[#081f45] bg-[url(/images/ingreso/carta.svg)] bg-cover text-white lg:grid-cols-[minmax(0,1fr)_auto] lg:grid-rows-1 dark:bg-[#0a1530]">
      <section className="flex min-w-0 flex-col justify-between gap-10 px-6 py-8 lg:p-14">
        <img
          src="/images/marca/logo-horizontal-blanco.png"
          alt={nombreApp()}
          className="h-9 w-auto self-start lg:h-12"
        />
        <div>
          <h1 className="max-w-[11ch] text-[2.35rem] leading-[1.04] font-semibold tracking-tight text-balance lg:text-6xl xl:text-7xl">
            Todo TI en un solo lugar
          </h1>
          <p className="mt-5 hidden max-w-[44ch] text-lg text-pretty text-[#bccfe9] lg:block">
            Tus equipos, tus actas y la ayuda que necesitas de TI, para las empresas del grupo.
          </p>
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

      <section className="flex flex-col justify-center rounded-t-[1.75rem] bg-card px-6 pt-8 pb-[max(2rem,env(safe-area-inset-bottom))] text-card-foreground shadow-[0_30px_80px_-20px_rgb(3_10_30/0.55)] lg:mr-14 lg:w-[26rem] lg:self-center lg:rounded-[1.25rem] lg:p-10">
        <h2 className="text-[1.65rem] font-semibold tracking-tight lg:text-3xl">
          {saludo(new Date().getHours())}
        </h2>
        <p className="mt-2 text-base text-pretty text-muted-foreground">
          Ingresa con la misma cuenta de tu correo de la empresa.
        </p>
        {motivo && (
          <p
            role="alert"
            className="mt-6 rounded-xl bg-destructive/10 px-4 py-3.5 text-[0.95rem] text-pretty text-destructive"
          >
            {motivo}
          </p>
        )}
        <a
          href={urlApi(INICIAR_SESION)}
          className={cn(
            'flex h-14 items-center rounded-[0.85rem] bg-[#0b55c4] p-1.5 text-[1.06rem] font-semibold text-white transition-[background-color,scale] hover:bg-[#0a4bae] focus-visible:outline-2 focus-visible:outline-offset-3 focus-visible:outline-ring active:scale-[0.985]',
            motivo ? 'mt-4' : 'mt-7',
          )}
        >
          <span className="grid h-full w-11 place-items-center rounded-lg bg-white">
            <LogoMicrosoft />
          </span>
          <span className="flex-1 pr-11 text-center">Ingresar con Microsoft</span>
        </a>
        <details className="group mt-6 border-t pt-3">
          <summary className="flex min-h-11 cursor-pointer list-none items-center justify-between rounded-md font-medium focus-visible:outline-2 focus-visible:outline-ring [&::-webkit-details-marker]:hidden">
            ¿No puedes ingresar?
            <ChevronDown
              aria-hidden
              className="size-5 text-muted-foreground transition-[rotate] group-open:rotate-180"
            />
          </summary>
          <dl className="mt-1 grid gap-3.5 text-[0.95rem]">
            {AYUDA.map(({ duda, respuesta }) => (
              <div key={duda}>
                <dt className="font-medium">{duda}</dt>
                <dd className="text-muted-foreground">{respuesta}</dd>
              </div>
            ))}
          </dl>
        </details>
      </section>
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
