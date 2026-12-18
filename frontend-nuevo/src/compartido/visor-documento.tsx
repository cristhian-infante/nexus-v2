import { useEffect, useState } from 'react'
import { Download, ExternalLink, FileText } from 'lucide-react'
import { Button } from '@/components/ui/button'
import { Dialog, DialogContent, DialogDescription, DialogTitle } from '@/components/ui/dialog'
import { Skeleton } from '@/components/ui/skeleton'
import { urlApi } from '@/nucleo/api'

/** Lo que se quiere ver: una ruta de la API (p. ej. el PDF de un acta) y su título */
export interface DocumentoAbierto {
  ruta: string
  titulo: string
}

/** El nombre que manda la API en Content-Disposition (inline; filename="acta-X.pdf"), si lo manda */
const nombreDeCabecera = (cabecera: string | null) =>
  /filename\*?=(?:UTF-8'')?"?([^";]+)"?/i.exec(cabecera ?? '')?.[1] ?? null

/**
 * Muestra un PDF o una imagen de la API en un modal, sin salir de la pantalla. El archivo se pide con la sesión y se
 * muestra desde la memoria del navegador (así funciona aunque el servidor no deje mostrarlo dentro de otra página).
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

function Contenido({ documento }: { documento: DocumentoAbierto }) {
  const [archivo, setArchivo] = useState<{ url: string; tipo: string; nombre: string | null }>()
  const [fallo, setFallo] = useState(false)

  useEffect(() => {
    let vigente = true
    let url: string | null = null
    fetch(urlApi(documento.ruta), { credentials: 'include' })
      .then(async (respuesta) => {
        if (!respuesta.ok) {
          throw new Error(String(respuesta.status))
        }
        const blob = await respuesta.blob()
        if (vigente) {
          url = URL.createObjectURL(blob)
          setArchivo({
            url,
            tipo: blob.type,
            nombre: nombreDeCabecera(respuesta.headers.get('Content-Disposition')),
          })
        }
      })
      .catch(() => vigente && setFallo(true))
    return () => {
      vigente = false
      if (url) {
        URL.revokeObjectURL(url)
      }
    }
  }, [documento.ruta])

  return (
    <>
      <div className="flex min-w-0 items-center gap-2 pr-8">
        <FileText className="size-4 shrink-0 text-muted-foreground" aria-hidden />
        <DialogTitle className="truncate">{documento.titulo}</DialogTitle>
        <DialogDescription className="sr-only">Vista previa del documento</DialogDescription>
      </div>
      <div className="min-h-0 flex-1 overflow-hidden rounded-lg border bg-muted/40">
        {fallo ? (
          <div className="grid h-full place-items-center p-6 text-center text-sm text-muted-foreground">
            No se pudo cargar el documento.
          </div>
        ) : !archivo ? (
          <Skeleton className="h-full w-full rounded-none" aria-label="Cargando documento" />
        ) : archivo.tipo.startsWith('image/') ? (
          <img src={archivo.url} alt={documento.titulo} className="h-full w-full object-contain" />
        ) : (
          <iframe
            src={archivo.url}
            title={documento.titulo}
            className="h-full w-full border-0 bg-white"
          />
        )}
      </div>
      <div className="flex justify-end gap-2">
        <Button variant="outline" size="sm" asChild disabled={!archivo}>
          <a href={archivo?.url} download={archivo?.nombre ?? `${documento.titulo}.pdf`}>
            <Download aria-hidden />
            Descargar
          </a>
        </Button>
        <Button variant="outline" size="sm" asChild>
          <a href={archivo?.url ?? urlApi(documento.ruta)} target="_blank" rel="noreferrer">
            <ExternalLink aria-hidden />
            Abrir en otra pestaña
          </a>
        </Button>
      </div>
    </>
  )
}
