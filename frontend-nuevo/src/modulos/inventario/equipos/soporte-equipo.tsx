import { useDeferredValue, useEffect, useRef, useState } from 'react'
import { useQuery, useQueryClient } from '@tanstack/react-query'
import { toast } from 'sonner'
import {
  PanelRightOpen,
  ChevronDown,
  CircleCheck,
  FileText,
  Pencil,
  Plus,
  Search,
  PauseCircle,
  ShieldCheck,
  Ticket,
  Clock,
  Trash2,
  Wrench,
  X,
} from 'lucide-react'
import { Button } from '@/components/ui/button'
import { InputGroup, InputGroupAddon, InputGroupInput } from '@/components/ui/input-group'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'
import {
  Sheet,
  SheetContent,
  SheetDescription,
  SheetFooter,
  SheetHeader,
  SheetTitle,
} from '@/components/ui/sheet'
import { Skeleton } from '@/components/ui/skeleton'
import { Textarea } from '@/components/ui/textarea'
import { useConfirmar } from '@/compartido/confirmar'
import { ElegirFotos } from '@/compartido/elegir-fotos'
import { fotoNueva, type FotoNueva } from '@/compartido/fotos'
import { VisorFotos } from '@/compartido/visor-fotos'
import { useIsMobile } from '@/hooks/use-mobile'
import { api, ErrorApi, urlApi } from '@/nucleo/api'
import { fecha } from '@/nucleo/formato'
import { useSesion } from '@/nucleo/sesion'
import { cn } from '@/lib/utils'
import {
  API_EQUIPOS,
  MAXIMO_FOTOS_ATENCION,
  PENDIENTES_GARANTIA,
  RESULTADO_GARANTIA,
  type AtencionEquipo,
  type CasoGarantia,
  type VisitaGarantia,
  type TicketAbierto,
  plazoDelTicket,
} from './modelo'
import { consultaGarantias, consultaTicketsAbiertos } from './consultas'
import { useVistaRapida } from '@/compartido/vista-rapida'
import { Tarjeta } from './tarjeta'

export type Origen = 'todo' | 'curso' | 'ticket' | 'directa' | 'garantia'

const ORIGENES: { valor: Origen; titulo: string }[] = [
  { valor: 'todo', titulo: 'Todo' },
  { valor: 'curso', titulo: 'En curso' },
  { valor: 'ticket', titulo: 'Con ticket' },
  { valor: 'directa', titulo: 'Sin ticket' },
  { valor: 'garantia', titulo: 'Garantías' },
]

/** Una entrada de la línea de tiempo: una atención (con o sin ticket) o un caso de garantía */
type Entrada =
  | { tipo: 'ticket' | 'directa'; clave: string; fecha: string; atencion: AtencionEquipo }
  | { tipo: 'garantia'; clave: string; fecha: string; caso: CasoGarantia }

const POR_PAGINA = 10
const fechaHora = (iso: string | null) =>
  iso ? `${fecha(iso)} ${iso.slice(11, 16)}`.trim() : 'Sin fecha'

/** Fecha y hora local para un input datetime-local: 2026-11-11T09:30 */
function ahoraLocal(): string {
  const d = new Date()
  d.setMinutes(d.getMinutes() - d.getTimezoneOffset())
  return d.toISOString().slice(0, 16)
}

/**
 * Pestaña Soporte: tickets resueltos, soporte directo (sin ticket) y garantías en una sola línea de tiempo, con
 * búsqueda y filtros; TI registra y corrige aquí lo que atendió sin ticket.
 */
