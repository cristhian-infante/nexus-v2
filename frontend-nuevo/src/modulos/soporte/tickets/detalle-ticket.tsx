import { useEffect, useRef, useState } from 'react'
import { useQuery, useQueryClient } from '@tanstack/react-query'
import { toast } from 'sonner'
import {
  AlertCircle,
  Archive,
  Check,
  ChevronDown,
  CircleCheck,
  ClockArrowDown,
  Copy,
  Ellipsis,
  FileText,
  Flag,
  Laptop,
  Link2,
  Lock,
  Paperclip,
  Play,
  RotateCcw,
  Send,
  X,
} from 'lucide-react'
import { VisorFotos } from '@/compartido/visor-fotos'
import { VisorDocumento, type DocumentoAbierto } from '@/compartido/visor-documento'
import { Button } from '@/components/ui/button'
import {
  Command,
  CommandEmpty,
  CommandGroup,
  CommandInput,
  CommandItem,
  CommandList,
} from '@/components/ui/command'
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuLabel,
  DropdownMenuRadioGroup,
  DropdownMenuRadioItem,
  DropdownMenuSeparator,
  DropdownMenuSub,
  DropdownMenuSubContent,
  DropdownMenuSubTrigger,
  DropdownMenuTrigger,
} from '@/components/ui/dropdown-menu'
import { Label } from '@/components/ui/label'
import { Popover, PopoverContent, PopoverTrigger } from '@/components/ui/popover'
import { Skeleton } from '@/components/ui/skeleton'
import { Textarea } from '@/components/ui/textarea'
import { useConfirmar } from '@/compartido/confirmar'
import { parteJson } from '@/compartido/formulario'
import { useVistaRapida } from '@/compartido/vista-rapida'
import { api, ErrorApi, urlApi } from '@/nucleo/api'
import { fecha } from '@/nucleo/formato'
import { useSesion } from '@/nucleo/sesion'
import { cn } from '@/lib/utils'
import {
  API_TICKETS,
  ESTADOS_ABIERTOS,
  PRIORIDADES,
  hitoDelTicket,
  consultaTicket,
  type AdjuntoTicket,
  type DetalleTicket,
  type TecnicoConCarga,
} from './modelo'
import { ElegirRespuesta } from './respuestas-rapidas'
import { Avatar, BarraDePlazo, EstadoDeTicket, IconoCategoria, PuntoDePrioridad } from './piezas'

/** Atajos de la bandeja que el ticket abierto atiende (A: asignar, R: responder) */
export const EVENTO_ASIGNAR = 'nexus:ticket-asignar'
export const EVENTO_RESPONDER = 'nexus:ticket-responder'

const fechaHora = (iso: string) => `${fecha(iso)} ${iso.slice(11, 16)}`

/**
 * El ticket abierto: se lee y se atiende sin salir de la pantalla. Lo usan la bandeja (al lado de la lista) y la vista
 * rápida (?ver=ticket:ID). Lo que se puede hacer sale de `puede` (lo decide el backend).
 */
