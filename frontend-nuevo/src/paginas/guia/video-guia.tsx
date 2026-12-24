import { useRef, useState } from 'react'
import { Play } from 'lucide-react'
import { Button } from '@/components/ui/button'
import { Dialog, DialogContent, DialogDescription, DialogTitle } from '@/components/ui/dialog'
import { nombreApp } from '@/nucleo/marca'
import { cn } from '@/lib/utils'
import { CAPITULOS, DURACION, minutos } from './capitulos'
import portada from './portada.jpg'
import video from './tutorial.mp4'

const claveDeVisto = (usuario: number) => `guia.vista.${usuario}`

/** ¿Ya abrió el video en este navegador? Sin almacenamiento, se le sigue mostrando arriba */
export function yaVioLaGuia(usuario: number): boolean {
  try {
    return localStorage.getItem(claveDeVisto(usuario)) !== null
  } catch {
    return false
  }
}

function recordarVista(usuario: number) {
  try {
    localStorage.setItem(claveDeVisto(usuario), '1')
  } catch {
    // Sin almacenamiento: la próxima vez vuelve a salir arriba
  }
}

/** El video de cómo se usa el sistema, fijo en Inicio para quien no es de TI. Se ve aquí mismo, en una ventana */
export function VideoGuia({ usuario }: { usuario: number }) {
  const [abierto, setAbierto] = useState(false)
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
          className="relative aspect-video w-32 shrink-0 cursor-pointer overflow-hidden rounded-lg max-md:w-24"
        >
          <img src={portada} alt="" className="size-full object-cover" />
          <span className="absolute inset-0 grid place-items-center bg-[#081c40]/35">
            <span className="grid size-9 place-items-center rounded-full bg-white text-[#0d2c62]">
              <Play className="ml-0.5 size-4.5 fill-current" />
            </span>
          </span>
        </button>
        <div className="min-w-0 flex-1">
          <h2 className="text-base font-semibold">Cómo se usa {nombreApp()}</h2>
          <p className="text-sm text-pretty text-muted-foreground">
            Video de {Math.round(DURACION / 60)} minutos
            <span className="max-md:hidden">
              : reportar un problema, pedir un equipo, firmar tus actas y más.
            </span>
          </p>
        </div>
        <Button variant="outline" className="shrink-0" onClick={() => setAbierto(true)}>
          Ver video
        </Button>
      </section>
      <Dialog
        open={abierto}
        onOpenChange={(abre) => {
          setAbierto(abre)
          if (!abre) recordarVista(usuario)
        }}
      >
        <DialogContent className="max-h-[94dvh] gap-4 overflow-y-auto sm:max-w-5xl max-md:p-4">
          <DialogTitle className="pr-8">Cómo se usa {nombreApp()}</DialogTitle>
          <DialogDescription className="sr-only">
            Video con voz y texto en pantalla. Elige una parte para ir directo a ella.
          </DialogDescription>
          <Reproductor />
        </DialogContent>
      </Dialog>
    </>
  )
}

function Reproductor() {
  const pantalla = useRef<HTMLVideoElement>(null)
  const [segundo, setSegundo] = useState(0)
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
        src={video}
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