export function SoporteEquipo({
  etiqueta,
  pedirRegistro = false,
  alAtenderPedido,
  origenInicial = 'todo',
}: {
  etiqueta: string
  /** Con qué filtro abre: el aviso de la cabecera la abre en "En curso" */
  origenInicial?: Origen
  /** Se pidió "Registrar soporte" desde fuera (el menú ⋯ o Ctrl+K): se abre el formulario y se avisa */
  pedirRegistro?: boolean
  alAtenderPedido?: () => void
}) {
  const { puede } = useSesion()
  const puedeRegistrar = puede('soporte.tickets.atender')
  const base = `${API_EQUIPOS}/${encodeURIComponent(etiqueta)}`
  const claveAtenciones = ['equipos', 'atenciones', etiqueta]
  const queryClient = useQueryClient()
  const atenciones = useQuery({
    queryKey: claveAtenciones,
    queryFn: () => api.get<AtencionEquipo[]>(`${base}/atenciones`),
  })
  const garantias = useQuery(consultaGarantias(etiqueta))
  const abiertos = useQuery(consultaTicketsAbiertos(etiqueta))
  const [confirmar, dialogoConfirmar] = useConfirmar()

  const [texto, setTexto] = useState('')
  const buscado = useDeferredValue(texto.trim().toLowerCase())
  const [origen, setOrigen] = useState<Origen>(origenInicial)
  const [mostrados, setMostrados] = useState(POR_PAGINA)
  const [formularioPropio, setFormulario] = useState<{ atencion: AtencionEquipo | null } | null>(
    null,
  )
  // Pedido desde fuera: se ve abierto hasta que se cierra (entonces se avisa para que no se vuelva a abrir)
  const formulario =
    formularioPropio ?? (pedirRegistro && puedeRegistrar ? { atencion: null } : null)
  const [visor, setVisor] = useState<{ atencion: AtencionEquipo; indice: number } | null>(null)

  const guardarLista = (lista: AtencionEquipo[]) => {
    queryClient.setQueryData(claveAtenciones, lista)
    void queryClient.invalidateQueries({ queryKey: ['equipos', 'evidencias', etiqueta] })
  }

  const entradas: Entrada[] = [
    ...(atenciones.data ?? []).map((a): Entrada => ({
      tipo: a.ticketId ? 'ticket' : 'directa',
      clave: a.ticketId ? `t${a.ticketId}` : `a${a.id}`,
      fecha: a.fecha ?? '',
      atencion: a,
    })),
    ...(garantias.data ?? []).map((c): Entrada => ({
      tipo: 'garantia',
      clave: `g${c.id}`,
      fecha: c.fechaReporte,
      caso: c,
    })),
  ].sort((a, b) => b.fecha.localeCompare(a.fecha))

  const cuenta = (tipo: Entrada['tipo']) => entradas.filter((e) => e.tipo === tipo).length
  const enCurso = abiertos.data ?? []
  // Los abiertos van arriba con Todo, Con ticket y En curso; se buscan por código, título y técnico
  const enCursoVisibles = ['todo', 'ticket', 'curso'].includes(origen)
    ? enCurso.filter(
        (t) =>
          !buscado ||
          [t.codigo, t.titulo, t.asignado].some((c) => c?.toLowerCase().includes(buscado)),
      )
    : []
  const filtradas = entradas.filter((e) => {
    if (origen === 'curso' || (origen !== 'todo' && e.tipo !== origen)) {
      return false
    }
    if (!buscado) {
      return true
    }
    const campos =
      e.tipo === 'garantia'
        ? [e.caso.proveedor, e.caso.numeroCaso, e.caso.falla, e.caso.detalleResultado]
        : [
            e.atencion.codigo,
            e.atencion.titulo,
            e.atencion.problema,
            e.atencion.solucion,
            e.atencion.tecnico,
          ]
    return campos.some((c) => c?.toLowerCase().includes(buscado))
  })
  const visibles = filtradas.slice(0, mostrados)

  const eliminar = async (a: AtencionEquipo) => {
    const si = await confirmar({
      titulo: 'Borrar atención',
      mensaje:
        '¿Borrar esta atención registrada sin ticket? También se quitan sus fotos. No se puede deshacer.',
      textoConfirmar: 'Borrar',
      peligroso: true,
    })
    if (!si || !a.id) {
      return
    }
    try {
      guardarLista(await api.delete<AtencionEquipo[]>(`${base}/atenciones/${a.id}`))
      toast.success('Atención borrada.')
    } catch (error) {
      toast.error(ErrorApi.desde(error).message)
    }
  }

  const quitarFoto = async (a: AtencionEquipo, fotoId: number) => {
    const si = await confirmar({
      titulo: 'Quitar foto',
      mensaje: '¿Quitar esta foto de la atención? También se quita de las evidencias del equipo.',
      textoConfirmar: 'Quitar',
      peligroso: true,
    })
    if (!si || !a.id) {
      return false
    }
    try {
      const lista = await api.delete<AtencionEquipo[]>(`${base}/atenciones/${a.id}/fotos/${fotoId}`)
      guardarLista(lista)
      toast.success('Foto quitada.')
      return lista.find((x) => x.id === a.id && !x.ticketId) ?? null
    } catch (error) {
      toast.error(ErrorApi.desde(error).message)
      return false
    }
  }

  const urlFoto = (id: number) => urlApi(`${base}/evidencias/${id}/archivo`)
  const cargando = !atenciones.data || !garantias.data

  return (
    <Tarjeta
      titulo="Soporte"
      icono={Wrench}
      subtitulo={
        !cargando &&
        `${enCurso.length ? `${enCurso.length} en curso · ` : ''}${cuenta('ticket')} con ticket · ${cuenta('directa')} sin ticket · ${cuenta('garantia')} ${
          cuenta('garantia') === 1 ? 'garantía' : 'garantías'
        }`
      }
      acciones={
        puedeRegistrar && (
          <Button size="sm" onClick={() => setFormulario({ atencion: null })}>
            <Plus aria-hidden />
            Registrar soporte
          </Button>
        )
      }
    >
      <div className="flex flex-col gap-2 md:flex-row md:items-center">
        <InputGroup className="md:max-w-sm">
          <InputGroupAddon>
            <Search aria-hidden />
          </InputGroupAddon>
          <InputGroupInput
            type="search"
            placeholder="Buscar problema, solución, técnico o ticket"
            aria-label="Buscar en el historial de soporte"
            value={texto}
            onChange={(e) => {
              setTexto(e.target.value)
              setMostrados(POR_PAGINA)
            }}
          />
        </InputGroup>
        <div className="flex flex-wrap gap-1.5" role="group" aria-label="Filtrar por origen">
          {ORIGENES.filter((o) => o.valor !== 'curso' || enCurso.length > 0).map((o) => (
            <button
              key={o.valor}
              type="button"
              aria-pressed={origen === o.valor}
              onClick={() => {
                setOrigen(o.valor)
                setMostrados(POR_PAGINA)
              }}
              className={cn(
                'rounded-full border px-3 py-1 text-xs transition-colors',
                origen === o.valor
                  ? 'border-primary bg-primary text-primary-foreground'
                  : 'bg-background hover:bg-muted',
              )}
            >
              {o.valor === 'curso' ? `En curso (${enCurso.length})` : o.titulo}
            </button>
          ))}
        </div>
      </div>

      {atenciones.isError ? (
        <p className="mt-4 text-sm text-muted-foreground">
          {ErrorApi.desde(atenciones.error).message}
        </p>
      ) : cargando ? (
        <div className="mt-4 flex flex-col gap-4">
          {[1, 2, 3].map((i) => (
            <div key={i} className="flex gap-3">
              <Skeleton className="size-8 rounded-full" />
              <div className="flex flex-1 flex-col gap-2">
                <Skeleton className="h-4 w-40" />
                <Skeleton className="h-12 w-full" />
              </div>
            </div>
          ))}
        </div>
      ) : visibles.length === 0 && enCursoVisibles.length === 0 ? (
        <div className="flex flex-col items-center gap-2 py-10 text-center">
          <span className="grid size-10 place-items-center rounded-full bg-muted text-muted-foreground">
            {buscado || origen !== 'todo' ? (
              <Search className="size-5" />
            ) : (
              <Wrench className="size-5" />
            )}
          </span>
          <p className="text-sm font-medium">
            {buscado || origen !== 'todo' ? 'Sin resultados' : 'Sin soporte todavía'}
          </p>
          <p className="max-w-xs text-xs text-pretty text-muted-foreground">
            {buscado || origen !== 'todo'
              ? 'Nada coincide con el filtro. Prueba con otras palabras.'
              : 'Aquí aparecerán los tickets resueltos de este equipo, el soporte registrado sin ticket y sus garantías.'}
          </p>
        </div>
      ) : (
        <>
          {enCursoVisibles.length > 0 && <EnCurso tickets={enCursoVisibles} />}
          <ul className="mt-2 divide-y">
            {visibles.map((e) =>
              e.tipo === 'garantia' ? (
                <Garantia
                  key={e.clave}
                  caso={e.caso}
                  puedeCorregir={puede('inventario.equipos.cambiar-estado')}
                  alCambiar={() =>
                    void queryClient.invalidateQueries({
                      queryKey: consultaGarantias(etiqueta).queryKey,
                    })
                  }
                />
              ) : (
                <Atencion
                  key={e.clave}
                  atencion={e.atencion}
                  editable={e.tipo === 'directa' && puedeRegistrar}
                  urlFoto={urlFoto}
                  alEditar={() => setFormulario({ atencion: e.atencion })}
                  alBorrar={() => eliminar(e.atencion)}
                  alVerFoto={(indice) => setVisor({ atencion: e.atencion, indice })}
                />
              ),
            )}
          </ul>
        </>
      )}

      {filtradas.length > visibles.length && (
        <div className="mt-3 flex items-center justify-between border-t pt-3">
          <span className="text-xs text-muted-foreground tabular-nums">
            Mostrando {visibles.length} de {filtradas.length}
          </span>
          <Button variant="outline" size="sm" onClick={() => setMostrados((n) => n + POR_PAGINA)}>
            Ver {Math.min(POR_PAGINA, filtradas.length - visibles.length)} más
          </Button>
        </div>
      )}

      <FormularioAtencion
        abierto={!!formulario}
        atencion={formulario?.atencion ?? null}
        base={base}
        urlFoto={urlFoto}
        alGuardar={guardarLista}
        alQuitarFoto={async (a, fotoId) => {
          const actualizada = await quitarFoto(a, fotoId)
          if (actualizada) {
            setFormulario({ atencion: actualizada })
          }
        }}
        alCerrar={() => {
          setFormulario(null)
          alAtenderPedido?.()
        }}
      />

      <VisorFotos
        fotos={(visor?.atencion.fotos ?? []).map((id, i) => ({
          url: urlFoto(id),
          titulo: `Foto ${i + 1} · ${visor?.atencion.codigo ?? 'Soporte directo'}`,
          detalle: [fechaHora(visor?.atencion.fecha ?? null), visor?.atencion.tecnico]
            .filter(Boolean)
            .join(' · '),
          nombre: `${etiqueta}-soporte-${id}.jpg`,
        }))}
        indice={visor?.indice ?? null}
        alCambiar={(indice) => setVisor((v) => (v && indice !== null ? { ...v, indice } : null))}
        alEliminar={
          visor && !visor.atencion.ticketId && puedeRegistrar
            ? async (indice) => {
                const actualizada = await quitarFoto(visor.atencion, visor.atencion.fotos[indice])
                if (actualizada !== false) {
                  setVisor(
                    actualizada && actualizada.fotos.length
                      ? {
                          atencion: actualizada,
                          indice: Math.min(indice, actualizada.fotos.length - 1),
                        }
                      : null,
                  )
                }
              }
            : undefined
        }
      />
      {dialogoConfirmar}
    </Tarjeta>
  )
}