export function DetalleDeTicket({
  id,
  carga,
  alCambiar,
  conCierre = false,
}: {
  id: number
  /** Va en un panel con su botón de cerrar arriba a la derecha: se le deja sitio */
  conCierre?: boolean
  /** Los técnicos con su carga (la bandeja la tiene): al asignar se muestran de menos a más ocupado */
  carga?: TecnicoConCarga[]
  /** Algo cambió (estado, responsable…): la bandeja se refresca */
  alCambiar?: () => void
}) {
  const queryClient = useQueryClient()
  const detalle = useQuery({ ...consultaTicket(String(id)), refetchInterval: 5_000 })
  const [confirmar, dialogo] = useConfirmar()
  const d = detalle.data

  const actualizar = (nuevo: DetalleTicket) => {
    queryClient.setQueryData(consultaTicket(String(id)).queryKey, nuevo)
    void queryClient.invalidateQueries({ queryKey: ['tickets', 'bandeja'] })
    void queryClient.invalidateQueries({ queryKey: ['equipos'] })
    alCambiar?.()
  }

  /** Una acción del ticket: el backend responde el detalle actualizado */
  const hacer = async (pedido: () => Promise<DetalleTicket>, aviso: string | null) => {
    try {
      actualizar(await pedido())
      if (aviso) toast.success(aviso)
      return true
    } catch (e) {
      toast.error(ErrorApi.desde(e).message)
      return false
    }
  }

  if (detalle.isError) {
    const error = ErrorApi.desde(detalle.error)
    return (
      <div className="grid flex-1 place-items-center p-6 text-center" role="alert">
        <div className="flex flex-col items-center gap-2">
          <AlertCircle className="size-6 text-muted-foreground" aria-hidden />
          <p className="text-sm text-pretty">
            {error.estado === 403
              ? 'No tienes permiso para ver este ticket.'
              : error.estado === 404
                ? 'Este ticket ya no existe.'
                : error.message}
          </p>
        </div>
      </div>
    )
  }
  if (!d) {
    return (
      <div className="flex flex-col gap-3 p-4">
        <Skeleton className="h-5 w-32" />
        <Skeleton className="h-6 w-3/4" />
        <Skeleton className="h-10 w-full" />
        <Skeleton className="h-24 w-full" />
        <Skeleton className="h-16 w-2/3 self-end" />
      </div>
    )
  }

  const t = d.ticket
  const abierto = ESTADOS_ABIERTOS.includes(t.estado)
  const esTi = !!d.puede.verNotasInternas
  const base = `${API_TICKETS}/${t.id}`

  const copiarEnlace = () => {
    void navigator.clipboard
      .writeText(`${window.location.origin}/soporte/tickets?t=${t.id}`)
      .then(() => toast.success('Enlace copiado.'))
  }

  const cerrarSinConfirmar = async () => {
    const si = await confirmar({
      titulo: `Cerrar ${t.codigo}`,
      mensaje:
        'Se cierra sin esperar a que quien reportó confirme (p. ej., se fue o es un duplicado). Se le avisa.',
      textoConfirmar: 'Cerrar ticket',
    })
    if (si) {
      await hacer(() => api.patch<DetalleTicket>(base, { estado: 'cerrado' }), 'Ticket cerrado.')
    }
  }

  const prioridades = (
    <DropdownMenuRadioGroup
      value={t.prioridad}
      onValueChange={(p) =>
        void hacer(
          () => api.patch<DetalleTicket>(base, { prioridad: p }),
          'Prioridad cambiada: los plazos se recalcularon.',
        )
      }
    >
      {PRIORIDADES.map((p) => (
        <DropdownMenuRadioItem key={p.valor} value={p.valor}>
          <PuntoDePrioridad prioridad={p.valor} />
          {p.titulo}
        </DropdownMenuRadioItem>
      ))}
    </DropdownMenuRadioGroup>
  )

  return (
    <div className="flex min-h-0 flex-1 flex-col">
      {dialogo}
      <header className={cn('flex flex-col gap-2 border-b px-4 pt-3 pb-3', conCierre && 'pr-14')}>
        <div className="flex items-center gap-2">
          <span className="font-mono text-sm font-semibold">{t.codigo}</span>
          <EstadoDeTicket estado={t.estado} etiqueta={t.estadoEtiqueta} />
          <span className="flex-1" />
          {d.puede.gestionar && (
            <DropdownMenu>
              <DropdownMenuTrigger asChild>
                <Button variant="ghost" size="icon" className="size-8" aria-label="Más acciones">
                  <Ellipsis aria-hidden />
                </Button>
              </DropdownMenuTrigger>
              <DropdownMenuContent align="end" className="w-60">
                {conCierre ? (
                  // En el panel del celular un submenú al costado no cabe
                  <>
                    <DropdownMenuLabel>Prioridad</DropdownMenuLabel>
                    {prioridades}
                    <DropdownMenuSeparator />
                  </>
                ) : (
                  <DropdownMenuSub>
                    <DropdownMenuSubTrigger>
                      <Flag aria-hidden />
                      Cambiar prioridad
                    </DropdownMenuSubTrigger>
                    <DropdownMenuSubContent>{prioridades}</DropdownMenuSubContent>
                  </DropdownMenuSub>
                )}
                {t.estado === 'en_progreso' && (
                  <DropdownMenuItem
                    onSelect={() =>
                      void hacer(
                        () => api.patch<DetalleTicket>(base, { estado: 'esperando_usuario' }),
                        'Esperando al usuario: el plazo queda en pausa.',
                      )
                    }
                  >
                    <ClockArrowDown aria-hidden />
                    Pasar a Esperando usuario
                  </DropdownMenuItem>
                )}
                <DropdownMenuItem onSelect={copiarEnlace}>
                  <Link2 aria-hidden />
                  Copiar enlace
                </DropdownMenuItem>
                {d.puede.cerrar && (
                  <>
                    <DropdownMenuSeparator />
                    <DropdownMenuItem
                      variant="destructive"
                      disabled={!t.solucion}
                      onSelect={() => void cerrarSinConfirmar()}
                    >
                      <Archive aria-hidden />
                      {t.solucion ? 'Cerrar sin confirmación' : 'Cerrar (primero resuélvelo)'}
                    </DropdownMenuItem>
                  </>
                )}
              </DropdownMenuContent>
            </DropdownMenu>
          )}
        </div>
        <h2 className="text-base leading-snug font-semibold text-balance">{t.titulo}</h2>
        <div className="flex flex-wrap gap-1.5">
          <span className="inline-flex items-center gap-1.5 rounded-full border px-2 py-0.5 text-[11px] text-muted-foreground">
            <PuntoDePrioridad prioridad={t.prioridad} />
            Prioridad {t.prioridadEtiqueta.toLowerCase()}
          </span>
          {t.categoria && (
            <span className="inline-flex items-center gap-1 rounded-full border px-2 py-0.5 text-[11px] text-muted-foreground">
              <IconoCategoria icono={t.categoriaIcono} className="size-3" />
              {t.categoria}
            </span>
          )}
          {(t.moduloSiga || t.aplicacion) && (
            <span className="rounded-full border px-2 py-0.5 text-[11px] text-muted-foreground">
              {t.moduloSiga ?? t.aplicacion}
              {t.actualizacionSiga ? ` · ${t.actualizacionSiga}` : ''}
            </span>
          )}
        </div>
        {esTi && abierto && <BarraDePlazo creadoEn={t.creadoEn} sla={t.sla?.resolucion ?? null} />}
        {!esTi && <Avance estado={t.estado} />}
        <dl className="mt-1 grid grid-cols-2 gap-3 text-sm">
          <div className="min-w-0">
            <dt className="text-xs text-muted-foreground">Reportó</dt>
            <dd className="truncate">{t.creador ?? '—'}</dd>
            <dd className="text-xs text-muted-foreground tabular-nums">
              {t.sede ? `${t.sede} · ` : ''}
              {fechaHora(t.creadoEn)}
            </dd>
          </div>
          <div className="min-w-0">
            <dt className="text-xs text-muted-foreground">Lo atiende</dt>
            <dd className="mt-0.5">
              {d.puede.asignar ? (
                <ElegirTecnico
                  detalle={d}
                  carga={carga}
                  alElegir={(asignadoId) =>
                    hacer(
                      () => api.post<DetalleTicket>(`${base}/asignar`, { asignadoId }),
                      asignadoId ? 'Ticket asignado.' : 'Se quitó el responsable.',
                    )
                  }
                />
              ) : (
                <span className="flex items-center gap-1.5">
                  {t.asignado && <Avatar nombre={t.asignado} id={t.asignadoId} />}
                  <span className="truncate">{t.asignado ?? 'Sin técnico asignado'}</span>
                </span>
              )}
            </dd>
          </div>
        </dl>
      </header>

      <div className="flex min-h-0 flex-1 flex-col gap-4 overflow-y-auto px-4 py-3">
        <EquipoDelTicket detalle={d} />

        {!esTi && t.estado === 'resuelto' && (
          <ConfirmarSolucion
            detalle={d}
            alConfirmar={() =>
              hacer(
                () => api.post<DetalleTicket>(`${base}/confirmar`, {}),
                '¡Gracias! El ticket quedó cerrado.',
              )
            }
            alReabrir={(motivo) =>
              hacer(
                () => api.post<DetalleTicket>(`${base}/reabrir`, { motivo }),
                'Ticket reabierto: TI ya fue avisado.',
              )
            }
          />
        )}

        {t.solucion && (
          <section
            aria-label="Solución"
            className="rounded-lg border border-emerald-500/30 bg-emerald-500/5 px-3 py-2 text-sm"
          >
            <p className="flex items-center gap-1.5 text-[11px] font-medium tracking-wide text-emerald-700 uppercase dark:text-emerald-400">
              <CircleCheck className="size-3.5" aria-hidden />
              Solución
            </p>
            {t.problema && (
              <p className="mt-1 text-pretty">
                <span className="text-muted-foreground">Problema: </span>
                {t.problema}
              </p>
            )}
            <p className="mt-0.5 text-pretty whitespace-pre-line">{t.solucion}</p>
          </section>
        )}

        <Conversacion detalle={d} />
      </div>

      <Atender detalle={d} hacer={hacer} />
    </div>
  )
}

