import { useEffect, useRef, useState } from 'react'
import { Eraser } from 'lucide-react'
import { Button } from '@/components/ui/button'
import { cn } from '@/lib/utils'

/** Largo mínimo del trazo y ancho mínimo, en píxeles del lienzo (600×200): el mismo criterio del servidor */
const MINIMO_RECORRIDO = 80
const MINIMO_ANCHO = 50

/**
 * Lienzo para firmar con el mouse, un lápiz o el dedo. Avisa la firma como PNG en base64 al terminar cada trazo, solo
 * si ya parece una firma (un toque o un punto avisan null), y null al borrar.
 */
export function LienzoFirma({
  alCambiar,
  invalido = false,
}: {
  alCambiar: (firma: string | null) => void
  invalido?: boolean
}) {
  const lienzo = useRef<HTMLCanvasElement>(null)
  const medida = useRef({
    dibujando: false,
    recorrido: 0,
    izquierda: Infinity,
    derecha: -Infinity,
    ultimo: null as { x: number; y: number } | null,
  })
  const [hayTrazo, setHayTrazo] = useState(false)
  const [suficiente, setSuficiente] = useState(false)

  const contexto = () => lienzo.current?.getContext('2d') ?? null

  /** Fondo blanco (la firma va al PDF) y tinta negra */
  const pintarFondo = () => {
    const c = contexto()
    if (!c || !lienzo.current) return
    c.fillStyle = '#ffffff'
    c.fillRect(0, 0, lienzo.current.width, lienzo.current.height)
    c.strokeStyle = '#000000'
    c.lineWidth = 2.4
    c.lineCap = 'round'
    c.lineJoin = 'round'
  }

  useEffect(pintarFondo, [])

  /** Del punto en pantalla al punto del lienzo (se muestra escalado al ancho del diálogo) */
  const punto = (e: React.PointerEvent<HTMLCanvasElement>) => {
    const r = e.currentTarget.getBoundingClientRect()
    return {
      x: ((e.clientX - r.left) * e.currentTarget.width) / r.width,
      y: ((e.clientY - r.top) * e.currentTarget.height) / r.height,
    }
  }

  const medir = (x: number, y: number) => {
    const m = medida.current
    if (m.ultimo) m.recorrido += Math.hypot(x - m.ultimo.x, y - m.ultimo.y)
    m.ultimo = { x, y }
    m.izquierda = Math.min(m.izquierda, x)
    m.derecha = Math.max(m.derecha, x)
  }

  const terminar = () => {
    const m = medida.current
    if (!m.dibujando) return
    m.dibujando = false
    m.ultimo = null
    const basta = m.recorrido >= MINIMO_RECORRIDO && m.derecha - m.izquierda >= MINIMO_ANCHO
    setSuficiente(basta)
    alCambiar(basta && lienzo.current ? lienzo.current.toDataURL('image/png') : null)
  }

  const borrar = () => {
    pintarFondo()
    medida.current = {
      dibujando: false,
      recorrido: 0,
      izquierda: Infinity,
      derecha: -Infinity,
      ultimo: null,
    }
    setHayTrazo(false)
    setSuficiente(false)
    alCambiar(null)
  }

  return (
    <div className="flex flex-col gap-2">
      <div className="relative">
        <canvas
          ref={lienzo}
          width={600}
          height={200}
          aria-label="Recuadro para dibujar tu firma"
          className={cn(
            'block aspect-[3/1] w-full cursor-crosshair touch-none rounded-lg border-2 border-dashed bg-white',
            invalido ? 'border-destructive' : 'border-muted-foreground/30',
          )}
          onPointerDown={(e) => {
            const c = contexto()
            if (!c) return
            e.preventDefault()
            e.currentTarget.setPointerCapture?.(e.pointerId)
            const { x, y } = punto(e)
            c.beginPath()
            c.moveTo(x, y)
            // El punto se dibuja, pero no alcanza como firma
            c.lineTo(x + 0.1, y + 0.1)
            c.stroke()
            medir(x, y)
            medida.current.dibujando = true
            setHayTrazo(true)
          }}
          onPointerMove={(e) => {
            const c = contexto()
            if (!medida.current.dibujando || !c) return
            e.preventDefault()
            const { x, y } = punto(e)
            c.lineTo(x, y)
            c.stroke()
            medir(x, y)
          }}
          onPointerUp={terminar}
          onPointerCancel={terminar}
          onPointerLeave={terminar}
        />
        {!hayTrazo && (
          <p className="pointer-events-none absolute inset-0 grid place-items-center text-sm text-neutral-500">
            Dibuja tu firma aquí
          </p>
        )}
      </div>
      <div className="flex min-h-8 items-center justify-between gap-2">
        <p className="text-xs text-amber-700 dark:text-amber-400" aria-live="polite">
          {hayTrazo && !suficiente ? 'Sigue: tu firma está muy corta. Dibújala completa.' : ''}
        </p>
        <Button type="button" variant="ghost" size="sm" disabled={!hayTrazo} onClick={borrar}>
          <Eraser aria-hidden />
          Borrar
        </Button>
      </div>
    </div>
  )
}