/** Una atención: el ticket (o "Soporte directo"), el problema, la solución y sus fotos */
function Atencion({
  atencion: a,
  editable,
  urlFoto,
  alEditar,
  alBorrar,
  alVerFoto,
}: {
  atencion: AtencionEquipo
  editable: boolean
  urlFoto: (id: number) => string
  alEditar: () => void
  alBorrar: () => void
  alVerFoto: (indice: number) => void
}) {
  const [completa, setCompleta] = useState(false)
  const { abrir } = useVistaRapida()
  const larga = [a.problema, a.solucion].some(
    (t) => !!t && (t.length > 160 || t.split('\n').length > 3),
  )
  const cerrado = a.estado === 'cerrado'

  return (
    <li className="flex gap-3 py-4">
      <span
        className={cn(
          'mt-0.5 grid size-8 shrink-0 place-items-center rounded-full border',
          a.ticketId ? 'bg-primary/5 text-primary' : 'bg-muted text-muted-foreground',
        )}
        title={a.ticketId ? 'Atención de un ticket' : 'Registrada sin ticket'}
      >
        {a.ticketId ? (
          <Ticket className="size-4" aria-hidden />
        ) : (
          <Wrench className="size-4" aria-hidden />
        )}
      </span>
      <div className="min-w-0 flex-1">
        <div className="flex items-start gap-2">
          <p className="flex min-w-0 flex-1 flex-wrap items-center gap-x-2 gap-y-1 text-sm">
            {a.ticketId ? (
              <>
                <button
                  type="button"
                  className="font-mono font-semibold text-primary hover:underline"
                  aria-label={`Ver ticket ${a.codigo}`}
                  onClick={() => abrir('ticket', String(a.ticketId))}
                >
                  {a.codigo}
                </button>
                <span
                  className={cn(
                    'rounded-full px-2 py-0.5 text-[11px] font-medium',
                    cerrado
                      ? 'bg-emerald-500/15 text-emerald-700 dark:text-emerald-400'
                      : a.estado === 'resuelto'
                        ? 'bg-sky-500/15 text-sky-700 dark:text-sky-400'
                        : 'bg-amber-500/15 text-amber-700 dark:text-amber-400',
                  )}
                >
                  {a.estadoEtiqueta}
                </span>
              </>
            ) : (
              <>
                <span className="font-semibold">Soporte directo</span>
                <span className="rounded-full border px-2 py-0.5 text-[11px] text-muted-foreground">
                  Sin ticket
                </span>
              </>
            )}
          </p>
          {editable && (
            <div className="-my-1 flex shrink-0 gap-0.5">
              <Button
                variant="ghost"
                size="icon"
                className="size-8 text-muted-foreground"
                aria-label="Editar atención"
                title="Editar"
                onClick={alEditar}
              >
                <Pencil aria-hidden />
              </Button>
              <Button
                variant="ghost"
                size="icon"
                className="size-8 text-muted-foreground hover:text-destructive"
                aria-label="Borrar atención"
                title="Borrar"
                onClick={alBorrar}
              >
                <Trash2 aria-hidden />
              </Button>
            </div>
          )}
        </div>
        <p className="mt-0.5 text-xs text-muted-foreground tabular-nums">
          {fechaHora(a.fecha)}
          {a.tecnico ? ` · ${a.tecnico}` : ''}
        </p>
        {a.titulo && <p className="mt-1 text-sm text-pretty text-muted-foreground">{a.titulo}</p>}

        <dl className="mt-3 grid gap-3 text-sm sm:grid-cols-2">
          <div className="min-w-0 border-l-2 border-amber-400/70 pl-3">
            <dt className="text-[11px] font-medium tracking-wide text-muted-foreground uppercase">
              Problema
            </dt>
            <dd
              className={cn(
                'mt-0.5 break-words whitespace-pre-line text-pretty',
                !completa && 'line-clamp-3',
              )}
            >
              {a.problema}
            </dd>
          </div>
          <div className="min-w-0 border-l-2 border-emerald-500/70 pl-3">
            <dt className="text-[11px] font-medium tracking-wide text-muted-foreground uppercase">
              Solución
            </dt>
            <dd
              className={cn(
                'mt-0.5 break-words whitespace-pre-line text-pretty',
                !completa && 'line-clamp-3',
              )}
            >
              {a.solucion ?? '—'}
            </dd>
          </div>
        </dl>
        {larga && (
          <button
            type="button"
            className="mt-1.5 text-xs font-medium text-primary hover:underline"
            onClick={() => setCompleta((c) => !c)}
          >
            {completa ? 'Ver menos' : 'Ver todo'}
          </button>
        )}

        {a.fotos.length > 0 && (
          <ul className="mt-3 flex flex-wrap gap-2" aria-label="Fotos de la atención">
            {a.fotos.map((id, i) => (
              <li key={id}>
                <button
                  type="button"
                  className="block size-14 overflow-hidden rounded-lg outline-1 -outline-offset-1 outline-black/10 transition-opacity hover:opacity-85 dark:outline-white/10"
                  aria-label={`Ver foto ${i + 1}`}
                  onClick={() => alVerFoto(i)}
                >
                  <img
                    src={urlFoto(id)}
                    alt=""
                    loading="lazy"
                    className="size-full bg-muted object-cover"
                  />
                </button>
              </li>
            ))}
          </ul>
        )}
      </div>
    </li>
  )
}