/** Para quien reportó: en qué va su ticket */
function Avance({ estado }: { estado: DetalleTicket['ticket']['estado'] }) {
  const paso = { nuevo: 0, en_progreso: 1, esperando_usuario: 1, resuelto: 2, cerrado: 3 }[estado]
  return (
    <ol className="mt-1 grid grid-cols-4 gap-1" aria-label="Avance del ticket">
      {['Recibido', 'En atención', 'Resuelto', 'Cerrado'].map((p, i) => (
        <li key={p} className="text-[11px] text-muted-foreground">
          <span
            className={cn('block h-1 rounded-full', i <= paso ? 'bg-primary' : 'bg-muted')}
            aria-hidden
          />
          <span className={cn('mt-1 block', i <= paso && 'text-foreground')}>
            {p}
            <span className="sr-only">{i <= paso ? ': hecho' : ': pendiente'}</span>
          </span>
        </li>
      ))}
    </ol>
  )
}

/** Asignar: los técnicos con buscador y, si se conoce, su carga (de menos a más ocupado) */
function ElegirTecnico({
  detalle: d,
  carga,
  alElegir,
}: {
  detalle: DetalleTicket
  carga?: TecnicoConCarga[]
  alElegir: (asignadoId: number | null) => Promise<boolean>
}) {
  const [abierto, setAbierto] = useState(false)
  const t = d.ticket
  const activos = new Map(carga?.map((c) => [c.id, c.activos]))
  const tecnicos = [...d.tecnicos].sort(
    (a, b) => (activos.get(a.id) ?? 0) - (activos.get(b.id) ?? 0) || a.name.localeCompare(b.name),
  )
  const menosCarga = carga?.length ? tecnicos[0]?.id : undefined

  useEffect(() => {
    const abrir = () => setAbierto(true)
    window.addEventListener(EVENTO_ASIGNAR, abrir)
    return () => window.removeEventListener(EVENTO_ASIGNAR, abrir)
  }, [])

  return (
    <Popover open={abierto} onOpenChange={setAbierto}>
      <PopoverTrigger asChild>
        <Button variant="outline" size="sm" className="h-8 max-w-full gap-1.5 px-2">
          <Avatar nombre={t.asignado} id={t.asignadoId} className="size-5 text-[9px]" />
          <span className="truncate">{t.asignado ?? 'Asignar'}</span>
          <ChevronDown className="text-muted-foreground" aria-hidden />
        </Button>
      </PopoverTrigger>
      <PopoverContent className="w-80 p-0" align="end">
        <Command>
          <CommandInput placeholder="Buscar técnico" />
          <CommandList>
            <CommandEmpty>Nadie coincide.</CommandEmpty>
            <CommandGroup heading={carga?.length ? 'Por carga de trabajo' : 'Técnicos'}>
              {tecnicos.map((tec) => (
                <CommandItem
                  key={tec.id}
                  value={tec.name}
                  onSelect={() => {
                    setAbierto(false)
                    if (tec.id !== t.asignadoId) void alElegir(tec.id)
                  }}
                >
                  <Avatar nombre={tec.name} id={tec.id} className="size-5 text-[9px]" />
                  <span className="flex-1 truncate">{tec.name}</span>
                  {tec.id === menosCarga && (
                    <span className="rounded-full bg-emerald-500/10 px-1.5 text-[10px] text-emerald-700 dark:text-emerald-400">
                      menos carga
                    </span>
                  )}
                  {activos.has(tec.id) && (
                    <span className="text-xs text-muted-foreground tabular-nums">
                      {activos.get(tec.id)}
                    </span>
                  )}
                  {tec.id === t.asignadoId && <Check aria-hidden />}
                </CommandItem>
              ))}
            </CommandGroup>
            {t.asignadoId && (
              <CommandGroup>
                <CommandItem
                  value="quitar responsable"
                  onSelect={() => {
                    setAbierto(false)
                    void alElegir(null)
                  }}
                >
                  <X aria-hidden />
                  Quitar responsable
                </CommandItem>
              </CommandGroup>
            )}
          </CommandList>
        </Command>
      </PopoverContent>
    </Popover>
  )
}

