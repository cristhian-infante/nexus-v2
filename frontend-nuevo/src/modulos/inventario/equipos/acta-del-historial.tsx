import { useState } from 'react'
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { toast } from 'sonner'
import { Bell, Check, FileText, Upload } from 'lucide-react'
import { Badge } from '@/components/ui/badge'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { Skeleton } from '@/components/ui/skeleton'
import { hoyLocal } from '@/compartido/formulario'
import { Campo, PanelLateral } from '@/compartido/panel'
import type { DocumentoAbierto } from '@/compartido/visor-documento'
import { api, ErrorApi, urlApi } from '@/nucleo/api'
import { fecha } from '@/nucleo/formato'
import { useSesion } from '@/nucleo/sesion'
import { cn } from '@/lib/utils'
import { ESTADO_DE_ACTA, MOTIVOS_DEVOLUCION, TIPO_DE_ACTA } from './modelo'

const API_ACTAS = '/api/inventario/actas'

/** GET /api/inventario/actas/{id}: lo que se muestra del acta en la ficha del equipo */
interface ActaDetalle {
  id: number
  codigo: string
  tipo: keyof typeof TIPO_DE_ACTA
  estado: keyof typeof ESTADO_DE_ACTA
  checklist: Record<string, boolean> | null
  motivoDevolucion: string | null
  estadoFisico: string | null
  accesorios: string[] | null
  observacionesAdmin: string | null
  motivoRechazo: string | null
  creadaEn: string | null
  entregadoPor: string | null
  recibidoPor: string | null
  firmas: { id: number; tipo: string; firmante: string | null; firmadoEn: string | null }[]
  evidencias: { id: number; categoria: string; tipoEvento: string; notas: string | null }[]
  firmadaEnPapel: boolean
}

/** Las claves del checklist de entrega, en el orden de la hoja (actas.modelo de la versión actual) */
const CHECKLIST: Record<string, string> = {
  usuario_admin: 'Usuario administrador',
  usuario_estandar: 'Usuario estándar',
  vpn: 'VPN',
  office: 'Office',
  windows: 'Activación de Windows',
  siga: 'ERP SIGA y carpeta sigga_files',
  antivirus: 'Antivirus',
  firma_outlook: 'Firma en Outlook',
  papel_tapiz: 'Papel tapiz de la empresa',
  bloqueo_pantalla: 'Bloqueo de pantalla a los 5 min',
  bloqueo_usb: 'Bloqueo de USB',
  correo_mfa: 'Correo con MFA',
  onedrive: 'OneDrive con copia de seguridad',
  directiva_contrasena: 'Directiva de contraseña de Windows',
  induccion_ti: 'Inducción de la Política de TI',
  impresoras: 'Impresoras con ID',
  wifi_mac: 'WiFi con MAC ADDRESS',
}

const ESTADOS_FISICOS: Record<string, string> = {
  BUENO: 'Bueno',
  REGULAR: 'Regular',
  DAÑADO: 'Dañado',
}

/** El color del estado del acta: firmada en verde, pendiente en ámbar, rechazada o anulada en rojo */
const claseDeEstado = (estado: string) =>
  estado === 'APROBADO'
    ? 'bg-emerald-500/12 text-emerald-700 dark:text-emerald-400'
    : estado === 'PENDIENTE' || estado === 'EN_REVISION'
      ? 'bg-amber-500/15 text-amber-700 dark:text-amber-400'
      : estado === 'RECHAZADO' || estado === 'ANULADO'
        ? 'bg-destructive/10 text-destructive'
        : 'bg-muted text-muted-foreground'

/** El estado del acta como pastilla (lo usan las casillas del historial y el panel) */
export function EstadoDeActa({
  estado,
  enPapel = false,
  className,
}: {
  estado: keyof typeof ESTADO_DE_ACTA
  enPapel?: boolean
  className?: string
}) {
  return (
    <Badge variant="secondary" className={cn(claseDeEstado(estado), className)}>
      {enPapel && estado === 'APROBADO' ? 'Firmada en papel' : (ESTADO_DE_ACTA[estado] ?? estado)}
    </Badge>
  )
}

