import { useEffect, useRef, useState } from 'react'
import { CircleCheck, Play, X } from 'lucide-react'
import { Button } from '@/components/ui/button'
import { Dialog, DialogContent, DialogDescription, DialogTitle } from '@/components/ui/dialog'
import { nombreApp } from '@/nucleo/marca'
import { conSignificado, SIGNIFICADO } from '@/nucleo/significado'
import { cn } from '@/lib/utils'
import { CAPITULOS, DURACION, minutos } from './capitulos'
import portada from './portada.jpg'
import video from './tutorial.mp4'

/** Lo que dura el aviso para deshacer, en milisegundos */
const AVISO = 8000

const claveDeOculta = (usuario: number) => `guia.oculta.${usuario}`

/** ¿La quitó de su Inicio en este navegador? */
function estaOculta(usuario: number): boolean {
  try {
    return localStorage.getItem(claveDeOculta(usuario)) !== null
  } catch {
    return false
  }
}

function recordarOculta(usuario: number, oculta: boolean) {
  try {
    if (oculta) {
      localStorage.setItem(claveDeOculta(usuario), '1')
    } else {
      localStorage.removeItem(claveDeOculta(usuario))
    }
  } catch {
    // Sin almacenamiento: vuelve a salir la próxima vez que entre
  }
}

/** El video de cómo se usa el sistema en Inicio, para quien no es de TI, hasta que lo oculte. Queda en su menú de perfil */
export function VideoGuia({ usuario }: { usuario: number }) {
  const [abierto, setAbierto] = useState(false)
  const [oculta, setOculta] = useState(() => estaOculta(usuario))
  const [recienOculta, setRecienOculta] = useState(false)
  const [encima, setEncima] = useState(false)

  // El aviso se va solo; con el mouse encima, espera
  useEffect(() => {
    if (!recienOculta || encima) {
      return
    }
    const espera = setTimeout(() => setRecienOculta(false), AVISO)
    return () => clearTimeout(espera)
  }, [recienOculta, encima])

  const ocultar = (si: boolean) => {
    recordarOculta(usuario, si)
    setOculta(si)
    setRecienOculta(si)
    setEncima(false)
  }

  if (oculta) {
    return (
      recienOculta && (
        <div
          role="status"
          onMouseEnter={() => setEncima(true)}
          onMouseLeave={() => setEncima(false)}
          className="hoja flex items-center gap-3 p-3 pl-4 text-sm"
        >
          <CircleCheck className="size-5 shrink-0 text-chart-3" aria-hidden />
          <p className="flex-1 text-pretty">
            Video oculto. Lo encuentras cuando quieras en el menú de tu foto.
          </p>
          <Button variant="secondary" className="rounded-full px-4" onClick={() => ocultar(false)}>
            Deshacer
          </Button>
        </div>
      )
    )
  }
  return (
    <>
      <section
        aria-label={`Cómo se usa ${nombreApp()}`}
        className="hoja flex items-center gap-4 p-3 max-md:gap-3"
      >
        <button
          type="button"
          tabIndex={-1}
          aria-hidden
          onClick={() => setAbierto(true)}
          className="relative aspect-video w-32 shrink-0 cursor-pointer overflow-hidden rounded-2xl"
        >
          <img src={portada} alt="" className="size-full object-cover" />
          <span className="absolute inset-0 grid place-items-center bg-[#081c40]/35">
            <span className="grid size-9 place-items-center rounded-full bg-white text-[#0d2c62]">
              <Play className="ml-0.5 size-4.5 fill-current" />
            </span>
          </span>
        </button>
        <div className="flex min-w-0 flex-1 items-center gap-4 max-md:flex-col max-md:items-start max-md:gap-2">
          <div className="min-w-0 flex-1">
            <h2 className="text-base font-semibold">Cómo se usa {nombreApp()}</h2>
            <p className="text-sm text-pretty text-muted-foreground">
              Video de {Math.round(DURACION / 60)} minutos
              <span className="max-md:hidden">
                : reportar un problema, pedir un equipo, firmar tus actas y más.
              </span>
            </p>
          </div>
          <Button
            variant="secondary"
            className="shrink-0 rounded-full px-4"
            onClick={() => setAbierto(true)}
          >
            Ver video
          </Button>
        </div>
        <Button
          variant="ghost"
          size="icon"
          aria-label="Ocultar el video de mi Inicio"
          title="Ocultar"
          className="shrink-0 text-muted-foreground max-md:size-11 max-md:self-start"
          onClick={() => ocultar(true)}
        >
          <X aria-hidden />
        </Button>
      </section>
      <VentanaGuia abierta={abierto} alCerrar={() => setAbierto(false)} />
    </>
  )
}