/** El equipo del ticket: se abre en vista rápida; TI ve sus accesos remotos para conectarse */
function EquipoDelTicket({ detalle: d }: { detalle: DetalleTicket }) {
  const { abrir } = useVistaRapida()
  const equipo = d.ticket.equipo
  if (!equipo) return null
  const remota = d.conexionRemota
  return (
    <section
      aria-label="Equipo del ticket"
      className="flex flex-col gap-2 rounded-lg border px-3 py-2"
    >
      <div className="flex items-center gap-2">
        <Laptop className="size-4 shrink-0 text-muted-foreground" aria-hidden />
        <div className="min-w-0 flex-1">
          <button
            type="button"
            className="font-mono text-sm font-medium hover:underline"
            onClick={() => abrir('equipo', equipo.etiqueta)}
          >
            {equipo.etiqueta}
          </button>
          <p className="truncate text-xs text-muted-foreground">
            {[equipo.tipo, equipo.modelo, remota?.nombrePc, remota?.ip].filter(Boolean).join(' · ')}
          </p>
        </div>
      </div>
      {remota && remota.accesos.length > 0 && (
        <div className="flex flex-wrap gap-1.5">
          {remota.accesos.map((a) => (
            <Button
              key={a.herramienta}
              variant="secondary"
              size="sm"
              className="h-7 gap-1.5 px-2 text-xs"
              onClick={() =>
                void navigator.clipboard
                  .writeText(a.codigo)
                  .then(() => toast.success(`ID de ${a.herramienta} copiado.`))
              }
            >
              {a.herramienta}
              <span className="font-mono">{a.codigo}</span>
              <Copy className="size-3" aria-hidden />
            </Button>
          ))}
        </div>
      )}
    </section>
  )
}

