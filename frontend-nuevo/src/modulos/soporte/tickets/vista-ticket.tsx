import { useState } from 'react'
import { useQuery, useQueryClient } from '@tanstack/react-query'
import { toast } from 'sonner'
import { AlertCircle, CircleCheck, Clock, Lock, Paperclip, PauseCircle, Play } from 'lucide-react'
import { Button } from '@/components/ui/button'
import { Label } from '@/components/ui/label'
import { SheetDescription, SheetFooter, SheetHeader, SheetTitle } from '@/components/ui/sheet'
import { Skeleton } from '@/components/ui/skeleton'
import { Textarea } from '@/components/ui/textarea'
import { parteJson } from '@/compartido/formulario'
import type { PropsVista } from '@/compartido/vista-rapida'
import { api, ErrorApi, urlApi } from '@/nucleo/api'
import { fecha } from '@/nucleo/formato'
import { cn } from '@/lib/utils'
import {
  API_TICKETS,
  ESTADOS_ABIERTOS,
  cambioDelTicket,
  consultaTicket,
  plazoDelTicket,
  type AdjuntoTicket,
  type DetalleTicket,
} from './modelo'

const fechaHora = (iso: string) => `${fecha(iso)} ${iso.slice(11, 16)}`

const TONO_ESTADO: Record<string, string> = {
  nuevo: 'border text-muted-foreground',
  en_progreso: 'bg-sky-500/10 text-sky-700 dark:text-sky-400',
  esperando_usuario: 'bg-amber-500/15 text-amber-800 dark:text-amber-300',
  resuelto: 'bg-emerald-500/10 text-emerald-700 dark:text-emerald-400',
  cerrado: 'bg-muted text-muted-foreground',
}

const TONO_PLAZO = {
  vencido: 'bg-red-500/10 text-red-700 dark:text-red-400',
  alerta: 'bg-amber-500/15 text-amber-800 dark:text-amber-300',
  normal: 'border text-muted-foreground',
} as const

/**
 * Vista rápida de un ticket (?ver=ticket:ID): se lee y se atiende sin salir de la pantalla (iniciar la atención,
 * responder, nota interna y marcar resuelto). Asignar, adjuntar y reabrir quedan para el módulo de Tickets.
 */
