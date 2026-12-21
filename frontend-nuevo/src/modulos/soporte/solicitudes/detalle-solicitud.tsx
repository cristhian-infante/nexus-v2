import { useState } from 'react'
import { useQuery, useQueryClient } from '@tanstack/react-query'
import {
  AlertCircle,
  AlertTriangle,
  BellRing,
  Check,
  ChevronDown,
  Circle,
  CircleCheck,
  Ellipsis,
  FileText,
  Hourglass,
  Laptop,
  Play,
  RotateCcw,
  Truck,
  X,
} from 'lucide-react'
import { toast } from 'sonner'
import { Button } from '@/components/ui/button'
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog'
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuLabel,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from '@/components/ui/dropdown-menu'
import { Label } from '@/components/ui/label'
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@/components/ui/select'
import { Skeleton } from '@/components/ui/skeleton'
import { Textarea } from '@/components/ui/textarea'
import { useConfirmar } from '@/compartido/confirmar'
import { VisorDocumento, type DocumentoAbierto } from '@/compartido/visor-documento'
import { api, ErrorApi } from '@/nucleo/api'
import { fecha, fechaHora } from '@/nucleo/formato'
import { useSesion } from '@/nucleo/sesion'
import { cn } from '@/lib/utils'
import { ElegirEquipoDeTarea } from './elegir-equipo'
import {
  API_SOLICITUDES,
  BLOQUES,
  ESTADOS,
  consultaSolicitud,
  espera,
  loPedido,
  pasosDeAprobacion,
  type DetalleSolicitud,
  type TareaSolicitud,
} from './modelo'
import { nombreApp } from '@/nucleo/marca'

/** Una acción de la solicitud: el servidor responde la solicitud actualizada */
type Hacer = (pedido: () => Promise<DetalleSolicitud>, aviso: string | null) => Promise<boolean>

/**
 * Una solicitud, al lado de la bandeja: lo pedido, en qué paso de la aprobación va y, para TI, sus tareas. Abajo, lo
 * que le toca hacer a quien la mira (aprobar, tomarla, completarla).
 */
export function DetalleDeSolicitud({
  id,
  conCierre = false,
}: {
  id: number
  /** El panel tiene su propio botón de cerrar arriba a la derecha */
  conCierre?: boolean
}) {
  const queryClient = useQueryClient()
  const detalle = useQuery({ ...consultaSolicitud(id), refetchInterval: 15_000 })
  const d = detalle.data

  const hacer: Hacer = async (pedido, aviso) => {
    try {
      const nuevo = await pedido()
      queryClient.setQueryData(consultaSolicitud(id).queryKey, nuevo)
      void queryClient.invalidateQueries({ queryKey: ['solicitudes', 'bandeja'] })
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
              ? 'No tienes permiso para ver esta solicitud.'
              : error.estado === 404
                ? 'Esta solicitud ya no existe.'
                : error.message}
          </p>
        </div>
      </div>
    )
  }
  if (!d) {
    return (
      <div className="flex flex-col gap-3 p-4">
        <Skeleton className="h-6 w-1/2" />
        <Skeleton className="h-4 w-2/3" />
        <Skeleton className="h-28 w-full" />
        <Skeleton className="h-28 w-full" />
      </div>
    )
  }

  return (
    <div className="flex min-h-0 flex-1 flex-col">
      <Cabecera d={d} conCierre={conCierre} hacer={hacer} />
      <div className="flex min-h-0 flex-1 flex-col gap-5 overflow-y-auto px-4 py-4">
        <Persona d={d} />
        <Aprobacion d={d} hacer={hacer} />
        {d.tareas.length > 0 && <Tareas d={d} hacer={hacer} />}
        <Historial d={d} />
      </div>
      <Acciones d={d} hacer={hacer} />
    </div>
  )
}

