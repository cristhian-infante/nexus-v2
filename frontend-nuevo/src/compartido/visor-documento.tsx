import { useEffect, useState } from 'react'
import { Download, ExternalLink, FileText, ZoomIn, ZoomOut } from 'lucide-react'
import { Button } from '@/components/ui/button'
import { Dialog, DialogContent, DialogDescription, DialogTitle } from '@/components/ui/dialog'
import { Skeleton } from '@/components/ui/skeleton'
import { ErrorApi, urlApi } from '@/nucleo/api'

/** Lo que se quiere ver: una ruta de la API (p. ej. el PDF de un acta) o un enlace de otro sitio, y su título */
export interface DocumentoAbierto {
  ruta: string
  titulo: string
  /** Si lo que se ve no es el archivo (un Excel mostrado como página), de dónde se descarga el original */
  descarga?: string
}

const esExterno = (ruta: string) => /^https?:/i.test(ruta)

/** Los enlaces antiguos vienen como http://…: por https también responden y el navegador no los bloquea */
const direccionDe = (ruta: string) =>
  esExterno(ruta) ? ruta.replace(/^http:/i, 'https:') : urlApi(ruta)

/** El nombre legible de un documento por su enlace: el último tramo de la ruta, sin codificar */
export function nombreDeDocumento(enlace: string): string {
  const tramo = enlace.split(/[?#]/)[0].split('/').filter(Boolean).at(-1) ?? enlace
  try {
    return decodeURIComponent(tramo)
  } catch {
    return tramo
  }
}

/** El nombre que manda la API en Content-Disposition (inline; filename="acta-X.pdf"), si lo manda */
const nombreDeCabecera = (cabecera: string | null) =>
  /filename\*?=(?:UTF-8'')?"?([^";]+)"?/i.exec(cabecera ?? '')?.[1] ?? null

/**
 * Muestra un PDF, una imagen o una página de la API en un modal, sin salir de la pantalla. El archivo se pide con la
 * sesión (a otro sitio, sin ella) y se muestra desde la memoria del navegador, así funciona aunque el servidor no deje
 * mostrarlo dentro de otra página. Las páginas van en un marco sin scripts.
 */
export function VisorDocumento({
  documento,
  alCerrar,
}: {
  documento: DocumentoAbierto | null
  alCerrar: () => void
}) {
  return (
    <Dialog open={!!documento} onOpenChange={(abierto) => !abierto && alCerrar()}>
      <DialogContent className="flex h-[90svh] flex-col gap-3 sm:max-w-5xl">
        {documento && <Contenido key={documento.ruta} documento={documento} />}
      </DialogContent>
    </Dialog>
  )
}

const nombreParaBajar = ({ titulo }: DocumentoAbierto) =>
  /\.\w{2,5}$/.test(titulo) ? titulo : `${titulo}.pdf`

/** Cuánto se reduce la página para que su hoja (.hoja{…width:1008px}) quepa en ese ancho; 1 si ya cabe */
export function ajusteDeHoja(pagina: string, disponible: number): number {
  const hoja = Number(/\.hoja\{[^}]*?[;{]width:(\d+)px/.exec(pagina)?.[1])
  return hoja && disponible ? Math.min(1, disponible / (hoja + 24)) : 1
}

function Contenido({ documento }: { documento: DocumentoAbierto }) {
  const [archivo, setArchivo] = useState<{
    url: string
    tipo: string
    nombre: string | null
    pagina: string | null
  }>()
  const [fallo, setFallo] = useState<string | null>(null)
  const [marco, setMarco] = useState<HTMLDivElement | null>(null)
  const [grande, setGrande] = useState(false)
  const direccion = direccionDe(documento.ruta)
  // Una hoja más ancha que el modal (el celular) se ajusta al ancho; con "Ampliar" se lee a su tamaño
  const ajuste = archivo?.pagina && marco ? ajusteDeHoja(archivo.pagina, marco.clientWidth) : 1

  useEffect(() => {
    let vigente = true
    let url: string | null = null
    fetch(direccion, { credentials: esExterno(documento.ruta) ? 'omit' : 'include' })
      .then(async (respuesta) => {
        if (!respuesta.ok) {
          throw await ErrorApi.desdeRespuesta(respuesta)
        }
        const blob = await respuesta.blob()
        const pagina = blob.type.startsWith('text/html') ? await blob.text() : null
        if (vigente) {
          url = URL.createObjectURL(blob)
          setArchivo({
            url,
            tipo: blob.type,
            pagina,
            nombre: nombreDeCabecera(respuesta.headers.get('Content-Disposition')),
          })
        }
      })
      .catch(
        (e) =>
          vigente &&
          setFallo(
            e instanceof ErrorApi && Object.keys(e.errores).length
              ? e.message
              : 'No se pudo cargar el documento.',
          ),
      )
    return () => {
      vigente = false
      if (url) {
        URL.revokeObjectURL(url)
      }
    }
  }, [documento.ruta, direccion])

  return (
    <>
      <div className="flex min-w-0 items-center gap-2 pr-8">
        <FileText className="size-4 shrink-0 text-muted-foreground" aria-hidden />
        <DialogTitle className="truncate">{documento.titulo}</DialogTitle>
        <DialogDescription className="sr-only">Vista previa del documento</DialogDescription>
      </div>
      <div ref={setMarco} className="min-h-0 flex-1 overflow-hidden rounded-lg border bg-muted/40">
        {fallo ? (
          <div className="grid h-full place-items-center p-6 text-center text-sm text-muted-foreground">
            {fallo}
          </div>
        ) : !archivo ? (
          <Skeleton className="h-full w-full rounded-none" aria-label="Cargando documento" />
        ) : archivo.tipo.startsWith('image/') ? (
          <img src={archivo.url} alt={documento.titulo} className="h-full w-full object-contain" />
        ) : archivo.pagina !== null ? (
          <iframe
            srcDoc={
              ajuste < 1 && !grande
                ? `${archivo.pagina}<style>body{zoom:${ajuste}}</style>`
                : archivo.pagina
            }
            sandbox=""
            title={documento.titulo}
            className="h-full w-full border-0 bg-white"
          />
        ) : (
          <iframe
            src={archivo.url}
            title={documento.titulo}
            className="h-full w-full border-0 bg-white"
          />
        )}
      </div>
      <div className="flex justify-end gap-2">
        {ajuste < 1 && (
          <Button variant="outline" size="sm" onClick={() => setGrande(!grande)}>
            {grande ? <ZoomOut aria-hidden /> : <ZoomIn aria-hidden />}
            {grande ? 'Ver completo' : 'Ampliar'}
          </Button>
        )}
        <Button variant="outline" size="sm" asChild disabled={!archivo}>
          <a
            href={documento.descarga ? urlApi(documento.descarga) : archivo?.url}
            download={documento.descarga ? '' : (archivo?.nombre ?? nombreParaBajar(documento))}
          >
            <Download aria-hidden />
            Descargar
          </a>
        </Button>
        {archivo?.pagina == null && (
          <Button variant="outline" size="sm" asChild>
            <a href={archivo?.url ?? direccion} target="_blank" rel="noreferrer">
              <ExternalLink aria-hidden />
              Abrir en otra pestaña
            </a>
          </Button>
        )}
      </div>
    </>
  )
}
