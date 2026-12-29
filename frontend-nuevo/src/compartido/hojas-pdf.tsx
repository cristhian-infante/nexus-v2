import { useEffect, useRef, useState } from 'react'
import type { PDFDocumentProxy } from 'pdfjs-dist/legacy/build/pdf.mjs'
import { Skeleton } from '@/components/ui/skeleton'
import { conDedo } from './con-dedo'

/** El celular no muestra un PDF dentro de otra página (o solo su primera hoja): ahí las hojas las dibuja el sistema */
export const hayQueDibujarPdf = () => conDedo() || navigator.pdfViewerEnabled === false

/** Más puntos que estos y el celular deja la hoja en blanco */
const PUNTOS_MAXIMOS = 12_000_000

/** A cuántos puntos por punto del PDF se dibuja una hoja: nítida en la pantalla, sin pasar lo que aguanta el celular */
export function escalaDeDibujo(
  hoja: { width: number; height: number },
  ancho: number,
  densidad: number,
): number {
  const nitida = (ancho / hoja.width) * Math.min(densidad, 3)
  return Math.min(nitida, Math.sqrt(PUNTOS_MAXIMOS / (hoja.width * hoja.height)))
}

/** Las hojas de un PDF, una debajo de otra, al ancho disponible por `aumento` */
export function HojasPdf({
  archivo,
  titulo,
  aumento,
  alFallar,
}: {
  archivo: Blob
  titulo: string
  aumento: number
  alFallar: () => void
}) {
  const [documento, setDocumento] = useState<PDFDocumentProxy>()
  const [ancho, setAncho] = useState(0)
  /** Alto entre ancho de la primera hoja: el espacio que guardan las que aún no se dibujan */
  const [proporcion, setProporcion] = useState(1.414)
  const caja = useRef<HTMLDivElement>(null)
  const fallar = useRef(alFallar)
  useEffect(() => {
    fallar.current = alFallar
  })

  useEffect(() => {
    let vigente = true
    let cerrar = () => {}
    import('./lector-pdf')
      .then(async ({ abrirPdf }) => {
        if (!vigente) return
        const pdf = abrirPdf(archivo)
        cerrar = pdf.cerrar
        const abierto = await pdf.documento
        const { width, height } = (await abierto.getPage(1)).getViewport({ scale: 1 })
        if (vigente) {
          setProporcion(height / width)
          setDocumento(abierto)
        }
      })
      .catch(() => vigente && fallar.current())
    return () => {
      vigente = false
      cerrar()
    }
  }, [archivo])

  useEffect(() => {
    if (!caja.current) return
    const observador = new ResizeObserver(([e]) => setAncho(Math.floor(e.contentRect.width)))
    observador.observe(caja.current)
    return () => observador.disconnect()
  }, [])

  return (
    <div
      ref={caja}
      role="document"
      aria-label={titulo}
      className="h-full overflow-auto overscroll-contain"
    >
      {!documento || !ancho ? (
        <Skeleton className="h-full w-full rounded-none" aria-label="Cargando documento" />
      ) : (
        <div className="flex w-max min-w-full flex-col items-center gap-2 py-2">
          {Array.from({ length: documento.numPages }, (_, i) => (
            <Hoja
              key={i}
              documento={documento}
              numero={i + 1}
              ancho={Math.floor((ancho - 16) * aumento)}
              proporcion={proporcion}
              alFallar={() => fallar.current()}
            />
          ))}
        </div>
      )}
    </div>
  )
}

/** Una hoja: se dibuja al acercarse a la vista y se suelta al alejarse, para no llenar la memoria del celular */
function Hoja({
  documento,
  numero,
  ancho,
  proporcion: inicial,
  alFallar,
}: {
  documento: PDFDocumentProxy
  numero: number
  ancho: number
  proporcion: number
  alFallar: () => void
}) {
  const lienzo = useRef<HTMLCanvasElement>(null)
  const [cerca, setCerca] = useState(false)
  const [proporcion, setProporcion] = useState(inicial)
  const fallar = useRef(alFallar)

  useEffect(() => {
    const observador = new IntersectionObserver(([e]) => setCerca(e.isIntersecting), {
      rootMargin: '600px 200px',
    })
    observador.observe(lienzo.current!)
    return () => observador.disconnect()
  }, [])

  useEffect(() => {
    const canvas = lienzo.current!
    if (!cerca) {
      canvas.width = canvas.height = 0
      return
    }
    let vigente = true
    let detener = () => {}
    const dibujar = async () => {
      const hoja = await documento.getPage(numero)
      if (!vigente) return
      const natural = hoja.getViewport({ scale: 1 })
      setProporcion(natural.height / natural.width)
      const viewport = hoja.getViewport({
        scale: escalaDeDibujo(natural, ancho, window.devicePixelRatio || 1),
      })
      // Se dibuja aparte y se copia al terminar: al ampliar no parpadea en blanco
      const aparte = document.createElement('canvas')
      aparte.width = Math.floor(viewport.width)
      aparte.height = Math.floor(viewport.height)
      const tarea = hoja.render({ canvas: aparte, viewport })
      detener = () => tarea.cancel()
      await tarea.promise
      if (vigente) {
        canvas.width = aparte.width
        canvas.height = aparte.height
        canvas.getContext('2d')?.drawImage(aparte, 0, 0)
      }
      aparte.width = aparte.height = 0
    }
    dibujar().catch(() => vigente && fallar.current())
    return () => {
      vigente = false
      detener()
    }
  }, [cerca, documento, numero, ancho])

  return (
    <canvas
      ref={lienzo}
      role="img"
      aria-label={`Hoja ${numero} de ${documento.numPages}`}
      style={{ width: ancho, height: Math.round(ancho * proporcion) }}
      className="block bg-white shadow-sm"
    />
  )
}