function Cabecera({
  d,
  conCierre,
  hacer,
}: {
  d: DetalleSolicitud
  conCierre: boolean
  hacer: Hacer
}) {
  const { puede } = useSesion()
  const [confirmar, dialogo] = useConfirmar()
  const [pedir, setPedir] = useState<'redirigir' | 'reabrir' | null>(null)
  const base = `${API_SOLICITUDES}/${d.id}`
  const estado = ESTADOS[d.estado]
  const hayMenu = d.puede.cancelar || d.puede.redirigir || d.puede.reabrir
  const esTi = puede('soporte.solicitudes.ver-todas')

  return (
    <header className={cn('flex flex-col gap-2 border-b px-4 pt-3 pb-3', conCierre && 'pr-12')}>
      <div className="flex items-center gap-2">
        <span className="font-mono text-xs text-muted-foreground">{d.codigo}</span>
        <span className={cn('rounded-full px-2 py-0.5 text-[11px] font-medium', estado.tono)}>
          {estado.titulo}
        </span>
        <span className="flex-1" />
        {hayMenu && (
          <DropdownMenu>
            <DropdownMenuTrigger asChild>
              <Button variant="ghost" size="icon" className="size-8" aria-label="Más acciones">
                <Ellipsis aria-hidden />
              </Button>
            </DropdownMenuTrigger>
            <DropdownMenuContent align="end" className="w-52">
              {d.puede.redirigir && (
                <DropdownMenuItem onSelect={() => setPedir('redirigir')}>
                  Enviar a otra área
                </DropdownMenuItem>
              )}
              {d.puede.reabrir && (
                <DropdownMenuItem onSelect={() => setPedir('reabrir')}>
                  <RotateCcw aria-hidden />
                  Reabrir
                </DropdownMenuItem>
              )}
              {d.puede.cancelar && (
                <>
                  {(d.puede.redirigir || d.puede.reabrir) && <DropdownMenuSeparator />}
                  <DropdownMenuItem
                    variant="destructive"
                    onSelect={async () => {
                      const si = await confirmar({
                        titulo: `¿Cancelar ${d.codigo}?`,
                        mensaje:
                          'Ya no llegará a los aprobadores ni a TI. Si la necesitas, envía otra.',
                        textoConfirmar: 'Cancelar solicitud',
                        peligroso: true,
                      })
                      if (si) {
                        await hacer(
                          () => api.post<DetalleSolicitud>(`${base}/cancelar`, {}),
                          'Solicitud cancelada.',
                        )
                      }
                    }}
                  >
                    <X aria-hidden />
                    Cancelar solicitud
                  </DropdownMenuItem>
                </>
              )}
            </DropdownMenuContent>
          </DropdownMenu>
        )}
      </div>
      <h2 className="text-lg leading-snug font-semibold text-balance">
        {d.paraQuien === 'ingreso_nuevo' ? 'Ingreso de ' : 'Accesos para '}
        {d.personaNombre}
      </h2>
      <p className="text-xs text-muted-foreground">
        {[d.area, d.solicitante ? `pidió ${d.solicitante}` : null, fechaHora(d.creadaEn)]
          .filter(Boolean)
          .join(' · ')}
        {d.tecnico && (esTi || d.estado !== 'completada') ? ` · atiende ${d.tecnico}` : ''}
      </p>
      <ul className="flex flex-wrap gap-1.5" aria-label="Lo pedido">
        {loPedido(d).map((p) => (
          <li key={p} className="rounded-full bg-muted px-2.5 py-0.5 text-xs text-muted-foreground">
            {p}
          </li>
        ))}
      </ul>
      {dialogo}
      {pedir && (
        <PedirDato
          tipo={pedir}
          d={d}
          alCerrar={() => setPedir(null)}
          alEnviar={(valor) =>
            pedir === 'redirigir'
              ? hacer(
                  () => api.post<DetalleSolicitud>(`${base}/redirigir`, { areaId: Number(valor) }),
                  'Enviada a los aprobadores del área.',
                )
              : hacer(
                  () => api.post<DetalleSolicitud>(`${base}/reabrir`, { motivo: valor }),
                  'Solicitud reabierta.',
                )
          }
        />
      )}
    </header>
  )
}