export function VistaTicket({ id }: PropsVista) {
  const queryClient = useQueryClient()
  const detalle = useQuery(consultaTicket(id))
  const [pestana, setPestana] = useState<'conversacion' | 'historial'>('conversacion')
  const d = detalle.data
  const t = d?.ticket

  /** El backend responde el detalle actualizado: se guarda y se refresca lo que depende del ticket (p. ej., el equipo) */
  const actualizar = (nuevo: DetalleTicket) => {
    queryClient.setQueryData(consultaTicket(id).queryKey, nuevo)
    void queryClient.invalidateQueries({ queryKey: ['equipos'] })
  }

  const plazo = t && ESTADOS_ABIERTOS.includes(t.estado) ? plazoDelTicket(t.sla?.resolucion) : null

  return (
    <>
      <SheetHeader className="border-b pb-0">
        <SheetTitle className="flex items-center gap-2">
          <span className="font-mono">{t?.codigo ?? 'Ticket'}</span>
          {t && (
            <span
              className={cn(
                'rounded-full px-2 py-0.5 text-[11px] font-medium',
                TONO_ESTADO[t.estado],
              )}
            >
              {t.estadoEtiqueta}
            </span>
          )}
        </SheetTitle>
        <SheetDescription className="text-sm text-pretty text-foreground">
          {t?.titulo ?? ' '}
        </SheetDescription>
        {t && (
          <div className="flex flex-wrap gap-1.5">
            <span className="rounded-full border px-2 py-0.5 text-[11px] text-muted-foreground">
              Prioridad {t.prioridadEtiqueta.toLowerCase()}
            </span>
            {plazo && (
              <span
                className={cn(
                  'inline-flex items-center gap-1 rounded-full px-2 py-0.5 text-[11px] font-medium tabular-nums',
                  TONO_PLAZO[plazo.tono],
                )}
              >
                {t.sla?.resolucion?.estado === 'pausada' ? (
                  <PauseCircle className="size-3" aria-hidden />
                ) : (
                  <Clock className="size-3" aria-hidden />
                )}
                {plazo.texto}
              </span>
            )}
            {t.categoria && (
              <span className="rounded-full border px-2 py-0.5 text-[11px] text-muted-foreground">
                {t.categoria}
              </span>
            )}
          </div>
        )}
        {t && (
          <div className="-mb-px flex gap-1" role="tablist" aria-label="Secciones del ticket">
            {(['conversacion', 'historial'] as const).map((p) => (
              <button
                key={p}
                type="button"
                role="tab"
                aria-selected={pestana === p}
                onClick={() => setPestana(p)}
                className={cn(
                  'border-b-2 px-2.5 py-2 text-xs',
                  pestana === p
                    ? 'border-primary font-medium'
                    : 'border-transparent text-muted-foreground hover:text-foreground',
                )}
              >
                {p === 'conversacion' ? 'Conversación' : `Historial (${d?.historial.length ?? 0})`}
              </button>
            ))}
          </div>
        )}
      </SheetHeader>

      <div className="flex-1 overflow-y-auto px-4 pb-4">
        {detalle.isError ? (
          <Aviso
            texto={
              ErrorApi.desde(detalle.error).estado === 403
                ? 'No tienes permiso para ver este ticket.'
                : ErrorApi.desde(detalle.error).estado === 404
                  ? 'Este ticket ya no existe.'
                  : ErrorApi.desde(detalle.error).message
            }
          />
        ) : !d || !t ? (
          <div className="flex flex-col gap-3 pt-2">
            <Skeleton className="h-10 w-full" />
            <Skeleton className="h-16 w-full" />
            <Skeleton className="h-12 w-3/4" />
          </div>
        ) : (
          <div className="flex flex-col gap-4 pt-1">
            <dl className="grid grid-cols-2 gap-3 text-sm">
              <div>
                <dt className="text-[11px] font-medium tracking-wide text-muted-foreground uppercase">
                  Reportó
                </dt>
                <dd>{t.creador ?? '—'}</dd>
                <dd className="text-xs text-muted-foreground tabular-nums">
                  {fechaHora(t.creadoEn)}
                </dd>
              </div>
              <div>
                <dt className="text-[11px] font-medium tracking-wide text-muted-foreground uppercase">
                  Lo atiende
                </dt>
                <dd>{t.asignado ?? 'Sin técnico asignado'}</dd>
                {t.sede && <dd className="text-xs text-muted-foreground">{t.sede}</dd>}
              </div>
            </dl>

            {pestana === 'conversacion' ? (
              <>
                <section aria-label="Descripción">
                  <h3 className="mb-1 text-[11px] font-medium tracking-wide text-muted-foreground uppercase">
                    Descripción
                  </h3>
                  <p className="rounded-lg bg-muted px-3 py-2 text-sm text-pretty whitespace-pre-line">
                    {t.descripcion || 'Sin descripción.'}
                  </p>
                  <Adjuntos ticketId={t.id} adjuntos={t.adjuntos} />
                </section>

                {t.solucion && (
                  <div className="rounded-lg border border-emerald-500/30 bg-emerald-500/5 px-3 py-2 text-sm">
                    <p className="flex items-center gap-1.5 text-[11px] font-medium tracking-wide text-emerald-700 uppercase dark:text-emerald-400">
                      <CircleCheck className="size-3.5" aria-hidden />
                      Solución
                    </p>
                    {t.problema && (
                      <p className="mt-1">
                        <span className="text-muted-foreground">Problema: </span>
                        {t.problema}
                      </p>
                    )}
                    <p className="mt-0.5 whitespace-pre-line">{t.solucion}</p>
                  </div>
                )}

                <ol className="flex flex-col gap-2" aria-label="Conversación">
                  {d.comentarios.length === 0 && (
                    <li className="text-center text-xs text-muted-foreground">
                      Todavía no hay mensajes.
                    </li>
                  )}
                  {d.comentarios.map((c) => (
                    <li
                      key={c.id}
                      className={cn(
                        'max-w-[88%] rounded-xl px-3 py-2 text-sm',
                        c.esMio ? 'self-end' : 'self-start',
                        c.esInterno
                          ? 'border border-dashed border-amber-500/50 bg-amber-500/10'
                          : c.esMio
                            ? 'bg-primary/10'
                            : 'bg-muted',
                      )}
                    >
                      <p className="mb-0.5 flex items-center gap-1 text-[11px] text-muted-foreground tabular-nums">
                        {c.esInterno && <Lock className="size-3" aria-hidden />}
                        {c.esInterno ? 'Nota interna · ' : ''}
                        {c.esMio ? 'Tú' : (c.autor ?? '—')} · {fechaHora(c.creadoEn)}
                      </p>
                      {c.cuerpo && <p className="text-pretty whitespace-pre-line">{c.cuerpo}</p>}
                      <Adjuntos ticketId={t.id} adjuntos={c.adjuntos} />
                    </li>
                  ))}
                </ol>
              </>
            ) : (
              <ol className="flex flex-col divide-y text-sm" aria-label="Historial del ticket">
                {d.historial.map((h) => (
                  <li key={h.id} className="py-2">
                    <p className="text-xs text-muted-foreground tabular-nums">
                      {fechaHora(h.creadoEn)}
                      {h.usuario ? ` · ${h.usuario}` : ''}
                    </p>
                    <p>{cambioDelTicket(h)}</p>
                  </li>
                ))}
              </ol>
            )}
          </div>
        )}
      </div>

      {d && t && <Atender detalle={d} alCambiar={actualizar} />}
    </>
  )
}