/** Un paso del recorrido del caso: una visita, o cuando se lo llevó y cuando volvió */
type PasoDelCaso = {
  clave: string
  titulo: string
  detalle?: string | null
  visita?: VisitaGarantia
  tono: 'neutro' | 'falta' | 'listo'
}

/**
 * Un caso de garantía: la falla y, arriba, la solución (lo que la resolvió); debajo, plegado, lo que se hizo en cada
 * visita con lo que faltó, o el recorrido si se lo llevó el proveedor.
 */
function Garantia({
  caso: c,
  puedeCorregir,
  alCambiar,
}: {
  caso: CasoGarantia
  puedeCorregir: boolean
  alCambiar: () => void
}) {
  const [abierto, setAbierto] = useState(false)
  const cerrado = c.etapa === 'CERRADO'
  // Se lo llevó el proveedor, o lo atendió en sitio (nunca salió)
  const enviado = c.etapa === 'ENVIADO' || !!c.fechaEnvio
  const visitas = c.intervenciones ?? []
  const camino = enviado
    ? `Se lo llevó · ${c.diasFuera} ${c.diasFuera === 1 ? 'día' : 'días'} fuera`
    : visitas.length
      ? `En sitio · ${visitas.length} ${visitas.length === 1 ? 'visita' : 'visitas'}`
      : null
  const pasos: PasoDelCaso[] = [
    ...(enviado && c.fechaEnvio
      ? [
          {
            clave: 'envio',
            titulo: `Se lo llevó el proveedor · ${fecha(c.fechaEnvio)}`,
            tono: 'falta' as const,
          },
        ]
      : []),
    ...visitas.map((v, i): PasoDelCaso => ({
      clave: `v${v.id}`,
      titulo: `${enviado ? 'Avance' : 'Visita'} ${i + 1} · ${fecha(v.fecha)}`,
      detalle: v.detalle,
      visita: v,
      tono: v.solucionado ? 'listo' : 'falta',
    })),
    ...(enviado && cerrado && !visitas.some((v) => v.solucionado)
      ? [
          {
            clave: 'volvio',
            titulo: `Volvió · ${c.fechaDevolucion ? fecha(c.fechaDevolucion) : ''}`,
            tono: 'listo' as const,
          },
        ]
      : []),
  ]
  const estado = cerrado
    ? ((c.resultado && RESULTADO_GARANTIA[c.resultado]) ?? 'Cerrado')
    : c.pendiente
      ? `Falta: ${c.pendiente}`
      : c.etapa === 'ENVIADO'
        ? 'Con el proveedor'
        : 'Esperando al proveedor'

  return (
    <li className="flex gap-3 py-4">
      <span className="mt-0.5 grid size-8 shrink-0 place-items-center rounded-full border bg-violet-500/10 text-violet-700 dark:text-violet-300">
        <ShieldCheck className="size-4" aria-hidden />
      </span>
      <div className="min-w-0 flex-1">
        <p className="flex flex-wrap items-center gap-x-2 gap-y-1 text-sm">
          <span className="font-semibold">Garantía · {c.proveedor}</span>
          <span
            className={cn(
              'rounded-full px-2 py-0.5 text-[11px] font-medium',
              cerrado
                ? c.resultado === 'RECHAZADO'
                  ? 'bg-muted text-muted-foreground'
                  : 'bg-emerald-500/15 text-emerald-700 dark:text-emerald-400'
                : c.demorado
                  ? 'bg-red-500/15 text-red-700 dark:text-red-400'
                  : 'bg-amber-500/15 text-amber-700 dark:text-amber-400',
            )}
          >
            {estado}
          </span>
          {camino && (
            <span className="rounded-full border px-2 py-0.5 text-[11px] text-muted-foreground">
              {camino}
            </span>
          )}
        </p>
        <p className="mt-0.5 text-xs text-muted-foreground tabular-nums">
          Reportado {fecha(c.fechaReporte)}
          {c.fechaDevolucion ? ` · cerrado ${fecha(c.fechaDevolucion)}` : ''}
          {c.numeroCaso ? ` · caso ${c.numeroCaso}` : ''}
          {!cerrado && !enviado && c.diasFuera > 0
            ? ` · ${c.diasFuera} ${c.diasFuera === 1 ? 'día' : 'días'}`
            : ''}
          {c.demorado ? ' (demorado)' : ''}
        </p>
        <p className="mt-1 text-sm text-pretty">
          <span className="text-muted-foreground">Falla: </span>
          {c.falla}
        </p>

        {cerrado && (
          <SolucionDelCaso caso={c} puedeCorregir={puedeCorregir} alCambiar={alCambiar} />
        )}

        <div className="mt-2 flex flex-wrap items-center gap-x-4 gap-y-1">
          {pasos.length > 0 && (
            <button
              type="button"
              aria-expanded={abierto}
              className="inline-flex items-center gap-1 text-xs font-medium text-primary hover:underline"
              onClick={() => setAbierto((a) => !a)}
            >
              <ChevronDown
                className={cn('size-3.5 transition-transform', abierto && 'rotate-180')}
                aria-hidden
              />
              {abierto
                ? 'Ocultar'
                : enviado
                  ? `Ver el recorrido (${pasos.length})`
                  : visitas.length === 1
                    ? 'Ver la visita'
                    : `Ver las ${visitas.length} visitas`}
            </button>
          )}
          {c.tieneFormato && (
            <a
              href={urlApi(`/api/inventario/garantias/${c.id}/formato`)}
              target="_blank"
              rel="noreferrer"
              className="inline-flex items-center gap-1.5 text-xs font-medium text-primary hover:underline"
            >
              <FileText className="size-3.5" aria-hidden />
              Formato del caso
            </a>
          )}
        </div>

        {abierto && (
          <ol className="mt-3 flex flex-col" aria-label="Recorrido del caso">
            {pasos.map((p, i) => (
              <li key={p.clave} className="relative pb-3 pl-5 text-sm last:pb-0">
                {i < pasos.length - 1 && (
                  <span className="absolute top-4 bottom-0 left-[5px] w-px bg-border" aria-hidden />
                )}
                <span
                  className={cn(
                    'absolute top-1.5 left-0 size-[11px] rounded-full',
                    p.tono === 'listo'
                      ? 'bg-emerald-500'
                      : p.tono === 'falta'
                        ? 'bg-amber-500'
                        : 'bg-muted-foreground/40',
                  )}
                  aria-hidden
                />
                <p className="text-xs font-medium tabular-nums">
                  {p.titulo}
                  {p.visita?.registradoPor && (
                    <span className="font-normal text-muted-foreground">
                      {' '}
                      · registró {p.visita.registradoPor}
                    </span>
                  )}
                </p>
                {p.detalle && <p className="mt-0.5 text-pretty">{p.detalle}</p>}
                {p.visita?.pendiente && (
                  <p className="mt-1 inline-block rounded-md bg-amber-500/10 px-2 py-0.5 text-xs text-amber-700 dark:text-amber-400">
                    Faltó{' '}
                    {(
                      PENDIENTES_GARANTIA.find((t) => t.valor === p.visita?.pendienteTipo)
                        ?.titulo ?? 'algo'
                    ).toLowerCase()}
                    : {p.visita.pendiente}
                    {p.visita.fechaEstimada ? ` · estimado ${fecha(p.visita.fechaEstimada)}` : ''}
                  </p>
                )}
                {p.visita?.solucionado && (
                  <p className="mt-0.5 text-xs text-emerald-700 dark:text-emerald-400">
                    Quedó solucionado
                  </p>
                )}
                {p.visita?.tieneFormato && (
                  <a
                    href={urlApi(
                      `/api/inventario/garantias/${c.id}/intervenciones/${p.visita.id}/formato`,
                    )}
                    target="_blank"
                    rel="noreferrer"
                    className="mt-1 flex w-fit items-center gap-1.5 text-xs font-medium text-primary hover:underline"
                  >
                    <FileText className="size-3.5" aria-hidden />
                    Formato de la visita
                  </a>
                )}
              </li>
            ))}
          </ol>
        )}
      </div>
    </li>
  )
}