/** Los datos de la persona: para un ingreso, todo lo que TI necesita para crearle sus cuentas */
function Persona({ d }: { d: DetalleSolicitud }) {
  const datos = [
    d.paraQuien === 'ingreso_nuevo' ? ['Ingresa', fecha(d.fechaIngreso)] : null,
    ['Documento', d.documento],
    ['Cargo', d.cargo],
    ['Empresa', d.empresa],
    ['Sede', d.sede],
    ['Jefe inmediato', d.supervisor],
    ['Contacto', d.contacto],
  ].filter((x): x is [string, string] => !!x && !!x[1])
  const detalles = (Object.keys(BLOQUES) as (keyof typeof BLOQUES)[])
    .map((b) => ({ b, texto: d.bloques[b]?.detalle }))
    .filter((x) => x.texto)
  if (!datos.length && !detalles.length) return null
  return (
    <section aria-label="Datos de la solicitud" className="flex flex-col gap-2">
      {datos.length > 0 && (
        <dl className="grid grid-cols-2 gap-x-4 gap-y-1.5 text-sm">
          {datos.map(([etiqueta, valor]) => (
            <div key={etiqueta} className="min-w-0">
              <dt className="text-xs text-muted-foreground">{etiqueta}</dt>
              <dd className="truncate">{valor}</dd>
            </div>
          ))}
        </dl>
      )}
      {detalles.map(({ b, texto }) => (
        <p key={b} className="rounded-lg bg-muted/60 px-3 py-2 text-sm text-pretty">
          <span className="text-xs text-muted-foreground">{BLOQUES[b].titulo}: </span>
          {texto}
        </p>
      ))}
    </section>
  )
}

/** La aprobación como una línea de pasos: quién aprobó, a quién le toca (y desde cuándo) y quién viene */
function Aprobacion({ d, hacer }: { d: DetalleSolicitud; hacer: Hacer }) {
  const { puede } = useSesion()
  const pasos = pasosDeAprobacion(d)
  const puedeRecordar = d.puede.cancelar || puede('soporte.solicitudes.ver-todas')
  const cuanto = espera(d.minutosEspera)

  return (
    <section aria-label="Aprobación" className="flex flex-col gap-2.5">
      <h3 className="text-xs font-medium text-muted-foreground">Aprobación</h3>
      {d.estado === 'requiere_atencion' && (
        <p className="flex items-start gap-2 rounded-lg bg-red-500/10 px-3 py-2 text-sm text-pretty text-red-800 dark:text-red-200">
          <AlertTriangle className="mt-0.5 size-4 shrink-0" aria-hidden />
          Su área no tiene quién la apruebe. TI la envía a los aprobadores de un área (o asigna uno
          en Áreas y aprobadores).
        </p>
      )}
      {d.autoaprobada && (
        <p className="flex items-center gap-2 text-sm text-muted-foreground">
          <CircleCheck className="size-4 text-emerald-600" aria-hidden />
          Aprobada sola: la pidió quien la aprueba.
        </p>
      )}
      <ol className="flex flex-col gap-2.5">
        {pasos.map((p) => (
          <li key={p.rol} className="flex items-start gap-2.5">
            <span
              className={cn(
                'mt-0.5 grid size-5 shrink-0 place-items-center rounded-full',
                p.estado === 'aprobado' &&
                  'bg-emerald-500/15 text-emerald-700 dark:text-emerald-300',
                p.estado === 'ahora' && 'bg-amber-500/15 text-amber-700 dark:text-amber-300',
                p.estado === 'rechazado' && 'bg-red-500/15 text-red-700 dark:text-red-300',
                p.estado === 'despues' && 'bg-muted text-muted-foreground',
              )}
              aria-hidden
            >
              {p.estado === 'aprobado' ? (
                <Check className="size-3" />
              ) : p.estado === 'ahora' ? (
                <Hourglass className="size-3" />
              ) : p.estado === 'rechazado' ? (
                <X className="size-3" />
              ) : (
                <Circle className="size-2" />
              )}
            </span>
            <div className="min-w-0 flex-1 text-sm">
              <p>
                <span className="text-muted-foreground">{p.rol}: </span>
                <span className="font-medium">{p.nombre}</span>
              </p>
              <p className="text-xs text-muted-foreground">
                {p.estado === 'aprobado'
                  ? `Aprobó el ${fechaHora(p.en)}`
                  : p.estado === 'ahora'
                    ? `Le toca${cuanto ? ` · espera hace ${cuanto}` : ''}`
                    : p.estado === 'rechazado'
                      ? 'La rechazó'
                      : 'Después'}
              </p>
            </div>
            {p.estado === 'ahora' && puedeRecordar && (
              <Button
                variant="outline"
                size="sm"
                className="h-7 shrink-0"
                onClick={() =>
                  void hacer(
                    () => api.post<DetalleSolicitud>(`${API_SOLICITUDES}/${d.id}/recordar`, {}),
                    `Le recordamos a ${p.nombre}.`,
                  )
                }
              >
                <BellRing aria-hidden />
                Recordar
              </Button>
            )}
          </li>
        ))}
      </ol>
      {d.estado === 'rechazada' && d.motivoRechazo && (
        <p className="rounded-lg bg-red-500/10 px-3 py-2 text-sm text-pretty text-red-800 dark:text-red-200">
          <span className="font-medium">Motivo: </span>
          {d.motivoRechazo}
        </p>
      )}
    </section>
  )
}