/**
 * El acta de entrega o devolución de una asignación, al costado de la ficha: en qué quedó, las firmas, con qué se
 * entregó o volvió y sus fotos. El PDF se ve en el visor (modal); si falta la firma, se recuerda o se sube en papel.
 */
export function PanelDeActa({
  actaId,
  persona,
  alCerrar,
  alVerDocumento,
}: {
  actaId: number | null
  persona: string | null
  alCerrar: () => void
  alVerDocumento: (documento: DocumentoAbierto) => void
}) {
  return (
    <PanelLateral abierto={actaId !== null} alCerrar={alCerrar}>
      {actaId !== null && (
        <ContenidoDeActa
          key={actaId}
          actaId={actaId}
          persona={persona}
          alVerDocumento={alVerDocumento}
        />
      )}
    </PanelLateral>
  )
}

function ContenidoDeActa({
  actaId,
  persona,
  alVerDocumento,
}: {
  actaId: number
  persona: string | null
  alVerDocumento: (documento: DocumentoAbierto) => void
}) {
  const { puede } = useSesion()
  const queryClient = useQueryClient()
  const consulta = useQuery({
    queryKey: ['actas', 'detalle', actaId],
    queryFn: () => api.get<ActaDetalle>(`${API_ACTAS}/${actaId}`),
  })
  const [subiendo, setSubiendo] = useState(false)

  const recordar = useMutation({
    mutationFn: () => api.post(`${API_ACTAS}/${actaId}/recordar-firma`),
    onSuccess: () => toast.success(`Se le recordó a ${persona ?? 'la persona'} que firme.`),
    onError: (error) => toast.error(ErrorApi.desde(error).message),
  })

  const a = consulta.data
  if (!a) {
    return (
      <div className="flex flex-col gap-3 p-4" aria-label="Cargando acta">
        {consulta.isError ? (
          <p className="text-sm text-destructive">{ErrorApi.desde(consulta.error).message}</p>
        ) : (
          <>
            <Skeleton className="h-6 w-40" />
            <Skeleton className="h-24 w-full" />
            <Skeleton className="h-24 w-full" />
          </>
        )}
      </div>
    )
  }

  const entrega = a.tipo === 'ENTREGA'
  const tipo = TIPO_DE_ACTA[a.tipo].toLowerCase()
  const pendiente = a.estado === 'PENDIENTE'
  const checklist = Object.keys(CHECKLIST).filter((clave) => a.checklist && clave in a.checklist)
  const hechos = checklist.filter((clave) => a.checklist?.[clave])
  const faltan = checklist.filter((clave) => !a.checklist?.[clave])
  const gestiona = puede('inventario.actas.regenerar')

  return (
    <div className="flex h-full min-h-0 flex-col">
      <div className="border-b p-4 pr-12">
        <div className="flex flex-wrap items-center gap-2">
          <h2 className="font-mono font-semibold">{a.codigo}</h2>
          <EstadoDeActa estado={a.estado} enPapel={a.firmadaEnPapel} />
        </div>
        <p className="mt-0.5 text-sm text-muted-foreground">
          Acta de {tipo}
          {persona ? ` · ${persona}` : ''}
          {a.creadaEn ? ` · ${fecha(a.creadaEn)}` : ''}
        </p>
      </div>

      <div className="flex min-h-0 flex-1 flex-col gap-5 overflow-y-auto p-4">
        {puede('inventario.actas.descargar-pdf') && (
          <Button
            variant="outline"
            onClick={() =>
              alVerDocumento({
                ruta: `${API_ACTAS}/${a.id}/pdf`,
                titulo: `Acta de ${tipo} ${a.codigo}`,
              })
            }
          >
            <FileText aria-hidden />
            Ver el formato de {tipo}
          </Button>
        )}

        {a.motivoRechazo && a.estado === 'RECHAZADO' && (
          <p className="rounded-lg bg-destructive/10 p-3 text-sm text-pretty text-destructive">
            Rechazada: “{a.motivoRechazo}”
          </p>
        )}

        <Seccion titulo="Firmas">
          {a.firmas.length > 0 ? (
            <ul className="grid grid-cols-2 gap-2">
              {a.firmas.map((f) => (
                <li key={f.id} className="rounded-lg border p-2">
                  {/* Fondo blanco siempre: la firma es tinta negra */}
                  <div className="grid h-16 place-items-center rounded bg-white">
                    <img
                      src={urlApi(`${API_ACTAS}/${a.id}/firmas/${f.id}/imagen`)}
                      alt={`Firma de ${f.firmante ?? 'firmante'}`}
                      className="h-full w-full object-contain"
                    />
                  </div>
                  <p className="mt-1.5 truncate text-xs font-medium">{f.firmante ?? '—'}</p>
                  {f.firmadoEn && (
                    <p className="text-[11px] text-muted-foreground tabular-nums">
                      {fecha(f.firmadoEn)}
                    </p>
                  )}
                </li>
              ))}
            </ul>
          ) : (
            <p className="text-sm text-muted-foreground">
              {a.firmadaEnPapel
                ? 'Firmada a mano: la firma está en el PDF escaneado.'
                : pendiente
                  ? `Falta la firma de ${persona ?? 'la persona'}.`
                  : 'Sin firmas registradas.'}
            </p>
          )}
        </Seccion>

        {pendiente && gestiona && (
          <div className="flex flex-col gap-2">
            <div className="flex gap-2">
              <Button
                variant="outline"
                className="flex-1"
                disabled={recordar.isPending}
                onClick={() => recordar.mutate()}
              >
                <Bell aria-hidden />
                Recordar firma
              </Button>
              <Button
                variant={subiendo ? 'secondary' : 'outline'}
                className="flex-1"
                aria-expanded={subiendo}
                onClick={() => setSubiendo((s) => !s)}
              >
                <Upload aria-hidden />
                Subir firmada en papel
              </Button>
            </div>
            {subiendo && (
              <SubirEnPapel
                actaId={a.id}
                alTerminar={() => {
                  setSubiendo(false)
                  void queryClient.invalidateQueries({ queryKey: ['actas', 'detalle', a.id] })
                  void queryClient.invalidateQueries({ queryKey: ['equipos'] })
                }}
              />
            )}
          </div>
        )}

        {entrega ? (
          checklist.length > 0 && (
            <Seccion titulo="Se entregó configurado con">
              {hechos.length > 0 ? (
                <ul className="grid gap-1 text-sm sm:grid-cols-2">
                  {hechos.map((clave) => (
                    <li key={clave} className="flex items-start gap-1.5">
                      <Check className="mt-0.5 size-3.5 shrink-0 text-emerald-600" aria-hidden />
                      {CHECKLIST[clave]}
                    </li>
                  ))}
                </ul>
              ) : (
                <p className="text-sm text-muted-foreground">No se marcó ninguna configuración.</p>
              )}
              {faltan.length > 0 && (
                <p className="mt-2 text-xs text-pretty text-muted-foreground">
                  Sin configurar: {faltan.map((clave) => CHECKLIST[clave]).join(', ')}
                </p>
              )}
            </Seccion>
          )
        ) : (
          <Seccion titulo="Cómo volvió">
            <dl className="grid grid-cols-[auto_1fr] gap-x-4 gap-y-1.5 text-sm">
              <dt className="text-muted-foreground">Motivo</dt>
              <dd>
                {a.motivoDevolucion
                  ? (MOTIVOS_DEVOLUCION[a.motivoDevolucion] ?? a.motivoDevolucion)
                  : '—'}
              </dd>
              <dt className="text-muted-foreground">Estado físico</dt>
              <dd>{a.estadoFisico ? (ESTADOS_FISICOS[a.estadoFisico] ?? a.estadoFisico) : '—'}</dd>
              <dt className="text-muted-foreground">Accesorios</dt>
              <dd>{(a.accesorios ?? []).filter(Boolean).join(', ') || 'Ninguno'}</dd>
            </dl>
          </Seccion>
        )}

        {(a.entregadoPor || a.recibidoPor) && (
          <p className="text-xs text-muted-foreground">
            {[
              a.entregadoPor && `Entregó: ${a.entregadoPor}`,
              a.recibidoPor && `Recibió: ${a.recibidoPor}`,
            ]
              .filter(Boolean)
              .join(' · ')}
          </p>
        )}

        {a.observacionesAdmin && (
          <Seccion titulo="Observaciones">
            <p className="text-sm text-pretty">{a.observacionesAdmin}</p>
          </Seccion>
        )}

        {a.evidencias.length > 0 && (
          <Seccion titulo="Fotos del acta">
            <ul className="grid grid-cols-3 gap-2">
              {a.evidencias.map((foto) => {
                const ruta = `${API_ACTAS}/${a.id}/evidencias/${foto.id}/imagen`
                return (
                  <li key={foto.id}>
                    <button
                      type="button"
                      className="block aspect-[4/3] w-full overflow-hidden rounded-md bg-muted outline-1 -outline-offset-1 outline-black/10"
                      onClick={() => alVerDocumento({ ruta, titulo: `Foto del acta ${a.codigo}` })}
                    >
                      <img
                        src={urlApi(ruta)}
                        alt={foto.notas ?? `Foto del acta ${a.codigo}`}
                        className="h-full w-full object-cover"
                        loading="lazy"
                      />
                    </button>
                  </li>
                )
              })}
            </ul>
          </Seccion>
        )}
      </div>
    </div>
  )
}