/** Quien reportó confirma la solución, o la reabre diciendo por qué */
function ConfirmarSolucion({
  detalle: d,
  alConfirmar,
  alReabrir,
}: {
  detalle: DetalleTicket
  alConfirmar: () => Promise<boolean>
  alReabrir: (motivo: string) => Promise<boolean>
}) {
  const [reabriendo, setReabriendo] = useState(false)
  const [motivo, setMotivo] = useState('')
  const [error, setError] = useState<string | null>(null)
  const [enviando, setEnviando] = useState(false)
  const cierre = d.ticket.cierreAutomaticoEn

  return (
    <section
      aria-label="¿Se solucionó?"
      className="rounded-lg border border-emerald-500/30 bg-emerald-500/5 p-3"
    >
      <p className="flex items-center gap-1.5 font-medium text-emerald-800 dark:text-emerald-300">
        <CircleCheck className="size-4" aria-hidden />
        ¿Se solucionó?
      </p>
      {cierre && (
        <p className="mt-0.5 text-xs text-muted-foreground">
          Si no respondes, se cierra solo el {fecha(cierre)}.
        </p>
      )}
      {reabriendo ? (
        <div className="mt-2 flex flex-col gap-2">
          <Label htmlFor="t-motivo">¿Qué sigue fallando?</Label>
          <Textarea
            id="t-motivo"
            rows={2}
            maxLength={2000}
            value={motivo}
            aria-invalid={!!error || undefined}
            onChange={(e) => {
              setMotivo(e.target.value)
              setError(null)
            }}
          />
          {error && <p className="text-sm text-destructive">{error}</p>}
          <div className="flex justify-end gap-2">
            <Button variant="outline" size="sm" onClick={() => setReabriendo(false)}>
              Cancelar
            </Button>
            <Button
              size="sm"
              disabled={enviando}
              onClick={async () => {
                if (motivo.trim().length < 5) {
                  setError('Cuéntanos en una frase qué sigue fallando.')
                  return
                }
                setEnviando(true)
                if (await alReabrir(motivo)) setReabriendo(false)
                setEnviando(false)
              }}
            >
              <RotateCcw aria-hidden />
              Reabrir
            </Button>
          </div>
        </div>
      ) : (
        d.puede.confirmar && (
          <div className="mt-2 flex flex-wrap gap-2">
            <Button
              size="sm"
              disabled={enviando}
              onClick={async () => {
                setEnviando(true)
                await alConfirmar()
                setEnviando(false)
              }}
            >
              <Check aria-hidden />
              Sí, cerrar
            </Button>
            {d.puede.reabrir && (
              <Button variant="outline" size="sm" onClick={() => setReabriendo(true)}>
                No, sigue fallando
              </Button>
            )}
          </div>
        )
      )}
    </section>
  )
}