/** Las tareas de TI: una por cada cosa pedida; las de equipos se hacen eligiendo el equipo (con su acta) */
function Tareas({ d, hacer }: { d: DetalleSolicitud; hacer: Hacer }) {
  const [eligiendo, setEligiendo] = useState<TareaSolicitud | null>(null)
  const [acta, setActa] = useState<DocumentoAbierto | null>(null)
  const hechas = d.tareas.filter((t) => t.hecha).length
  const puedeMarcar = d.puede.atender && ['en_atencion', 'pend_completar'].includes(d.estado)

  return (
    <section aria-label="Tareas de TI" className="flex flex-col gap-2">
      <div className="flex items-center justify-between">
        <h3 className="text-xs font-medium text-muted-foreground">Tareas de TI</h3>
        <span className="text-xs text-muted-foreground tabular-nums">
          {hechas} de {d.tareas.length}
        </span>
      </div>
      <div className="h-1 overflow-hidden rounded-full bg-muted" aria-hidden>
        <div
          className="h-full rounded-full bg-emerald-500 transition-[width]"
          style={{ width: `${(hechas / d.tareas.length) * 100}%` }}
        />
      </div>
      <ul className="flex flex-col">
        {d.tareas.map((t) => {
          const Icono = BLOQUES[t.bloque].icono
          return (
            <li key={t.id} className="flex items-center gap-2.5 border-b py-2 last:border-0">
              {t.conEquipo || !puedeMarcar ? (
                <span aria-hidden className="grid size-5 place-items-center">
                  {t.hecha ? (
                    <CircleCheck className="size-5 text-emerald-600" />
                  ) : (
                    <Circle className="size-5 text-muted-foreground/60" />
                  )}
                </span>
              ) : (
                <input
                  type="checkbox"
                  className="size-4 accent-primary"
                  checked={t.hecha}
                  aria-label={`${t.titulo}: ${t.hecha ? 'hecha' : 'pendiente'}`}
                  onChange={() =>
                    void hacer(
                      () =>
                        api.post<DetalleSolicitud>(`${API_SOLICITUDES}/${d.id}/tareas/${t.id}`, {
                          hecha: !t.hecha,
                        }),
                      null,
                    )
                  }
                />
              )}
              <div className="min-w-0 flex-1 text-sm">
                <p className={cn('flex items-center gap-1.5', t.hecha && 'text-muted-foreground')}>
                  <Icono className="size-3.5 shrink-0 text-muted-foreground" aria-hidden />
                  <span className="truncate">{t.titulo}</span>
                </p>
                {t.equipo ? (
                  <p className="text-xs text-muted-foreground">
                    {t.equipo}
                    {t.equipoDescripcion ? ` · ${t.equipoDescripcion}` : ''}
                    {t.actaCodigo && (
                      <>
                        {' · '}
                        <button
                          type="button"
                          className="inline-flex items-center gap-0.5 text-primary hover:underline"
                          onClick={() =>
                            setActa({
                              ruta: `/api/inventario/actas/${t.actaId}/pdf`,
                              titulo: `Acta ${t.actaCodigo}`,
                            })
                          }
                        >
                          <FileText className="size-3" aria-hidden />
                          {t.actaCodigo}
                        </button>
                        {t.actaEstado ? ` (${t.actaEstado.toLowerCase()})` : ''}
                      </>
                    )}
                  </p>
                ) : t.porLlegarFecha ? (
                  <p className="flex items-center gap-1 text-xs text-amber-700 dark:text-amber-300">
                    <Truck className="size-3" aria-hidden />
                    Por llegar el {fecha(t.porLlegarFecha)}
                    {t.porLlegarNota ? ` · ${t.porLlegarNota}` : ''}
                  </p>
                ) : t.hecha && t.hechaPor ? (
                  <p className="text-xs text-muted-foreground">
                    {t.hechaPor} · {fechaHora(t.hechaEn)}
                  </p>
                ) : null}
              </div>
              {t.conEquipo && puedeMarcar && (
                <Button
                  variant="outline"
                  size="sm"
                  className="h-7 shrink-0"
                  onClick={() => setEligiendo(t)}
                >
                  <Laptop aria-hidden />
                  {t.asignacionId ? 'Cambiar' : 'Elegir equipo'}
                </Button>
              )}
            </li>
          )
        })}
      </ul>
      {eligiendo && (
        <ElegirEquipoDeTarea
          solicitud={d}
          tarea={eligiendo}
          alCerrar={() => setEligiendo(null)}
          hacer={hacer}
        />
      )}
      <VisorDocumento documento={acta} alCerrar={() => setActa(null)} />
    </section>
  )
}

