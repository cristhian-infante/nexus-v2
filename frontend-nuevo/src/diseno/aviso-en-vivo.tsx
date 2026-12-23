import { useEffect, useState } from 'react'
import { useRouter } from '@tanstack/react-router'
import { BellRing, X } from 'lucide-react'
import {
  rutaDeAviso,
  useAbrirAviso,
  useAvisos,
  useAvisosEnVivo,
  yaLoVe,
  type AvisoEnVivo as Aviso,
} from '@/nucleo/avisos'

const VISIBLE_MS = 9_000

/** El aviso que acaba de llegar, bajo la barra (en el celular, sobre el menú). Se va solo y queda en Avisos; con el cursor encima, espera. */
export function AvisoEnVivo() {
  const router = useRouter()
  const abrir = useAbrirAviso()
  const { avisos } = useAvisos()
  const [aviso, setAviso] = useState<Aviso | null>(null)
  const [encima, setEncima] = useState(false)

  useAvisosEnVivo((nuevo) => {
    const ruta = rutaDeAviso(nuevo.url)
    if (!ruta || !yaLoVe(ruta, router.state.location)) setAviso(nuevo)
  })
  useEffect(() => {
    if (!aviso || encima) return
    const espera = setTimeout(() => setAviso(null), VISIBLE_MS)
    return () => clearTimeout(espera)
  }, [aviso, encima])

  return (
    <div
      role="status"
      className="pointer-events-none fixed inset-x-2.5 bottom-[calc(5.5rem+env(safe-area-inset-bottom))] z-50 flex justify-center md:inset-x-6 md:top-22 md:bottom-auto md:justify-end"
    >
      {aviso && (
        <div
          key={aviso.titulo + aviso.mensaje}
          onPointerEnter={() => setEncima(true)}
          onPointerLeave={() => setEncima(false)}
          className="pointer-events-auto flex w-full max-w-lg animate-in items-center gap-3 rounded-2xl border border-(--vidrio-borde) bg-popover py-2.5 pr-2.5 pl-4 text-popover-foreground shadow-2xl duration-300 fade-in-0 slide-in-from-bottom-6 md:slide-in-from-top-4 motion-reduce:animate-none"
        >
          <BellRing className="size-5 shrink-0 text-primary" aria-hidden />
          <div className="min-w-0 flex-1">
            <p className="truncate text-sm font-semibold">{aviso.titulo || 'Aviso nuevo'}</p>
            <p className="line-clamp-2 text-xs text-muted-foreground">{aviso.mensaje}</p>
          </div>
          {rutaDeAviso(aviso.url) && (
            <button
              type="button"
              onClick={() => {
                // Con su id queda leído al abrirlo
                const guardado = avisos.find(
                  (a) => a.url === aviso.url && a.titulo === aviso.titulo,
                )
                abrir(guardado ?? aviso)
                setAviso(null)
              }}
              className="h-10 shrink-0 rounded-lg bg-primary px-4 text-sm font-medium text-primary-foreground outline-none focus-visible:ring-2 focus-visible:ring-ring"
            >
              Abrir
            </button>
          )}
          <button
            type="button"
            aria-label="Quitar el aviso"
            onClick={() => setAviso(null)}
            className="grid size-10 shrink-0 place-items-center rounded-lg outline-none hover:bg-accent focus-visible:ring-2 focus-visible:ring-ring"
          >
            <X className="size-4.5" aria-hidden />
          </button>
        </div>
      )}
    </div>
  )
}