/** La descripción, los mensajes y los cambios (estado, responsable…) en una sola línea de tiempo */
function Conversacion({ detalle: d }: { detalle: DetalleTicket }) {
  const t = d.ticket
  const finRef = useRef<HTMLDivElement>(null)
  const entradas = [
    ...d.comentarios.map((c) => ({ tipo: 'mensaje' as const, fecha: c.creadoEn, c })),
    ...d.historial.flatMap((h) => {
      const hito = hitoDelTicket(h)
      return hito ? [{ tipo: 'cambio' as const, fecha: h.creadoEn, h, hito }] : []
    }),
  ].sort((a, b) => a.fecha.localeCompare(b.fecha))

  useEffect(() => {
    finRef.current?.scrollIntoView?.({ block: 'end' })
  }, [d.comentarios.length])

  return (
    <section aria-label="Conversación" className="flex flex-col gap-2">
      <div className="max-w-[92%] self-start rounded-xl bg-muted px-3 py-2 text-sm">
        <p className="mb-0.5 text-[11px] text-muted-foreground tabular-nums">
          {t.creador ?? '—'} · {fechaHora(t.creadoEn)}
        </p>
        <p className="text-pretty whitespace-pre-line">{t.descripcion || 'Sin descripción.'}</p>
        <Adjuntos ticketId={t.id} adjuntos={t.adjuntos} />
      </div>
      {entradas.map((e) =>
        e.tipo === 'cambio' ? (
          <p
            key={`h${e.h.id}`}
            className="my-1 inline-flex items-center gap-1.5 self-center rounded-full border bg-background px-2.5 py-0.5 text-center text-xs text-muted-foreground"
          >
            <e.hito.icono className="size-3.5 shrink-0" aria-hidden />
            <span className="text-pretty">{e.hito.texto}</span>
            <span className="tabular-nums">· {fechaHora(e.h.creadoEn)}</span>
          </p>
        ) : (
          <div
            key={`c${e.c.id}`}
            className={cn(
              'max-w-[92%] rounded-xl px-3 py-2 text-sm',
              e.c.esMio ? 'self-end' : 'self-start',
              e.c.esInterno
                ? 'border border-dashed border-amber-500/50 bg-amber-500/10'
                : e.c.esMio
                  ? 'bg-primary/10'
                  : 'bg-muted',
            )}
          >
            <p className="mb-0.5 flex items-center gap-1 text-[11px] text-muted-foreground tabular-nums">
              {e.c.esInterno && <Lock className="size-3" aria-hidden />}
              {e.c.esInterno ? 'Nota interna · ' : ''}
              {e.c.esMio ? 'Tú' : (e.c.autor ?? '—')} · {fechaHora(e.c.creadoEn)}
            </p>
            {e.c.cuerpo && <p className="text-pretty whitespace-pre-line">{e.c.cuerpo}</p>}
            <Adjuntos ticketId={t.id} adjuntos={e.c.adjuntos} />
          </div>
        ),
      )}
      <div ref={finRef} />
    </section>
  )
}