const ACCIONES: Record<string, string> = {
  creada: 'envió la solicitud',
  requiere_atencion: 'quedó sin aprobador',
  redirigida: 'la envió a los aprobadores de su área',
  aprobada_filtro: 'aprobó como primer filtro',
  aprobada_jefe: 'aprobó como jefe',
  aprobada_gerente: 'aprobó como gerente',
  rechazada: 'la rechazó',
  cancelada: 'la canceló',
  en_atencion: 'la tomó',
  completada: 'la completó',
  reabierta: 'la reabrió',
  recordatorio: 'recordatorio',
  tarea_hecha: 'marcó como hecho',
  tarea_pendiente: 'dejó pendiente',
  entrega_parcial: 'entregó una parte',
  por_llegar: 'marcó un equipo por llegar',
}

/** El historial, plegado: los pasos importantes ya se ven arriba */
function Historial({ d }: { d: DetalleSolicitud }) {
  const [abierto, setAbierto] = useState(false)
  if (!d.historial.length) return null
  return (
    <section aria-label="Historial" className="flex flex-col gap-2">
      <button
        type="button"
        className="inline-flex items-center gap-1 self-start text-xs font-medium text-muted-foreground hover:text-foreground"
        aria-expanded={abierto}
        onClick={() => setAbierto(!abierto)}
      >
        <ChevronDown
          className={cn('size-3.5 transition-transform', !abierto && '-rotate-90')}
          aria-hidden
        />
        Historial ({d.historial.length})
      </button>
      {abierto && (
        <ol className="flex flex-col gap-1.5 border-l pl-3">
          {d.historial.map((h) => (
            <li key={h.id} className="text-xs text-pretty">
              <span className="font-medium">{h.usuario ?? nombreApp()}</span>{' '}
              {ACCIONES[h.accion] ?? h.accion}
              {h.detalle ? `: ${h.detalle}` : ''}
              <span className="text-muted-foreground tabular-nums"> · {fechaHora(h.creadaEn)}</span>
            </li>
          ))}
        </ol>
      )}
    </section>
  )
}

