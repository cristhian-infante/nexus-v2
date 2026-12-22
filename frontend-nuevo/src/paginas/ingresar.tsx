import { getRouteApi } from '@tanstack/react-router'
import { urlApi } from '@/nucleo/api'
import { INICIAR_SESION } from '@/nucleo/sesion'
import { esloganApp, nombreApp } from '@/nucleo/marca'
import { DibujoIngreso } from './dibujo-ingreso'

const ruta = getRouteApi('/ingresar')

/** Al publicar la nueva versión se pone en false: se van la grúa y el aviso, y queda el eslogan */
const EN_OBRA = true

/** Portada de ingreso: el login es con Microsoft, en el servidor. */
export function Ingresar() {
  const { motivo } = ruta.useSearch()
  return <Portada motivo={motivo} enObra={EN_OBRA} />
}

export function Portada({ motivo, enObra }: { motivo?: string; enObra: boolean }) {
  return (
    // Siempre oscura, como el menú lateral: el dibujo está hecho para este fondo
    <main className="grid min-h-dvh place-items-center bg-[#0A1628] px-6 py-8 text-[#EAF3FA] sm:px-10">
      <div className="grid w-full max-w-6xl items-center gap-6 lg:grid-cols-[minmax(0,1fr)_minmax(0,1.15fr)] lg:gap-12">
        <div className="mx-auto w-full max-w-md lg:mx-0">
          <img
            src="/images/marca/logo-horizontal-blanco.png"
            alt={nombreApp()}
            className="h-11 w-auto lg:h-14"
          />
          <h1 className="mt-8 text-3xl font-semibold tracking-tight text-balance sm:text-4xl lg:mt-12 lg:text-5xl">
            {enObra ? 'Estamos construyendo la nueva versión' : 'Todo TI en un solo lugar'}
          </h1>
          <p className="mt-4 text-base text-pretty text-[#A9BED0] lg:text-lg">
            {enObra
              ? 'Ya puedes entrar a probarla. Sumamos módulos poco a poco y tus datos son los mismos de siempre.'
              : esloganApp()}
          </p>
          {motivo && (
            <p
              role="alert"
              className="mt-6 rounded-lg bg-[#4A1B0C] px-4 py-3 text-sm text-pretty text-[#F5C4B3]"
            >
              {motivo}
            </p>
          )}
          <a
            href={urlApi(INICIAR_SESION)}
            className="mt-8 inline-flex h-12 w-full items-center justify-center gap-3 rounded-lg bg-white px-6 font-medium text-[#0A1628] transition-[background-color,scale] hover:bg-[#DDF1F7] focus-visible:outline-2 focus-visible:outline-offset-4 focus-visible:outline-[#5FD0E3] active:scale-[0.98] sm:w-auto"
          >
            <LogoMicrosoft />
            Ingresar con Microsoft
          </a>
          <p className="mt-4 text-sm text-[#A9BED0]">Con tu cuenta de la empresa.</p>
        </div>
        <DibujoIngreso
          enObra={enObra}
          className="-order-1 mx-auto h-auto max-h-[36dvh] w-full lg:order-none lg:max-h-[78dvh]"
        />
      </div>
    </main>
  )
}

function LogoMicrosoft() {
  return (
    <svg viewBox="0 0 18 18" className="size-[18px]" aria-hidden>
      <path fill="#F25022" d="M0 0h8.5v8.5H0z" />
      <path fill="#7FBA00" d="M9.5 0H18v8.5H9.5z" />
      <path fill="#00A4EF" d="M0 9.5h8.5V18H0z" />
      <path fill="#FFB900" d="M9.5 9.5H18V18H9.5z" />
    </svg>
  )
}