/** Lo que se puede hacer desde el panel, según el estado y los permisos de quien lo mira */
function Atender({
  detalle: d,
  alCambiar,
}: {
  detalle: DetalleTicket
  alCambiar: (nuevo: DetalleTicket) => void
}) {
  const t = d.ticket
  const base = `${API_TICKETS}/${t.id}`
  const [texto, setTexto] = useState('')
  const [interna, setInterna] = useState(false)
  const [resolviendo, setResolviendo] = useState(false)
  const [problema, setProblema] = useState('')
  const [solucion, setSolucion] = useState('')
  const [errores, setErrores] = useState<Record<string, string>>({})
  const [enviando, setEnviando] = useState(false)
  const abierto = ESTADOS_ABIERTOS.includes(t.estado)
  const puedeResolver = !!d.puede.gestionar && abierto

  const enviar = async (accion: () => Promise<DetalleTicket>, aviso: string) => {
    setEnviando(true)
    try {
      alCambiar(await accion())
      toast.success(aviso)
      return true
    } catch (e) {
      const err = ErrorApi.desde(e)
      setErrores(err.errores)
      if (!Object.keys(err.errores).length) {
        toast.error(err.message)
      }
      return false
    } finally {
      setEnviando(false)
    }
  }

  const responder = async () => {
    if (!texto.trim()) {
      setErrores({ cuerpo: 'Escribe un mensaje.' })
      return
    }
    const datos = new FormData()
    datos.append('datos', parteJson({ cuerpo: texto, esInterno: interna }))
    if (
      await enviar(
        () => api.post<DetalleTicket>(`${base}/comentarios`, datos),
        interna ? 'Nota interna guardada.' : 'Respuesta enviada.',
      )
    ) {
      setTexto('')
      setInterna(false)
    }
  }

  const resolver = async () => {
    const faltan: Record<string, string> = {}
    if (!problema.trim()) faltan.problema = 'Describe cuál fue el problema.'
    if (!solucion.trim()) faltan.solucion = 'Describe la solución que aplicaste.'
    setErrores(faltan)
    if (Object.keys(faltan).length) return
    if (
      await enviar(
        () => api.patch<DetalleTicket>(base, { estado: 'resuelto', problema, solucion }),
        'Ticket resuelto. Queda en el soporte del equipo.',
      )
    ) {
      setResolviendo(false)
    }
  }

  if (d.puede.tomar && t.estado === 'nuevo') {
    return (
      <SheetFooter className="border-t">
        <p className="text-xs text-muted-foreground">
          Inicia la atención para conversar con quien lo reportó.
        </p>
        <Button
          disabled={enviando}
          onClick={() =>
            enviar(() => api.post<DetalleTicket>(`${base}/tomar`, {}), 'Atención iniciada.')
          }
        >
          <Play aria-hidden />
          Iniciar atención
        </Button>
      </SheetFooter>
    )
  }

  if (resolviendo) {
    return (
      <SheetFooter className="border-t">
        <div className="flex flex-col gap-1.5">
          <Label htmlFor="t-problema">Cuál fue el problema</Label>
          <Textarea
            id="t-problema"
            rows={2}
            maxLength={10000}
            value={problema}
            aria-invalid={!!errores.problema || undefined}
            onChange={(e) => setProblema(e.target.value)}
          />
          {errores.problema && <p className="text-sm text-destructive">{errores.problema}</p>}
        </div>
        <div className="flex flex-col gap-1.5">
          <Label htmlFor="t-solucion">Qué se hizo</Label>
          <Textarea
            id="t-solucion"
            rows={2}
            maxLength={10000}
            value={solucion}
            aria-invalid={!!errores.solucion || undefined}
            onChange={(e) => setSolucion(e.target.value)}
          />
          {errores.solucion && <p className="text-sm text-destructive">{errores.solucion}</p>}
        </div>
        <div className="flex justify-end gap-2">
          <Button
            variant="outline"
            disabled={enviando}
            onClick={() => {
              setResolviendo(false)
              setErrores({})
            }}
          >
            Cancelar
          </Button>
          <Button disabled={enviando} onClick={resolver}>
            {enviando ? 'Guardando…' : 'Marcar resuelto'}
          </Button>
        </div>
      </SheetFooter>
    )
  }

  if (!d.puede.comentar && !puedeResolver) {
    return null
  }

  return (
    <SheetFooter className="border-t">
      {d.puede.comentar && (
        <div className="flex flex-col gap-1.5">
          <Textarea
            rows={2}
            maxLength={10000}
            aria-label="Mensaje"
            placeholder={interna ? 'Nota solo para TI…' : 'Escribe una respuesta…'}
            value={texto}
            aria-invalid={!!errores.cuerpo || undefined}
            onChange={(e) => {
              setTexto(e.target.value)
              setErrores({})
            }}
          />
          {errores.cuerpo && <p className="text-sm text-destructive">{errores.cuerpo}</p>}
        </div>
      )}
      <div className="flex flex-wrap items-center gap-2">
        {d.puede.comentar && d.puede.notaInterna && (
          <label className="flex items-center gap-1.5 text-xs text-muted-foreground">
            <input
              type="checkbox"
              checked={interna}
              onChange={(e) => setInterna(e.target.checked)}
            />
            Nota interna
          </label>
        )}
        <span className="flex-1" />
        {puedeResolver && (
          <Button
            variant="outline"
            disabled={enviando}
            onClick={() => {
              setProblema(t.problema ?? '')
              setSolucion('')
              setErrores({})
              setResolviendo(true)
            }}
          >
            Marcar resuelto
          </Button>
        )}
        {d.puede.comentar && (
          <Button disabled={enviando} onClick={responder}>
            {enviando ? 'Enviando…' : interna ? 'Guardar nota' : 'Responder'}
          </Button>
        )}
      </div>
    </SheetFooter>
  )
}

