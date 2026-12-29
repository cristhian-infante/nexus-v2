import { useEffect, useRef } from 'react'
import { ChevronLeft, ChevronRight, Download, Trash2, X } from 'lucide-react'
import { Dialog as DialogPrimitive } from 'radix-ui'
import { Button } from '@/components/ui/button'
import { cn } from '@/lib/utils'

export interface FotoDelVisor {
  url: string
  titulo: string
  detalle?: string | null
  /** Nombre del archivo al descargarla */
  nombre?: string
  /** Las fotos de modelo son pequeñas: se estiran para verlas en grande */
  agrandar?: boolean
}

/**
 * Las fotos a pantalla completa: flechas ← →, teclado y deslizar en el celular; quién y cuándo la subió;
 * descargar y, si se puede, eliminar.
 */
export function VisorFotos({
  fotos,
  indice,
  alCambiar,
  alEliminar,
  accion,
}: {
  fotos: FotoDelVisor[]
  /** La que se ve (null: cerrado) */
  indice: number | null
  alCambiar: (indice: number | null) => void
  alEliminar?: (indice: number) => void
  /** Otro botón para la foto que se ve (null: esta no lo tiene) */
  accion?: (
    indice: number,
  ) => { texto: string; icono: React.ReactNode; alPulsar: () => void } | null
}) {
  const inicioToque = useRef<number | null>(null)
  const abierta = indice !== null && indice < fotos.length
  const foto = abierta ? fotos[indice] : null
  const otra = abierta ? accion?.(indice) : null
  const mover = (paso: number) =>
    indice !== null && fotos.length > 1 && alCambiar((indice + paso + fotos.length) % fotos.length)

  useEffect(() => {
    if (!abierta) {
      return
    }
    const alTeclear = (e: KeyboardEvent) => {
      if (e.key === 'ArrowLeft') {
        mover(-1)
      } else if (e.key === 'ArrowRight') {
        mover(1)
      }
    }
    window.addEventListener('keydown', alTeclear)
    return () => window.removeEventListener('keydown', alTeclear)
  })

  const boton =
    'border-white/20 bg-transparent text-white hover:bg-white/10 hover:text-white dark:border-white/20 dark:bg-transparent'

  return (
    <DialogPrimitive.Root open={abierta} onOpenChange={(a) => !a && alCambiar(null)}>
      <DialogPrimitive.Portal>
        <DialogPrimitive.Overlay className="fixed inset-0 z-50 bg-black/90 data-open:animate-in data-open:fade-in-0" />
        <DialogPrimitive.Content
          className="fixed inset-0 z-50 flex flex-col text-white outline-none"
          onTouchStart={(e) => (inicioToque.current = e.touches[0].clientX)}
          onTouchEnd={(e) => {
            if (inicioToque.current === null) {
              return
            }
            const recorrido = e.changedTouches[0].clientX - inicioToque.current
            inicioToque.current = null
            if (Math.abs(recorrido) > 50) {
              mover(recorrido < 0 ? 1 : -1)
            }
          }}
        >
          {foto && (
            <>
              <div className="flex flex-wrap items-center justify-end gap-2 p-3">
                {otra && (
                  <Button variant="outline" size="sm" className={boton} onClick={otra.alPulsar}>
                    {otra.icono}
                    {otra.texto}
                  </Button>
                )}
                <Button variant="outline" size="sm" className={boton} asChild>
                  <a href={foto.url} download={foto.nombre ?? true}>
                    <Download aria-hidden />
                    Descargar
                  </a>
                </Button>
                {alEliminar && (
                  <Button
                    variant="outline"
                    size="sm"
                    className={`${boton} text-red-300 hover:text-red-200`}
                    onClick={() => indice !== null && alEliminar(indice)}
                  >
                    <Trash2 aria-hidden />
                    Eliminar
                  </Button>
                )}
                <DialogPrimitive.Close asChild>
                  <Button variant="outline" size="icon-sm" className={boton} aria-label="Cerrar">
                    <X aria-hidden />
                  </Button>
                </DialogPrimitive.Close>
              </div>

              <div className="flex min-h-0 flex-1 items-center gap-3 px-3">
                {fotos.length > 1 && (
                  <Button
                    variant="outline"
                    size="icon"
                    className={`${boton} hidden sm:inline-flex`}
                    aria-label="Foto anterior"
                    onClick={() => mover(-1)}
                  >
                    <ChevronLeft aria-hidden />
                  </Button>
                )}
                {/* A su tamaño real: una captura pequeña no se estira; una foto grande se achica hasta caber */}
                <div className="flex h-full min-w-0 flex-1 items-center justify-center">
                  <img
                    key={foto.url}
                    src={foto.url}
                    alt={foto.titulo}
                    className={cn(
                      'max-h-[85%] max-w-[min(100%,64rem)] rounded-md object-contain shadow-2xl animate-in fade-in-0 zoom-in-95',
                      foto.agrandar && 'size-[38rem] bg-white p-4',
                    )}
                  />
                </div>
                {fotos.length > 1 && (
                  <Button
                    variant="outline"
                    size="icon"
                    className={`${boton} hidden sm:inline-flex`}
                    aria-label="Foto siguiente"
                    onClick={() => mover(1)}
                  >
                    <ChevronRight aria-hidden />
                  </Button>
                )}
              </div>

              <div className="p-4 text-center">
                <DialogPrimitive.Title className="text-sm font-medium">
                  {foto.titulo}
                  {fotos.length > 1 && (
                    <span className="font-normal text-white/70 tabular-nums">
                      {' '}
                      · {(indice ?? 0) + 1} de {fotos.length}
                    </span>
                  )}
                </DialogPrimitive.Title>
                <DialogPrimitive.Description className="mt-0.5 text-xs text-pretty text-white/60">
                  {foto.detalle ?? ' '}
                </DialogPrimitive.Description>
              </div>
            </>
          )}
        </DialogPrimitive.Content>
      </DialogPrimitive.Portal>
    </DialogPrimitive.Root>
  )
}
