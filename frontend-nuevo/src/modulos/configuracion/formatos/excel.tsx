import { useRef, useState } from 'react'
import { useQueryClient } from '@tanstack/react-query'
import { CircleCheck, CircleX, Download, FileUp } from 'lucide-react'
import { Button } from '@/components/ui/button'
import { useGuardar } from '@/compartido/guardar'
import { api, ErrorApi, urlApi } from '@/nucleo/api'
import { API_FORMATOS, type DetalleDeFormato, type RevisionDeExcel } from './modelo'
import { PublicarVersion, type DatosDePublicacion } from './publicar'
import { Versiones } from './versiones'

const API = `${API_FORMATOS}/vacaciones`

/** El formato que manda RR.HH. en Excel: bajar el de hoy, subir otro y usarlo solo si tiene lugar para cada dato */
export function FormatoEnExcel({
  formato,
  revision,
  alRevisar,
}: {
  formato: DetalleDeFormato
  /** La revisión del Excel elegido: también la usa la hoja de al lado, para mostrarlo lleno */
  revision: RevisionDeExcel | null
  alRevisar: (revision: RevisionDeExcel | null) => void
}) {
  const cliente = useQueryClient()
  const elegir = useRef<HTMLInputElement>(null)
  const [archivo, setArchivo] = useState<File | null>(null)
  const [revisando, setRevisando] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [publicando, setPublicando] = useState(false)
  const { guardando, errores, setErrores, guardar } = useGuardar('formatos')

  const revisar = async (elegido: File) => {
    setArchivo(elegido)
    setError(null)
    alRevisar(null)
    setRevisando(true)
    const envio = new FormData()
    envio.append('archivo', elegido, elegido.name)
    try {
      alRevisar(await api.post<RevisionDeExcel>(`${API}/excel/revisar`, envio))
    } catch (e) {
      const fallo = ErrorApi.desde(e)
      setError(fallo.errores.archivo ?? fallo.message)
    } finally {
      setRevisando(false)
    }
  }

  const publicar = async (datos: DatosDePublicacion) => {
    if (!archivo) return
    const envio = new FormData()
    envio.append('archivo', archivo, archivo.name)
    envio.append('desde', String(formato.versionId))
    for (const [campo, valor] of Object.entries(datos)) envio.append(campo, valor.trim())
    const r = await guardar(
      () => api.post<DetalleDeFormato>(`${API}/excel`, envio),
      'Las solicitudes nuevas usarán este Excel',
    )
    if (r) {
      cliente.setQueryData(['formato', formato.clave], r.respuesta)
      setPublicando(false)
      setArchivo(null)
      alRevisar(null)
    }
  }

  return (
    <div className="flex flex-col gap-5 p-4">
      <div className="flex flex-col items-start gap-3">
        <p className="text-sm text-pretty text-muted-foreground">
          Este formato es un Excel de RR.HH. Cuando ellos lo cambien, súbelo aquí: antes de usarlo
          se revisa que tenga lugar para cada dato.
        </p>
        <div className="flex flex-wrap gap-2">
          <Button disabled={revisando} onClick={() => elegir.current?.click()}>
            <FileUp aria-hidden />
            {revisando ? 'Revisando…' : revision ? 'Elegir otro archivo' : 'Subir el Excel nuevo'}
          </Button>
          <Button variant="outline" asChild>
            <a href={urlApi(`${API}/versiones/${formato.versionId}/excel`)} download>
              <Download aria-hidden />
              Descargar el de hoy
            </a>
          </Button>
        </div>
        <input
          ref={elegir}
          type="file"
          aria-label="Excel nuevo"
          accept=".xlsx"
          className="sr-only"
          tabIndex={-1}
          onChange={(e) => {
            const elegido = e.target.files?.[0]
            e.target.value = ''
            if (elegido) void revisar(elegido)
          }}
        />
        {error && (
          <p role="alert" className="text-sm text-destructive">
            {error}
          </p>
        )}
      </div>

      {revision && (
        <section className="flex flex-col gap-3 rounded-lg border p-4">
          <h3 className="font-medium break-all">{archivo?.name}</h3>
          <ul className="flex flex-col gap-2 text-sm">
            {revision.lugares.map((l) => (
              <li key={l.nombre} className="flex gap-2">
                {l.encontrado ? (
                  <CircleCheck
                    className="mt-0.5 size-4 shrink-0 text-emerald-600 dark:text-emerald-400"
                    aria-label="Encontrado:"
                  />
                ) : (
                  <CircleX
                    className="mt-0.5 size-4 shrink-0 text-destructive"
                    aria-label="Falta:"
                  />
                )}
                <span>
                  <span className={l.encontrado ? undefined : 'font-medium'}>{l.nombre}</span>
                  {!l.encontrado && (
                    <span className="block text-pretty text-muted-foreground">
                      No se encontró dónde va. {l.ayuda}
                    </span>
                  )}
                </span>
              </li>
            ))}
          </ul>
          {revision.completo ? (
            <Button
              className="self-start"
              onClick={() => {
                setErrores({})
                setPublicando(true)
              }}
            >
              Usar este Excel
            </Button>
          ) : (
            <p className="text-sm text-pretty text-muted-foreground">
              Mientras tanto se sigue usando el de hoy.
            </p>
          )}
        </section>
      )}

      <section className="flex flex-col gap-2">
        <h3 className="font-medium">Versiones</h3>
        <Versiones formato={formato} />
      </section>

      {publicando && revision && (
        <PublicarVersion
          nombre={formato.nombre}
          versionActual={formato.version}
          pideCodigo
          propuesta={{
            codigo: revision.codigo ?? formato.codigo,
            // Si RR.HH. no le cambió la versión a la hoja, se propone la siguiente
            version:
              revision.version && !formato.versiones.some((v) => v.version === revision.version)
                ? revision.version
                : undefined,
            aprobacion: revision.aprobacion ?? undefined,
          }}
          guardando={guardando}
          errores={errores}
          alPublicar={(d) => void publicar(d)}
          alCerrar={() => setPublicando(false)}
        />
      )}
    </div>
  )
}