/** Abajo: lo que le toca hacer a quien la mira */
function Acciones({ d, hacer }: { d: DetalleSolicitud; hacer: Hacer }) {
  const { usuario } = useSesion()
  const [rechazando, setRechazando] = useState(false)
  const [completando, setCompletando] = useState(false)
  const base = `${API_SOLICITUDES}/${d.id}`
  const faltan = d.tareas.filter((t) => !t.hecha).length
  const atendiendo = ['en_atencion', 'pend_completar'].includes(d.estado)

  const [redirigiendo, setRedirigiendo] = useState(false)
  let contenido: React.ReactNode = null
  if (d.estado === 'requiere_atencion' && d.puede.redirigir) {
    contenido = (
      <Button className="flex-1" onClick={() => setRedirigiendo(true)}>
        Enviar a los aprobadores de un área
      </Button>
    )
  } else if (d.puede.aprobar) {
    contenido = (
      <>
        <Button
          className="flex-1"
          onClick={() =>
            void hacer(
              () => api.post<DetalleSolicitud>(`${base}/aprobar`, {}),
              `${d.codigo} aprobada.`,
            )
          }
        >
          <Check aria-hidden />
          Aprobar
        </Button>
        <Button variant="outline" className="flex-1" onClick={() => setRechazando(true)}>
          Rechazar…
        </Button>
      </>
    )
  } else if (d.puede.atender && d.estado === 'aprobada') {
    contenido = (
      <>
        <Button
          className="flex-1"
          onClick={() => void hacer(() => api.post<DetalleSolicitud>(`${base}/tomar`, {}), null)}
        >
          <Play aria-hidden />
          Tomar y atender
        </Button>
        {d.puede.asignar && d.tecnicos.length > 0 && (
          <DropdownMenu>
            <DropdownMenuTrigger asChild>
              <Button variant="outline">
                Asignar a…
                <ChevronDown aria-hidden />
              </Button>
            </DropdownMenuTrigger>
            <DropdownMenuContent align="end" className="max-h-72 w-56 overflow-y-auto">
              <DropdownMenuLabel>Técnicos de TI</DropdownMenuLabel>
              {d.tecnicos
                .filter((t) => t.id !== usuario.id)
                .map((t) => (
                  <DropdownMenuItem
                    key={t.id}
                    onSelect={() =>
                      void hacer(
                        () => api.post<DetalleSolicitud>(`${base}/tomar`, { tecnicoId: t.id }),
                        `Asignada a ${t.nombre}.`,
                      )
                    }
                  >
                    {t.nombre}
                  </DropdownMenuItem>
                ))}
            </DropdownMenuContent>
          </DropdownMenu>
        )}
      </>
    )
  } else if (d.puede.completar && atendiendo) {
    contenido = (
      <Button
        className="flex-1"
        variant={faltan ? 'outline' : 'default'}
        onClick={() => setCompletando(true)}
      >
        <CircleCheck aria-hidden />
        {faltan ? `Completar (falta${faltan === 1 ? '' : 'n'} ${faltan})` : 'Completar'}
      </Button>
    )
  } else if (d.puede.cancelar) {
    const turno = pasosDeAprobacion(d).find((p) => p.estado === 'ahora')
    const cuanto = espera(d.minutosEspera)
    contenido = (
      <p className="flex-1 text-xs text-pretty text-muted-foreground">
        {turno
          ? `Está con ${turno.nombre}${cuanto ? ` desde hace ${cuanto}` : ''}. Te avisamos en cada paso.`
          : 'Te avisamos en cada paso.'}
      </p>
    )
  } else if (atendiendo && !d.puede.atender) {
    const hechas = d.tareas.filter((t) => t.hecha).length
    contenido = (
      <p className="flex-1 text-xs text-pretty text-muted-foreground">
        TI la está atendiendo
        {d.tareas.length ? `: ${hechas} de ${d.tareas.length} listas` : ''}.
      </p>
    )
  }
  if (!contenido) return null

  return (
    <footer className="flex items-center gap-2 border-t px-4 py-3">
      {contenido}
      {rechazando && (
        <PedirDato
          tipo="rechazar"
          d={d}
          alCerrar={() => setRechazando(false)}
          alEnviar={(motivo) =>
            hacer(
              () => api.post<DetalleSolicitud>(`${base}/rechazar`, { motivo }),
              `${d.codigo} rechazada.`,
            )
          }
        />
      )}
      {redirigiendo && (
        <PedirDato
          tipo="redirigir"
          d={d}
          alCerrar={() => setRedirigiendo(false)}
          alEnviar={(area) =>
            hacer(
              () => api.post<DetalleSolicitud>(`${base}/redirigir`, { areaId: Number(area) }),
              'Enviada a los aprobadores del área.',
            )
          }
        />
      )}
      {completando && (
        <PedirDato
          tipo="completar"
          d={d}
          alCerrar={() => setCompletando(false)}
          alEnviar={(notas) =>
            hacer(
              () => api.post<DetalleSolicitud>(`${base}/completar`, { notas: notas || null }),
              `${d.codigo} completada. Se le avisó a quien la pidió.`,
            )
          }
        />
      )}
    </footer>
  )
}