/** El video en una ventana, con sus partes. Desde el ingreso empieza en cómo ingresar */
export function VentanaGuia({
  abierta,
  alCerrar,
  desde = 0,
}: {
  abierta: boolean
  alCerrar: () => void
  /** En segundos */
  desde?: number
}) {
  return (
    <Dialog open={abierta} onOpenChange={(abre) => !abre && alCerrar()}>
      <DialogContent className="max-h-[94dvh] gap-4 overflow-y-auto sm:max-w-5xl max-md:p-4">
        <DialogTitle className="pr-8">Cómo se usa {nombreApp()}</DialogTitle>
        <DialogDescription className="sr-only">
          Video con voz y texto en pantalla. Elige una parte para ir directo a ella.
        </DialogDescription>
        <Reproductor desde={desde} />
        {conSignificado() && <Significado />}
      </DialogContent>
    </Dialog>
  )
}

/** Lo que dice cada letra del nombre */
function Significado() {
  return (
    <section aria-labelledby="significado" className="border-t pt-4">
      <h3 id="significado" className="mb-3 text-base font-semibold">
        Qué significa {nombreApp()}
      </h3>
      <dl className="grid gap-x-5 gap-y-3 text-sm sm:grid-cols-2 lg:grid-cols-5">
        {SIGNIFICADO.map(({ antes, letra, despues, frase }) => (
          <div key={letra}>
            <dt className="text-base font-medium">
              {antes}
              <span className="text-xl font-bold text-primary">{letra}</span>
              {despues}
            </dt>
            <dd className="text-pretty text-muted-foreground">{frase}</dd>
          </div>
        ))}
      </dl>
    </section>
  )
}

function Reproductor({ desde }: { desde: number }) {
  const pantalla = useRef<HTMLVideoElement>(null)
  const [segundo, setSegundo] = useState(desde)
  const actual = CAPITULOS.findLastIndex((c) => c.inicio <= segundo + 0.1)

  const irA = (inicio: number) => {
    const v = pantalla.current
    if (!v) return
    v.currentTime = inicio
    setSegundo(inicio)
    void v.play()?.catch(() => undefined)
  }

  return (
    <>
      <video
        ref={pantalla}
        src={desde ? `${video}#t=${desde}` : video}
        poster={portada}
        controls
        autoPlay
        playsInline
        onTimeUpdate={(e) => setSegundo(e.currentTarget.currentTime)}
        className="mx-auto aspect-video w-full max-w-[calc(66dvh*16/9)] rounded-lg bg-[#081c40]"
      />
      <ul aria-label="Partes del video" className="flex flex-wrap gap-1.5">
        {CAPITULOS.map((c, i) => (
          <li key={c.titulo}>
            <button
              type="button"
              aria-current={i === actual ? 'true' : undefined}
              onClick={() => irA(c.inicio)}
              className={cn(
                'flex min-h-9 cursor-pointer items-center gap-2 rounded-full border px-3 text-sm outline-none transition-colors hover:bg-muted focus-visible:ring-2 focus-visible:ring-ring max-md:min-h-11',
                i === actual && 'border-primary bg-accent font-medium text-primary',
              )}
            >
              {c.titulo}
              <span className="text-xs font-normal text-muted-foreground tabular-nums">
                {minutos(c.inicio)}
              </span>
            </button>
          </li>
        ))}
      </ul>
    </>
  )
}