/** Los archivos del reporte o de un mensaje: las imágenes se ven en miniatura; el resto se descarga */
function Adjuntos({ ticketId, adjuntos }: { ticketId: number; adjuntos: AdjuntoTicket[] }) {
  if (!adjuntos.length) return null
  const url = (a: AdjuntoTicket, descargar = false) =>
    urlApi(`${API_TICKETS}/${ticketId}/adjuntos/${a.id}${descargar ? '?descargar=1' : ''}`)
  return (
    <div className="mt-1.5 flex flex-wrap gap-1.5">
      {adjuntos.map((a) =>
        a.esImagen ? (
          <a key={a.id} href={url(a, true)} download={a.nombre} title={`Descargar ${a.nombre}`}>
            <img
              src={url(a)}
              alt={a.nombre}
              className="size-16 rounded-md object-cover outline outline-1 -outline-offset-1 outline-black/10 dark:outline-white/10"
            />
          </a>
        ) : (
          <a
            key={a.id}
            href={url(a, true)}
            download={a.nombre}
            className="inline-flex max-w-full items-center gap-1 truncate rounded-full border bg-background px-2 py-0.5 text-xs hover:bg-muted"
          >
            <Paperclip className="size-3" aria-hidden />
            {a.nombre}
          </a>
        ),
      )}
    </div>
  )
}

function Aviso({ texto }: { texto: string }) {
  return (
    <div className="mt-6 grid place-items-center gap-2 text-center" role="alert">
      <AlertCircle className="size-6 text-muted-foreground" aria-hidden />
      <p className="text-sm text-pretty">{texto}</p>
    </div>
  )
}