const PEDIDOS = {
  rechazar: {
    titulo: 'Rechazar la solicitud',
    descripcion: 'Quien la pidió verá el motivo para saber qué corregir.',
    etiqueta: 'Motivo',
    boton: 'Rechazar',
    obligatorio: true,
  },
  reabrir: {
    titulo: 'Reabrir la solicitud',
    descripcion: 'Vuelve a TI para terminar lo que faltó.',
    etiqueta: 'Motivo',
    boton: 'Reabrir',
    obligatorio: true,
  },
  completar: {
    titulo: 'Completar la solicitud',
    descripcion: 'Las tareas que falten se dan por hechas. Se le avisa a quien la pidió.',
    etiqueta: 'Notas para quien la pidió (opcional)',
    boton: 'Completar',
    obligatorio: false,
  },
  redirigir: {
    titulo: 'Enviar a otra área',
    descripcion: 'La aprueban los aprobadores de esa área.',
    etiqueta: 'Área',
    boton: 'Enviar',
    obligatorio: true,
  },
} as const

/** Un dato antes de una acción: el motivo del rechazo, las notas al completar, el área… */
function PedirDato({
  tipo,
  d,
  alCerrar,
  alEnviar,
}: {
  tipo: keyof typeof PEDIDOS
  d: DetalleSolicitud
  alCerrar: () => void
  alEnviar: (valor: string) => Promise<boolean>
}) {
  const p = PEDIDOS[tipo]
  const [valor, setValor] = useState('')
  const [error, setError] = useState<string | null>(null)
  const [enviando, setEnviando] = useState(false)
  const faltan = d.tareas.filter((t) => !t.hecha)

  const enviar = async () => {
    const v = valor.trim()
    if (p.obligatorio && !v) {
      setError(tipo === 'redirigir' ? 'Elige el área.' : 'Escribe el motivo.')
      return
    }
    if ((tipo === 'rechazar' || tipo === 'reabrir') && v.length < 5) {
      setError('El motivo debe tener al menos 5 caracteres.')
      return
    }
    setEnviando(true)
    const ok = await alEnviar(v)
    setEnviando(false)
    if (ok) alCerrar()
  }

  return (
    <Dialog open onOpenChange={(a) => !a && alCerrar()}>
      <DialogContent className="sm:max-w-md">
        <DialogHeader>
          <DialogTitle>{p.titulo}</DialogTitle>
          <DialogDescription>{p.descripcion}</DialogDescription>
        </DialogHeader>
        {tipo === 'completar' && faltan.length > 0 && (
          <p className="rounded-lg bg-amber-500/10 px-3 py-2 text-sm text-pretty text-amber-900 dark:text-amber-200">
            Faltan: {faltan.map((t) => t.titulo).join(', ')}.
          </p>
        )}
        <div className="flex flex-col gap-1.5">
          <Label htmlFor="pedir-dato">{p.etiqueta}</Label>
          {tipo === 'redirigir' ? (
            <Select value={valor} onValueChange={(v) => (setValor(v), setError(null))}>
              <SelectTrigger id="pedir-dato" className="w-full" aria-invalid={!!error || undefined}>
                <SelectValue placeholder="Elige el área" />
              </SelectTrigger>
              <SelectContent>
                {d.areasParaRedirigir.map((a) => (
                  <SelectItem key={a.id} value={String(a.id)}>
                    {a.nombre}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          ) : (
            <Textarea
              id="pedir-dato"
              rows={3}
              maxLength={1000}
              autoFocus
              value={valor}
              aria-invalid={!!error || undefined}
              onChange={(e) => {
                setValor(e.target.value)
                setError(null)
              }}
            />
          )}
          {error && <p className="text-sm text-destructive">{error}</p>}
        </div>
        <DialogFooter>
          <Button variant="outline" onClick={alCerrar}>
            Volver
          </Button>
          <Button
            variant={tipo === 'rechazar' ? 'destructive' : 'default'}
            disabled={enviando}
            onClick={() => void enviar()}
          >
            {p.boton}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  )
}