/** La solución de un caso cerrado (lo que resolvió la falla), con la opción de corregirla sin reabrir el caso */
function SolucionDelCaso({
  caso: c,
  puedeCorregir,
  alCambiar,
}: {
  caso: CasoGarantia
  puedeCorregir: boolean
  alCambiar: () => void
}) {
  const [editando, setEditando] = useState(false)
  const [texto, setTexto] = useState('')
  const [error, setError] = useState<string | null>(null)
  const [guardando, setGuardando] = useState(false)
  const visitas = c.intervenciones ?? []

  const guardar = async () => {
    if (!texto.trim()) {
      setError('Escribe qué resolvió la falla reportada.')
      return
    }
    setGuardando(true)
    try {
      await api.put(`/api/inventario/garantias/${c.id}/solucion`, { solucion: texto })
      toast.success('Solución corregida.')
      setEditando(false)
      alCambiar()
    } catch (e) {
      const err = ErrorApi.desde(e)
      setError(err.errores.solucion ?? err.message)
    } finally {
      setGuardando(false)
    }
  }

  return (
    <div className="mt-3 rounded-lg border border-emerald-500/30 bg-emerald-500/5 px-3 py-2.5">
      <div className="flex items-center gap-2">
        <p className="flex flex-1 items-center gap-1.5 text-[11px] font-medium tracking-wide text-emerald-700 uppercase dark:text-emerald-400">
          <CircleCheck className="size-3.5" aria-hidden />
          Solución
        </p>
        {puedeCorregir && !editando && (
          <Button
            variant="ghost"
            size="sm"
            className="-my-1 h-7 px-2 text-xs text-muted-foreground"
            onClick={() => {
              setTexto(c.detalleResultado ?? '')
              setError(null)
              setEditando(true)
            }}
          >
            <Pencil aria-hidden />
            Corregir
          </Button>
        )}
      </div>
      {editando ? (
        <div className="mt-2 flex flex-col gap-2">
          {visitas.length > 1 && (
            <div className="flex flex-wrap gap-1.5">
              {visitas.map((v, i) => (
                <button
                  key={v.id}
                  type="button"
                  className="max-w-full truncate rounded-full border bg-background px-3 py-1 text-xs hover:bg-muted"
                  onClick={() => setTexto(v.detalle)}
                >
                  Usar visita {i + 1}: {v.detalle}
                </button>
              ))}
            </div>
          )}
          <Textarea
            rows={2}
            maxLength={2000}
            aria-label="Solución del caso"
            placeholder="Qué resolvió la falla reportada"
            value={texto}
            aria-invalid={!!error || undefined}
            onChange={(e) => {
              setTexto(e.target.value)
              setError(null)
            }}
          />
          {error && <p className="text-sm text-destructive">{error}</p>}
          <div className="flex justify-end gap-2">
            <Button
              variant="outline"
              size="sm"
              disabled={guardando}
              onClick={() => setEditando(false)}
            >
              Cancelar
            </Button>
            <Button size="sm" disabled={guardando} onClick={guardar}>
              {guardando ? 'Guardando…' : 'Guardar solución'}
            </Button>
          </div>
        </div>
      ) : (
        <p className="mt-1 text-sm text-pretty whitespace-pre-line">
          {c.detalleResultado ?? 'Sin solución registrada.'}
          {c.equipoReemplazo ? ` · Equipo nuevo: ${c.equipoReemplazo}` : ''}
        </p>
      )}
    </div>
  )
}

