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

/** El aviso que acaba de llegar, sobre la barra. Se va solo y queda en "Lo que pasó"; con el cursor encima, espera. */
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
      className="pointer-events-none fixed inset-x-2 bottom-[calc(5.25rem+env(safe-area-inset-bottom))] z-40 flex justify-center"
    >
      {aviso && (
        <div
          key={aviso.titulo + aviso.mensaje}
          onPointerEnter={() => setEncima(true)}
          onPointerLeave={() => setEncima(false)}
          className="pointer-events-auto flex w-full max-w-xl animate-in items-center gap-3 rounded-[1.9rem] bg-muelle py-2 pr-2 pl-5 text-white shadow-[0_14px_36px_-12px_rgb(6_22_48/0.6)] duration-300 fade-in-0 slide-in-from-bottom-8 zoom-in-75 motion-reduce:animate-none"
        >
          <BellRing className="size-5 shrink-0 text-[#3FA9F5]" aria-hidden />
          <div className="min-w-0 flex-1">
            <p className="truncate text-sm font-semibold">{aviso.titulo || 'Aviso nuevo'}</p>
            <p className="line-clamp-2 text-xs text-[#B9CDE6]">{aviso.mensaje}</p>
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
              className="h-10 shrink-0 rounded-full bg-white px-5 text-sm font-semibold text-[#0A1D3A] outline-none focus-visible:ring-2 focus-visible:ring-[#3FA9F5]"
            >
              Abrir
            </button>
          )}
          <button
            type="button"
            aria-label="Quitar el aviso"
            onClick={() => setAviso(null)}
            className="grid size-10 shrink-0 place-items-center rounded-full outline-none hover:bg-muelle-claro focus-visible:ring-2 focus-visible:ring-[#3FA9F5]"
          >
            <X className="size-4.5" aria-hidden />
          </button>
        </div>
      )}
    </div>
  )
}
