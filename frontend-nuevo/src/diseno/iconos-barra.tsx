import type { ReactNode } from 'react'

/* Los íconos de la barra de abajo del celular: de línea y, donde se está, rellenos */

interface Props {
  encendido: boolean
}

function Icono({ children }: { children: ReactNode }) {
  return (
    <svg
      viewBox="0 0 24 24"
      className="size-6.5"
      fill="none"
      stroke="currentColor"
      strokeWidth="1.9"
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden
    >
      {children}
    </svg>
  )
}

const relleno = (encendido: boolean) => (encendido ? 'currentColor' : 'none')
/** Lo dibujado sobre el relleno va del color del óvalo que tiene detrás */
const sobre = (encendido: boolean) => (encendido ? 'var(--accent)' : 'currentColor')

export const IconoInicio = ({ encendido }: Props) => (
  <Icono>
    <path
      fill={relleno(encendido)}
      d="M4 10.7a2 2 0 0 1 .74-1.55l6-4.86a2 2 0 0 1 2.52 0l6 4.86A2 2 0 0 1 20 10.7v7.8a2 2 0 0 1-2 2h-2.7v-4.7a1.3 1.3 0 0 0-1.3-1.3h-4a1.3 1.3 0 0 0-1.3 1.3v4.7H6a2 2 0 0 1-2-2z"
    />
  </Icono>
)

export const IconoSoporte = ({ encendido }: Props) => (
  <Icono>
    <path d="M4.4 13.5V12a7.6 7.6 0 0 1 15.2 0v1.5" />
    <rect x="3.4" y="12.8" width="4.2" height="6" rx="1.9" fill={relleno(encendido)} />
    <rect x="16.4" y="12.8" width="4.2" height="6" rx="1.9" fill={relleno(encendido)} />
    <path d="M18.6 18.8a2.4 2.4 0 0 1-2.4 2.2h-2.7" />
  </Icono>
)

export const IconoInventario = ({ encendido }: Props) => (
  <Icono>
    <rect x="4.6" y="4.6" width="14.8" height="10.6" rx="2" fill={relleno(encendido)} />
    <path d="M2.8 18.9h18.4" strokeWidth="2.3" />
  </Icono>
)

export const IconoControl = ({ encendido }: Props) => (
  <Icono>
    <rect x="4.8" y="4.6" width="14.4" height="16.4" rx="2.6" fill={relleno(encendido)} />
    <path d="M9.2 4.6h5.6" stroke={sobre(encendido)} strokeWidth="3.2" />
    <path d="m8.8 13.4 2.3 2.3 4.2-4.5" stroke={sobre(encendido)} strokeWidth="2.1" />
  </Icono>
)

export const IconoGestion = ({ encendido }: Props) => (
  <Icono>
    <path d="M8.4 7.4V6a2.2 2.2 0 0 1 2.2-2.2h2.8A2.2 2.2 0 0 1 15.6 6v1.4" />
    <rect x="3.2" y="7.4" width="17.6" height="12.8" rx="2.6" fill={relleno(encendido)} />
    <path d="M3.6 12.4c5.2 2.2 11.6 2.2 16.8 0M12 13v1.600" stroke={sobre(encendido)} />
  </Icono>
)