/** Registrar lo que se atendió sin ticket, o corregirlo: problema, solución, fotos y fecha (en el panel lateral) */
function FormularioAtencion({
  abierto,
  atencion,
  base,
  urlFoto,
  alGuardar,
  alQuitarFoto,
  alCerrar,
}: {
  abierto: boolean
  atencion: AtencionEquipo | null
  base: string
  urlFoto: (id: number) => string
  alGuardar: (lista: AtencionEquipo[]) => void
  alQuitarFoto: (atencion: AtencionEquipo, fotoId: number) => Promise<void>
  alCerrar: () => void
}) {
  const movil = useIsMobile()
  const [problema, setProblema] = useState('')
  const [solucion, setSolucion] = useState('')
  const [cuando, setCuando] = useState(ahoraLocal())
  const [fotos, setFotos] = useState<FotoNueva[]>([])
  const [errores, setErrores] = useState<Record<string, string>>({})
  const [guardando, setGuardando] = useState(false)
  const vistas = useRef(fotos)
  useEffect(() => {
    vistas.current = fotos
  }, [fotos])

  // Cada vez que se abre, empieza con los datos de la atención (o vacío para una nueva)
  const [abiertoAntes, setAbiertoAntes] = useState<{ abierto: boolean; id: number | null }>({
    abierto: false,
    id: null,
  })
  const id = atencion?.id ?? null
  if (abierto !== abiertoAntes.abierto || (abierto && id !== abiertoAntes.id)) {
    setAbiertoAntes({ abierto, id })
    if (abierto && (!abiertoAntes.abierto || id !== abiertoAntes.id)) {
      setProblema(atencion?.problema ?? '')
      setSolucion(atencion?.solucion ?? '')
      setCuando(atencion?.fecha ? atencion.fecha.slice(0, 16) : ahoraLocal())
      setErrores({})
      setFotos([])
    }
  }
  useEffect(() => () => vistas.current.forEach((f) => URL.revokeObjectURL(f.vista)), [])

  const guardadas = atencion?.fotos ?? []
  const libres = MAXIMO_FOTOS_ATENCION - guardadas.length - fotos.length

  const agregar = (archivos: File[]) => {
    if (archivos.length > libres) {
      setErrores((e) => ({
        ...e,
        fotos: `Puedes subir como máximo ${MAXIMO_FOTOS_ATENCION} fotos.`,
      }))
    } else {
      setErrores(sinErrorDeFotos)
    }
    setFotos((previas) => [...previas, ...archivos.slice(0, Math.max(libres, 0)).map(fotoNueva)])
  }

  const quitar = (clave: string) => {
    setFotos((previas) => {
      const quitada = previas.find((f) => f.clave === clave)
      if (quitada) {
        URL.revokeObjectURL(quitada.vista)
      }
      return previas.filter((f) => f.clave !== clave)
    })
    setErrores(sinErrorDeFotos)
  }

  const cerrar = () => {
    vistas.current.forEach((f) => URL.revokeObjectURL(f.vista))
    setFotos([])
    alCerrar()
  }

  const guardar = async () => {
    const nuevos: Record<string, string> = {}
    if (!problema.trim()) {
      nuevos.problema = 'Cuenta qué tenía el equipo.'
    }
    if (!solucion.trim()) {
      nuevos.solucion = 'Cuenta qué se hizo para solucionarlo.'
    }
    if (Object.keys(nuevos).length) {
      setErrores(nuevos)
      return
    }
    setErrores({})
    setGuardando(true)
    const fechaEnviada = cuando ? `${cuando}:00` : null
    try {
      let lista: AtencionEquipo[]
      if (atencion?.id) {
        lista = await api.put<AtencionEquipo[]>(`${base}/atenciones/${atencion.id}`, {
          problema,
          solucion,
          fecha: fechaEnviada,
        })
        if (fotos.length) {
          const datos = new FormData()
          fotos.forEach((f) => datos.append('fotos', f.archivo, f.archivo.name))
          lista = await api.post<AtencionEquipo[]>(`${base}/atenciones/${atencion.id}/fotos`, datos)
        }
      } else if (fotos.length) {
        const datos = new FormData()
        datos.append('problema', problema)
        datos.append('solucion', solucion)
        if (fechaEnviada) {
          datos.append('fecha', fechaEnviada)
        }
        fotos.forEach((f) => datos.append('fotos', f.archivo, f.archivo.name))
        lista = await api.post<AtencionEquipo[]>(`${base}/atenciones`, datos)
      } else {
        lista = await api.post<AtencionEquipo[]>(`${base}/atenciones`, {
          problema,
          solucion,
          fecha: fechaEnviada,
        })
      }
      alGuardar(lista)
      toast.success(
        atencion ? 'Atención actualizada.' : 'Soporte registrado en el historial del equipo.',
      )
      cerrar()
    } catch (error) {
      const e = ErrorApi.desde(error)
      if (e.estado === 422 && Object.keys(e.errores).length) {
        // El servidor marca la foto con su número (fotos.0): se muestra junto a las fotos
        const deFoto = Object.entries(e.errores).find(([campo]) => campo.startsWith('fotos.'))
        setErrores(
          deFoto
            ? { ...e.errores, fotos: `Foto ${Number(deFoto[0].split('.')[1]) + 1}: ${deFoto[1]}` }
            : e.errores,
        )
      } else {
        toast.error(e.message)
      }
    } finally {
      setGuardando(false)
    }
  }

  return (
    <Sheet open={abierto} onOpenChange={(a) => !a && cerrar()}>
      <SheetContent
        side={movil ? 'bottom' : 'right'}
        className={movil ? 'h-[90dvh] rounded-t-2xl' : 'w-full sm:max-w-md'}
      >
        <SheetHeader className="border-b">
          <SheetTitle>{atencion ? 'Editar soporte' : 'Registrar soporte'}</SheetTitle>
          <SheetDescription>
            {atencion
              ? 'Corrige o completa lo registrado: problema, solución, fecha y fotos.'
              : 'Lo que atendiste en este equipo sin que nadie generara un ticket. Queda a tu nombre en su historial.'}
          </SheetDescription>
        </SheetHeader>

        <div className="flex flex-1 flex-col gap-4 overflow-y-auto px-4 pb-4">
          <div className="flex flex-col gap-1.5">
            <Label htmlFor="atencion-problema">Problema</Label>
            <Textarea
              id="atencion-problema"
              rows={3}
              maxLength={2000}
              placeholder="Qué tenía el equipo"
              value={problema}
              aria-invalid={!!errores.problema || undefined}
              onChange={(e) => setProblema(e.target.value)}
            />
            {errores.problema && <p className="text-sm text-destructive">{errores.problema}</p>}
          </div>
          <div className="flex flex-col gap-1.5">
            <Label htmlFor="atencion-solucion">Solución</Label>
            <Textarea
              id="atencion-solucion"
              rows={3}
              maxLength={2000}
              placeholder="Qué se hizo para solucionarlo"
              value={solucion}
              aria-invalid={!!errores.solucion || undefined}
              onChange={(e) => setSolucion(e.target.value)}
            />
            {errores.solucion && <p className="text-sm text-destructive">{errores.solucion}</p>}
          </div>

          <div className="flex flex-col gap-1.5">
            <span className="text-sm font-medium">
              Fotos{' '}
              <span className="font-normal text-muted-foreground">
                (opcional, hasta {MAXIMO_FOTOS_ATENCION})
              </span>
            </span>
            {(guardadas.length > 0 || fotos.length > 0) && (
              <ul className="flex flex-wrap gap-2">
                {guardadas.map((fotoId, i) => (
                  <li key={fotoId} className="relative size-20">
                    <img
                      src={urlFoto(fotoId)}
                      alt={`Foto guardada ${i + 1}`}
                      className="size-full rounded-md object-cover outline-1 -outline-offset-1 outline-black/10 dark:outline-white/10"
                    />
                    <BotonQuitar
                      etiqueta={`Quitar foto guardada ${i + 1}`}
                      onClick={() => atencion && alQuitarFoto(atencion, fotoId)}
                    />
                  </li>
                ))}
                {fotos.map((f) => (
                  <li key={f.clave} className="relative size-20">
                    <img
                      src={f.vista}
                      alt={f.archivo.name}
                      className="size-full rounded-md object-cover outline-1 -outline-offset-1 outline-black/10 dark:outline-white/10"
                    />
                    <BotonQuitar
                      etiqueta={`Quitar ${f.archivo.name}`}
                      onClick={() => quitar(f.clave)}
                    />
                  </li>
                ))}
              </ul>
            )}
            {libres > 0 && (
              <ElegirFotos
                compacto
                alElegir={agregar}
                alRechazar={(motivo) => setErrores((e) => ({ ...e, fotos: motivo }))}
                deshabilitado={guardando}
              />
            )}
            {errores.fotos ? (
              <p className="text-sm text-destructive">{errores.fotos}</p>
            ) : (
              <p className="text-xs text-muted-foreground">
                Por ejemplo, cómo estaba el equipo o la pantalla del error.
              </p>
            )}
          </div>

          <div className="flex flex-col gap-1.5">
            <Label htmlFor="atencion-fecha">Fecha y hora</Label>
            <Input
              id="atencion-fecha"
              type="datetime-local"
              className="sm:w-64"
              max={ahoraLocal()}
              value={cuando}
              aria-invalid={!!errores.fecha || undefined}
              onChange={(e) => setCuando(e.target.value)}
            />
            {errores.fecha ? (
              <p className="text-sm text-destructive">{errores.fecha}</p>
            ) : (
              <p className="text-xs text-muted-foreground">
                Cuándo se atendió; si fue antes, cámbiala.
              </p>
            )}
          </div>
        </div>

        <SheetFooter className="flex-row border-t">
          <Button variant="outline" className="flex-1" onClick={cerrar} disabled={guardando}>
            Cancelar
          </Button>
          <Button className="flex-1" onClick={guardar} disabled={guardando}>
            {guardando ? 'Guardando…' : atencion ? 'Guardar cambios' : 'Registrar'}
          </Button>
        </SheetFooter>
      </SheetContent>
    </Sheet>
  )
}

