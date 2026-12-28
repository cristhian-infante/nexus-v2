import { useState } from 'react'
import { FileText, Link2, X } from 'lucide-react'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import {
  nombreDeDocumento,
  VisorDocumento,
  type DocumentoAbierto,
} from '@/compartido/visor-documento'
import { api, ErrorApi } from '@/nucleo/api'
import { API_COMPRAS } from './modelo'
import { SubirPdf } from './piezas'

/** Los PDF subidos y los enlaces de la compra */
export function Documentos({
  documentos,
  error,
  alCambiar,
}: {
  documentos: string[]
  error?: string
  alCambiar: (nuevos: (previos: string[]) => string[]) => void
}) {
  const [abierto, setAbierto] = useState<DocumentoAbierto | null>(null)
  const [subiendo, setSubiendo] = useState(false)
  const [enlace, setEnlace] = useState<string | null>(null)
  const [problema, setProblema] = useState<string | null>(null)

  const agregar = (nuevo: string) =>
    alCambiar((previos) => (previos.includes(nuevo) ? previos : [...previos, nuevo]))

  const subir = async (archivos: File[]) => {
    setSubiendo(true)
    setProblema(null)
    try {
      for (const archivo of archivos) {
        const envio = new FormData()
        envio.append('archivo', archivo)
        agregar((await api.post<{ url: string }>(`${API_COMPRAS}/archivos`, envio)).url)
      }
    } catch (e) {
      const fallo = ErrorApi.desde(e)
      setProblema(fallo.errores.archivo ?? fallo.message)
    } finally {
      setSubiendo(false)
    }
  }

  const agregarEnlace = () => {
    const limpio = enlace?.trim() ?? ''
    if (!/^https?:\/\/\S+\.\S+/i.test(limpio)) {
      setProblema('Pega el enlace completo, con https://')
      return
    }
    agregar(limpio)
    setEnlace(null)
    setProblema(null)
  }

  return (
    <section aria-label="Documentos de la compra" className="flex flex-col gap-2">
      <div className="flex flex-wrap items-center gap-2">
        <h3 className="flex-1 text-sm font-medium">Documentos</h3>
        <Button
          type="button"
          variant="ghost"
          size="sm"
          onClick={() => setEnlace(enlace === null ? '' : null)}
        >
          <Link2 aria-hidden />
          Pegar enlace
        </Button>
        <SubirPdf varios subiendo={subiendo} alElegir={(a) => void subir(a)} />
      </div>
      {enlace !== null && (
        <div className="flex gap-2">
          <Input
            type="url"
            aria-label="Enlace del documento"
            placeholder="https://…"
            value={enlace}
            onChange={(e) => setEnlace(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === 'Enter') {
                e.preventDefault()
                agregarEnlace()
              }
            }}
          />
          <Button type="button" variant="outline" onClick={agregarEnlace}>
            Agregar
          </Button>
        </div>
      )}
      {(problema ?? error) && <p className="text-sm text-destructive">{problema ?? error}</p>}
      {documentos.length === 0 ? (
        <p className="text-sm text-muted-foreground">La factura, la orden de compra o la guía.</p>
      ) : (
        <ul className="divide-y rounded-lg border">
          {documentos.map((d) => (
            <li key={d} className="flex items-center gap-2 px-3 py-1.5">
              <FileText className="size-4 shrink-0 text-muted-foreground" aria-hidden />
              <span className="min-w-0 flex-1 text-sm wrap-anywhere">{nombreDeDocumento(d)}</span>
              <Button
                type="button"
                variant="ghost"
                size="sm"
                onClick={() => setAbierto({ ruta: d, titulo: nombreDeDocumento(d) })}
              >
                Ver
              </Button>
              <Button
                type="button"
                variant="ghost"
                size="icon"
                className="size-7"
                aria-label={`Quitar ${nombreDeDocumento(d)}`}
                onClick={() => alCambiar((previos) => previos.filter((p) => p !== d))}
              >
                <X aria-hidden />
              </Button>
            </li>
          ))}
        </ul>
      )}
      <VisorDocumento documento={abierto} alCerrar={() => setAbierto(null)} />
    </section>
  )
}
