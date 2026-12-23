/** El fondo de todas las pantallas: las ondas en los tonos del logo, que se pierden en la bruma de abajo */
export function Ola({ corta }: { corta: boolean }) {
  return (
    <div
      aria-hidden
      className="pointer-events-none fixed inset-0 -z-10 overflow-hidden bg-background print:hidden"
    >
      <svg
        viewBox="0 0 1440 470"
        preserveAspectRatio="none"
        className={
          corta
            ? 'h-[min(46vh,26rem)] w-full dark:opacity-80 dark:brightness-80'
            : 'h-[min(78vh,45rem)] w-full dark:opacity-80 dark:brightness-80'
        }
      >
        <defs>
          <linearGradient id="ola-fondo" x1="0" y1="0" x2="1" y2=".6">
            <stop stopColor="#0a2c86" />
            <stop offset="1" stopColor="#2f6bff" />
          </linearGradient>
          <linearGradient id="ola-1" x1="0" y1="0" x2="1" y2=".6">
            <stop stopColor="#0b3fc0" />
            <stop offset="1" stopColor="#1c7bff" />
          </linearGradient>
          <linearGradient id="ola-2" x1="0" y1="0" x2="1" y2=".6">
            <stop stopColor="#1c7bff" />
            <stop offset="1" stopColor="#46d2ff" />
          </linearGradient>
          <linearGradient id="ola-3" x1="0" y1="0" x2="1" y2=".6">
            <stop stopColor="#7be6ff" />
            <stop offset="1" stopColor="#1c7bff" />
          </linearGradient>
          <linearGradient id="ola-bruma" x1="0" y1="0" x2="0" y2="1">
            <stop offset=".45" stopColor="#fff" />
            <stop offset="1" stopColor="#000" />
          </linearGradient>
          <mask id="ola-mascara">
            <rect width="1440" height="470" fill="url(#ola-bruma)" />
          </mask>
        </defs>
        <g mask="url(#ola-mascara)">
          <rect width="1440" height="470" fill="url(#ola-fondo)" />
          <path d="M420 470C640 380 700 120 980 70S1320 90 1440 0V470Z" fill="url(#ola-1)" />
          <path
            d="M640 470C800 400 860 210 1080 170S1350 180 1440 80V470Z"
            fill="url(#ola-2)"
            opacity=".85"
          />
          <path
            d="M820 470C930 420 1000 290 1170 262S1380 260 1440 190V470Z"
            fill="url(#ola-3)"
            opacity=".8"
          />
        </g>
      </svg>
    </div>
  )
}