const sinErrorDeFotos = (errores: Record<string, string>) =>
  Object.fromEntries(Object.entries(errores).filter(([campo]) => campo !== 'fotos'))

function BotonQuitar({ etiqueta, onClick }: { etiqueta: string; onClick: () => void }) {
  return (
    <button
      type="button"
      className="absolute top-1 right-1 grid size-6 place-items-center rounded-full bg-background/90 shadow-sm after:absolute after:-inset-2 hover:text-destructive"
      aria-label={etiqueta}
      title={etiqueta}
      onClick={onClick}
    >
      <X className="size-3.5" aria-hidden />
    </button>
  )
}

const TONO_PLAZO = {
  vencido: 'bg-red-500/10 text-red-700 dark:text-red-400',
  alerta: 'bg-amber-500/15 text-amber-800 dark:text-amber-300',
  normal: 'border text-muted-foreground',
} as const

const TONO_ESTADO: Record<TicketAbierto['estado'], string> = {
  nuevo: 'border text-muted-foreground',
  en_progreso: 'bg-sky-500/10 text-sky-700 dark:text-sky-400',
  esperando_usuario: 'bg-amber-500/15 text-amber-800 dark:text-amber-300',
}

/** Los tickets abiertos del equipo, arriba de la línea de tiempo: en qué van, su plazo y quién los atiende */
function EnCurso({ tickets }: { tickets: TicketAbierto[] }) {
  const { abrir } = useVistaRapida()
  return (
    <section
      aria-label="Tickets en curso"
      className="mt-3 rounded-lg border border-amber-500/30 bg-amber-500/5 px-3 pt-2"
    >
      <h3 className="text-[11px] font-medium tracking-wide text-amber-800 uppercase dark:text-amber-300">
        En curso
      </h3>
      <ul className="divide-y divide-amber-500/20">
        {tickets.map((t) => {
          const plazo = plazoDelTicket(t.sla)
          return (
            <li key={t.id} className="flex gap-3 py-3">
              <span
                className="grid size-8 shrink-0 place-items-center rounded-full bg-background text-amber-700 dark:text-amber-400"
                aria-hidden
              >
                <Ticket className="size-4" />
              </span>
              <div className="min-w-0 flex-1">
                <p className="flex flex-wrap items-center gap-1.5">
                  <span className="font-mono text-sm font-medium">{t.codigo}</span>
                  <span
                    className={cn(
                      'rounded-full px-2 py-0.5 text-[11px] font-medium',
                      TONO_ESTADO[t.estado],
                    )}
                  >
                    {t.estadoEtiqueta}
                  </span>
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
                      {t.sla?.estado === 'pausada' ? (
                        <PauseCircle className="size-3" aria-hidden />
                      ) : (
                        <Clock className="size-3" aria-hidden />
                      )}
                      {plazo.texto}
                    </span>
                  )}
                </p>
                <p className="mt-1 text-sm text-pretty">{t.titulo}</p>
                <p className="mt-0.5 text-xs text-muted-foreground tabular-nums">
                  Abierto {fecha(t.creadoEn)}
                  {t.creador ? ` por ${t.creador}` : ''}
                  {' · '}
                  {t.asignado ? `lo atiende ${t.asignado}` : 'sin técnico asignado'}
                </p>
              </div>
              <Button
                variant="outline"
                size="sm"
                className="h-fit shrink-0"
                onClick={() => abrir('ticket', String(t.id))}
              >
                <PanelRightOpen aria-hidden />
                Ver ticket
              </Button>
            </li>
          )
        })}
      </ul>
    </section>
  )
}
