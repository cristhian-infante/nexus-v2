import { useState } from 'react'
import { cn } from '@/lib/utils'
import { VisorFotos } from './visor-fotos'

/**
 * La foto de un equipo o de un modelo: entera dentro de su recuadro (el tamaño lo pone className) y, al tocarla, en
 * grande. Va posicionada sobre el recuadro para que su alto real no lo desborde y se corte.
 */
export function FotoAmpliable({
  url,
  titulo,
  detalle,
  className,
}: {
  url: string
  titulo: string
  detalle?: string | null
  className?: string
}) {
  const [abierta, setAbierta] = useState(false)
  return (
    <>
      <button
        type="button"
        aria-label={`Ampliar la foto de ${titulo}`}
        title="Ampliar la foto"
        onClick={() => setAbierta(true)}
        className={cn(
          'relative block shrink-0 cursor-zoom-in overflow-hidden rounded-lg border bg-white transition-colors outline-none hover:border-primary focus-visible:ring-[3px] focus-visible:ring-ring/50',
          className,
        )}
      >
        <img src={url} alt="" className="absolute inset-0 size-full object-contain p-1" />
      </button>
      <VisorFotos
        fotos={[{ url, titulo, detalle, agrandar: true }]}
        indice={abierta ? 0 : null}
        alCambiar={(i) => setAbierta(i !== null)}
      />
    </>
  )
}