/** Abajo: iniciar la atención, responder (o nota interna, con archivos) y resolver */
function Atender({
  detalle: d,
  hacer,
}: {
  detalle: DetalleTicket
  hacer: (pedido: () => Promise<DetalleTicket>, aviso: string | null) => Promise<boolean>
}) {
  const t = d.ticket
  const base = `${API_TICKETS}/${t.id}`
  const [texto, setTexto] = useState('')
  const [interna, setInterna] = useState(false)
  const [archivos, setArchivos] = useState<File[]>([])
  const [resolviendo, setResolviendo] = useState(false)
  const [problema, setProblema] = useState('')
  const [solucion, setSolucion] = useState('')
  const [errores, setErrores] = useState<Record<string, string>>({})
  const [enviando, setEnviando] = useState(false)
  const cuadro = useRef<HTMLTextAreaElement>(null)
  const elegir = useRef<HTMLInputElement>(null)
  const limites = d.limitesAdjuntos
  const { usuario } = useSesion()
  const puedeResolver = !!d.puede.gestionar && ESTADOS_ABIERTOS.includes(t.estado)

  useEffect(() => {
    const enfocar = () => cuadro.current?.focus()
    window.addEventListener(EVENTO_RESPONDER, enfocar)
    return () => window.removeEventListener(EVENTO_RESPONDER, enfocar)
  }, [])

  const agregar = (nuevos: File[]) => {
    const maximo = limites?.maxArchivos ?? 5
    const pesados = nuevos.filter((f) => limites && f.size > limites.maxKb * 1024)
    if (pesados.length) {
      toast.error(`${pesados[0].name} pesa más de ${Math.round((limites?.maxKb ?? 0) / 1024)} MB.`)
    }
    const lista = [...archivos, ...nuevos.filter((f) => !pesados.includes(f))]
    if (lista.length > maximo) toast.error(`Hasta ${maximo} archivos por mensaje.`)
    setArchivos(lista.slice(0, maximo))
  }

  const enviar = async (accion: () => Promise<DetalleTicket>, aviso: string | null) => {
    setEnviando(true)
    try {
      const ok = await hacer(accion, aviso)
      return ok
    } finally {
      setEnviando(false)
    }
  }

  const responder = async () => {
    if (!texto.trim() && !archivos.length) {
      setErrores({ cuerpo: 'Escribe un mensaje o adjunta un archivo.' })
      return
    }
    const datos = new FormData()
    datos.append('datos', parteJson({ cuerpo: texto, esInterno: interna }))
    archivos.forEach((f) => datos.append('adjuntos', f))
    if (
      await enviar(
        () => api.post<DetalleTicket>(`${base}/comentarios`, datos),
        // El mensaje ya aparece en la conversación
        null,
      )
    ) {
      setTexto('')
      setArchivos([])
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
        t.equipo ? 'Ticket resuelto. Queda en el soporte del equipo.' : 'Ticket resuelto.',
      )
    ) {
      setResolviendo(false)
    }
  }

  if (d.puede.tomar && t.estado === 'nuevo') {
    return (
      <footer className="flex items-center gap-3 border-t px-4 py-3">
        <p className="flex-1 text-xs text-pretty text-muted-foreground">
          Inicia la atención para conversar con quien lo reportó. El plazo de respuesta corre.
        </p>
        <Button
          disabled={enviando}
          onClick={() => void enviar(() => api.post<DetalleTicket>(`${base}/tomar`, {}), null)}
        >
          <Play aria-hidden />
          Iniciar atención
        </Button>
      </footer>
    )
  }

  if (resolviendo) {
    return (
      <footer className="flex flex-col gap-2 border-t px-4 py-3">
        <p className="text-sm font-medium">Resolver {t.codigo}</p>
        <div className="flex flex-col gap-1">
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
        <div className="flex flex-col gap-1">
          <Label htmlFor="t-solucion">Qué se hizo</Label>
          <Textarea
            id="t-solucion"
            rows={2}
            maxLength={10000}
            placeholder={t.equipo ? 'Queda en el historial de soporte del equipo' : undefined}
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
          <Button disabled={enviando} onClick={() => void resolver()}>
            <Check aria-hidden />
            {enviando ? 'Guardando…' : 'Marcar resuelto'}
          </Button>
        </div>
      </footer>
    )
  }

  if (!d.puede.comentar && !puedeResolver) {
    return null
  }

  return (
    <footer className="flex flex-col gap-2 border-t px-4 py-3">
      {d.puede.comentar && (
        <>
          {d.puede.notaInterna && (
            <div className="flex gap-1" role="tablist" aria-label="Tipo de mensaje">
              {[
                { valor: false, titulo: 'Responder' },
                { valor: true, titulo: 'Nota interna' },
              ].map((o) => (
                <button
                  key={o.titulo}
                  type="button"
                  role="tab"
                  aria-selected={interna === o.valor}
                  onClick={() => setInterna(o.valor)}
                  className={cn(
                    'inline-flex items-center gap-1 rounded-md px-2.5 py-1 text-xs transition-colors',
                    interna === o.valor
                      ? o.valor
                        ? 'bg-amber-500/15 font-medium text-amber-800 dark:text-amber-300'
                        : 'bg-muted font-medium'
                      : 'text-muted-foreground hover:bg-muted',
                  )}
                >
                  {o.valor && <Lock className="size-3" aria-hidden />}
                  {o.titulo}
                </button>
              ))}
            </div>
          )}
          <Textarea
            ref={cuadro}
            rows={2}
            maxLength={10000}
            aria-label="Mensaje"
            placeholder={
              interna
                ? 'Solo la ve TI…'
                : t.estado === 'nuevo'
                  ? 'Agrega un dato o una foto…'
                  : 'Escribe una respuesta…'
            }
            className={cn(
              'max-h-40 min-h-16',
              interna && 'border-amber-500/40 bg-amber-500/5 dark:bg-amber-500/5',
            )}
            value={texto}
            aria-invalid={!!errores.cuerpo || undefined}
            onChange={(e) => {
              setTexto(e.target.value)
              setErrores({})
            }}
            onPaste={(e) => {
              const imagenes = [...e.clipboardData.files].filter((f) => f.type.startsWith('image/'))
              if (imagenes.length) {
                e.preventDefault()
                agregar(imagenes)
              }
            }}
            onKeyDown={(e) => {
              if (e.key === 'Enter' && (e.ctrlKey || e.metaKey)) {
                e.preventDefault()
                void responder()
              }
            }}
          />
          {errores.cuerpo && <p className="text-sm text-destructive">{errores.cuerpo}</p>}
          {archivos.length > 0 && (
            <ul className="flex flex-wrap gap-1.5" aria-label="Archivos para enviar">
              {archivos.map((f, i) => (
                <li
                  key={`${f.name}-${i}`}
                  className="inline-flex max-w-48 items-center gap-1 rounded-full border bg-background py-0.5 pr-1 pl-2 text-xs"
                >
                  <span className="truncate">{f.name}</span>
                  <button
                    type="button"
                    className="grid size-4 place-items-center rounded-full hover:bg-muted"
                    aria-label={`Quitar ${f.name}`}
                    onClick={() => setArchivos(archivos.filter((_, j) => j !== i))}
                  >
                    <X className="size-3" aria-hidden />
                  </button>
                </li>
              ))}
            </ul>
          )}
        </>
      )}
      <div className="flex items-center gap-2">
        {d.puede.comentar && (
          <>
            <input
              ref={elegir}
              type="file"
              multiple
              hidden
              accept={limites?.extensiones.map((x) => `.${x}`).join(',')}
              onChange={(e) => {
                agregar([...(e.target.files ?? [])])
                e.target.value = ''
              }}
            />
            <Button
              variant="ghost"
              size="icon"
              className="size-8"
              aria-label="Adjuntar archivos"
              onClick={() => elegir.current?.click()}
            >
              <Paperclip aria-hidden />
            </Button>
            {d.puede.notaInterna && (
              <ElegirRespuesta
                datos={{ nombre: t.creador, codigo: t.codigo, tecnico: usuario.nombre }}
                textoActual={texto}
                alElegir={(respuesta) => {
                  setTexto((previo) =>
                    previo.trim() ? `${previo.trimEnd()}\n\n${respuesta}` : respuesta,
                  )
                  setErrores({})
                  cuadro.current?.focus()
                }}
              />
            )}
          </>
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
            <CircleCheck aria-hidden />
            Resolver
          </Button>
        )}
        {d.puede.comentar && (
          <Button disabled={enviando} onClick={() => void responder()}>
            <Send aria-hidden />
            {enviando ? 'Enviando…' : interna ? 'Guardar nota' : 'Enviar'}
          </Button>
        )}
      </div>
    </footer>
  )
}

