import { getDocument, PDFWorker, type PDFDocumentProxy } from 'pdfjs-dist/legacy/build/pdf.mjs'
import Trabajador from 'pdfjs-dist/legacy/build/pdf.worker.min.mjs?worker'

/** Lo que el lector pide aparte: las letras que un PDF no trae dentro y cómo abrir hojas escaneadas */
const APARTE = import.meta.glob<string>(
  [
    '/node_modules/pdfjs-dist/standard_fonts/*.{pfb,ttf}',
    '/node_modules/pdfjs-dist/wasm/{jbig2,openjpeg,qcms_bg}.wasm',
  ],
  { query: '?url', import: 'default', eager: true },
)

class Aparte {
  async fetch({ filename }: { kind: string; filename: string }): Promise<Uint8Array> {
    const direccion = Object.entries(APARTE).find(([ruta]) => ruta.endsWith(`/${filename}`))?.[1]
    if (!direccion) throw new Error(`Falta ${filename}`)
    const respuesta = await fetch(direccion)
    if (!respuesta.ok) throw new Error(`No se pudo cargar ${filename}`)
    return new Uint8Array(await respuesta.arrayBuffer())
  }
}

export interface PdfAbierto {
  documento: Promise<PDFDocumentProxy>
  cerrar: () => void
}

/** Abre un PDF para dibujarlo. Va en su propio archivo: solo se descarga al ver el primer PDF en un celular. */
export function abrirPdf(archivo: Blob): PdfAbierto {
  const puerto = new Trabajador()
  // Los tipos de la librería solo admiten null, aunque el puerto es para esto
  const worker = new PDFWorker({ port: puerto as unknown as null })
  let cerrado = false
  const carga = archivo.arrayBuffer().then((datos) => {
    if (cerrado) throw new Error('Cerrado')
    return getDocument({
      data: new Uint8Array(datos),
      worker,
      BinaryDataFactory: Aparte,
      useWorkerFetch: false,
      disableWorkerRendering: true,
    })
  })
  return {
    documento: carga.then((c) => c.promise),
    cerrar: () => {
      cerrado = true
      void carga
        .then((c) => c.destroy())
        .catch(() => undefined)
        .finally(() => {
          worker.destroy()
          puerto.terminate()
        })
    },
  }
}