function Seccion({ titulo, children }: { titulo: string; children: React.ReactNode }) {
  return (
    <section>
      <h3 className="mb-2 text-xs font-medium tracking-wide text-muted-foreground uppercase">
        {titulo}
      </h3>
      {children}
    </section>
  )
}

/** El acta impresa y firmada a mano: su PDF escaneado y la fecha en que se firmó (queda firmada en papel) */
function SubirEnPapel({ actaId, alTerminar }: { actaId: number; alTerminar: () => void }) {
  const [archivo, setArchivo] = useState<File | null>(null)
  const [fechaFirma, setFechaFirma] = useState(hoyLocal())
  const [errores, setErrores] = useState<Record<string, string>>({})
  const subir = useMutation({
    mutationFn: () => {
      const datos = new FormData()
      if (archivo) {
        datos.append('archivo', archivo)
      }
      datos.append('fechaFirma', fechaFirma)
      return api.post(`${API_ACTAS}/${actaId}/firmada-en-papel`, datos)
    },
    onSuccess: () => {
      toast.success('Acta firmada en papel registrada.')
      alTerminar()
    },
    onError: (error) => {
      const respuesta = ErrorApi.desde(error)
      setErrores(respuesta.errores)
      if (!Object.keys(respuesta.errores).length) {
        toast.error(respuesta.message)
      }
    },
  })

  return (
    <form
      className="flex flex-col gap-3 rounded-lg border p-3"
      onSubmit={(evento) => {
        evento.preventDefault()
        if (!archivo) {
          setErrores({ archivo: 'Elige el PDF escaneado.' })
          return
        }
        subir.mutate()
      }}
    >
      <Campo etiqueta="PDF escaneado" htmlFor="papel-archivo" error={errores.archivo}>
        <Input
          id="papel-archivo"
          type="file"
          accept="application/pdf"
          aria-invalid={!!errores.archivo || undefined}
          onChange={(evento) => {
            setArchivo(evento.target.files?.[0] ?? null)
            setErrores({})
          }}
        />
      </Campo>
      <Campo etiqueta="Fecha de la firma" htmlFor="papel-fecha" error={errores.fechaFirma}>
        <Input
          id="papel-fecha"
          type="date"
          max={hoyLocal()}
          value={fechaFirma}
          onChange={(evento) => setFechaFirma(evento.target.value)}
        />
      </Campo>
      <Button type="submit" disabled={subir.isPending}>
        {subir.isPending ? 'Subiendo…' : 'Registrar firmada en papel'}
      </Button>
    </form>
  )
}
