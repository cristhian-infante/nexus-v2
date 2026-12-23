import { useEffect, useRef, useState } from 'react'
import { cn } from '@/lib/utils'

/** El ancho de una hoja A4 en pantalla */
const ANCHO_A4 = 794

/**
 * El documento como sale, en su propio marco: es la misma página con la que se arma el PDF, así que sus estilos no se
 * mezclan con los del sistema. Se achica hasta caber. En el marco no corren scripts.
 */
export function Hoja({
  html,
  titulo,
  cambiados = [],
  activo = null,
  alElegir,
  className,
}: {
  html: string
  titulo: string
  /** Los textos que cambiaron, para resaltarlos */
  cambiados?: string[]
  activo?: string | null
  /** Al hacer clic en un texto que se puede editar */
  alElegir?: (clave: string) => void
  className?: string
}) {
  const caja = useRef<HTMLDivElement>(null)
  const marco = useRef<HTMLIFrameElement>(null)
  const [disponible, setDisponible] = useState(0)
  const [medida, setMedida] = useState({ ancho: ANCHO_A4, alto: 1123 })
  const resaltados = cambiados.join(' ')

  useEffect(() => {
    const elemento = caja.current
    if (!elemento) return
    const observador = new ResizeObserver(() => setDisponible(elemento.clientWidth))
    observador.observe(elemento)
    setDisponible(elemento.clientWidth)
    return () => observador.disconnect()
  }, [])

  // Se reescribe el mismo marco en vez de cargarlo de nuevo: así no parpadea con cada letra
  useEffect(() => {
    const documento = marco.current?.contentDocument
    if (!documento) return
    documento.open()
    documento.write(html)
    documento.close()
    const medir = () => {
      const raiz = documento.documentElement
      const cuerpo = documento.body
      if (!raiz || !cuerpo) return
      setMedida({
        ancho: Math.max(ANCHO_A4, cuerpo.scrollWidth),
        alto: Math.max(cuerpo.scrollHeight, cuerpo.offsetHeight),
      })
    }
    medir()
    // Las imágenes van dentro de la página, pero se dibujan un momento después
    const luego = window.setTimeout(medir, 120)
    return () => window.clearTimeout(luego)
  }, [html])

  useEffect(() => {
    const documento = marco.current?.contentDocument
    if (!documento) return
    const claves = new Set(resaltados.split(' '))
    documento.querySelectorAll<HTMLElement>('[data-texto]').forEach((e) => {
      e.classList.toggle('cambio', claves.has(e.dataset.texto ?? ''))
      e.classList.toggle('activo', e.dataset.texto === activo)
    })
  }, [html, resaltados, activo])

  useEffect(() => {
    const documento = marco.current?.contentDocument
    if (!documento || !alElegir) return
    const elegir = (evento: Event) => {
      const clave = (evento.target as Element | null)
        ?.closest?.('[data-texto]')
        ?.getAttribute('data-texto')
      if (clave) alElegir(clave)
    }
    documento.addEventListener('click', elegir)
    return () => documento.removeEventListener('click', elegir)
  }, [html, alElegir])

  const escala = disponible ? Math.min(1, disponible / medida.ancho) : 1
  return (
    <div ref={caja} className={cn('w-full', className)}>
      <div
        className="mx-auto overflow-hidden bg-white shadow-md"
        style={{ width: medida.ancho * escala, height: medida.alto * escala }}
      >
        <iframe
          ref={marco}
          title={titulo}
          sandbox="allow-same-origin"
          scrolling="no"
          className="block border-0"
          style={{
            width: medida.ancho,
            height: medida.alto,
            transform: `scale(${escala})`,
            transformOrigin: '0 0',
          }}
        />
      </div>
    </div>
  )
}