/** Los archivos del reporte o de un mensaje: las imágenes en miniatura; el resto se descarga */
function Adjuntos({ ticketId, adjuntos }: { ticketId: number; adjuntos: AdjuntoTicket[] }) {
  const [foto, setFoto] = useState<number | null>(null)
  const [documento, setDocumento] = useState<DocumentoAbierto | null>(null)
  if (!adjuntos.length) return null
  const ruta = (a: AdjuntoTicket) => `${API_TICKETS}/${ticketId}/adjuntos/${a.id}`
  const imagenes = adjuntos.filter((a) => a.esImagen)
  const esPdf = (a: AdjuntoTicket) => a.nombre.toLowerCase().endsWith('.pdf')
  const chip =
    'inline-flex max-w-full items-center gap-1 truncate rounded-full border bg-background px-2 py-0.5 text-xs hover:bg-muted'
  return (
    <div className="mt-1.5 flex flex-wrap gap-1.5">
      {imagenes.map((a, i) => (
        <button
          key={a.id}
          type="button"
          onClick={() => setFoto(i)}
          title={`Ver ${a.nombre}`}
          className="rounded-md transition-opacity hover:opacity-80"
        >
          <img
            src={urlApi(ruta(a))}
            alt={a.nombre}
            className="size-16 rounded-md object-cover outline outline-1 -outline-offset-1 outline-black/10 dark:outline-white/10"
          />
        </button>
      ))}
      {adjuntos
        .filter((a) => !a.esImagen)
        .map((a) =>
          esPdf(a) ? (
            <button
              key={a.id}
              type="button"
              className={chip}
              onClick={() => setDocumento({ ruta: ruta(a), titulo: a.nombre })}
            >
              <FileText className="size-3" aria-hidden />
              {a.nombre}
            </button>
          ) : (
            <a
              key={a.id}
              href={urlApi(`${ruta(a)}?descargar=1`)}
              download={a.nombre}
              className={chip}
            >
              <Paperclip className="size-3" aria-hidden />
              {a.nombre}
            </a>
          ),
        )}
      <VisorFotos
        fotos={imagenes.map((a) => ({ url: urlApi(ruta(a)), titulo: a.nombre, nombre: a.nombre }))}
        indice={foto}
        alCambiar={setFoto}
      />
      <VisorDocumento documento={documento} alCerrar={() => setDocumento(null)} />
    </div>
  )
}
