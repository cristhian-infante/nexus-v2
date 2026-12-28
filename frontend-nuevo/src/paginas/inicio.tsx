import { lazy, Suspense, useState, type ReactNode } from 'react'
import { Link } from '@tanstack/react-router'
import {
  AlarmClock,
  CalendarDays,
  CalendarX2,
  ChevronRight,
  CircleCheck,
  ClipboardCheck,
  Clock,
  FileSearch,
  FileSignature,
  FileX2,
  House,
  Inbox,
  ListChecks,
  Monitor,
  PackagePlus,
  MessageCircleReply,
  ThumbsUp,
  TriangleAlert,
  UserRound,
  UserRoundCheck,
  UserRoundPlus,
  Wrench,
  Zap,
  type LucideIcon,
} from 'lucide-react'
import { Button } from '@/components/ui/button'
import { Skeleton } from '@/components/ui/skeleton'
import { CuadroDeEquipo } from '@/compartido/icono-equipo'
import { useVistaRapida } from '@/compartido/vista-rapida'
import { Encabezado } from '@/diseno/encabezado'
import { pantallaDe } from '@/diseno/menu'
import { ESTADOS } from '@/modulos/inventario/equipos/modelo'
import { usePorCompletar } from '@/modulos/operaciones/compras/compra-de-equipos'
import { AvisoDeFirma } from '@/modulos/operaciones/firmas-correo/mi-firma'
import { ErrorApi } from '@/nucleo/api'
import { useTituloDePantalla } from '@/nucleo/camino'
import { fecha, fechaHora } from '@/nucleo/formato'
import { useSesion } from '@/nucleo/sesion'
import { cn } from '@/lib/utils'
import { Accesos } from './accesos'
import { Actividad } from './actividad'
import { Cifras } from './cifras'
import { DonaDePlazos } from './dona-de-plazos'
import { VideoGuia } from './guia/video-guia'
import { Plazos } from './plazos'
import { Tarjeta, VerTodo } from './tarjeta'
import { usePendientes } from './pendientes'
import {
  avisosDelInventario,
  avanceDe,
  nombreDeEquipo,
  type MiEquipo,
  type ResumenInicio,
  type Tarea,
  type TicketResumido,
} from './inicio-modelo'

/** Lo que dice el botón de cada pendiente: lo que se va a hacer allí */
const VERBOS: Record<string, string> = {
  vencidos: 'Atender',
  sinAsignar: 'Repartir',
  misAsignados: 'Atender',
  porAprobar: 'Aprobar',
  porAtender: 'Atender',
  actas: 'Firmar',
  mantenimientosPorFirmar: 'Firmar',
  bajasPorFirmar: 'Firmar',
  mantenimientosAtrasados: 'Atender',
  mantenimientosSemana: 'Ver',
  papel: 'Revisar',
  esperando: 'Responder',
  confirmar: 'Confirmar',
}

/** Un ícono por pendiente: se reconoce sin leer */
const ICONO_TAREA: Record<string, LucideIcon> = {
  vencidos: AlarmClock,
  sinAsignar: UserRoundPlus,
  misAsignados: UserRoundCheck,
  porAprobar: ClipboardCheck,
  porAtender: Inbox,
  actas: FileSignature,
  mantenimientosPorFirmar: Wrench,
  bajasPorFirmar: FileX2,
  mantenimientosAtrasados: CalendarX2,
  mantenimientosSemana: CalendarDays,
  papel: FileSearch,
  esperando: MessageCircleReply,
  confirmar: ThumbsUp,
}

const TONO: Record<Tarea['tono'], string> = {
  urgente: 'bg-destructive/10 text-destructive',
  atencion: 'bg-chart-4/12 text-chart-4',
  normal: 'bg-accent text-primary',
}

const PanelDeRegistro = lazy(() =>
  import('@/modulos/inventario/equipos/registro/registrar-equipos').then((m) => ({
    default: m.PanelDeRegistro,
  })),
)

const EQUIPOS_A_LA_VISTA = 3

/** Pendientes que TI ya ve en las cifras y en la lista de tickets */
const EN_LAS_CIFRAS = new Set(['vencidos', 'sinAsignar', 'misAsignados'])

/**
 * Inicio. TI ve sus accesos, las cifras del día, los tickets por atender y lo urgente, y
 * debajo los plazos, el inventario y lo último que pasó; quien no es TI, lo que
 * le toca, en qué va lo que pidió, y sus equipos.
 */
export function Inicio() {
  useTituloDePantalla('Inicio')
  const { usuario, puede } = useSesion()
  const [registrando, setRegistrando] = useState(false)
  const [registroUsado, setRegistroUsado] = useState(false)
  const { consulta, tareas } = usePendientes()
  const r = consulta.data
  const hoy = new Date().toLocaleDateString('es-PE', {
    weekday: 'long',
    day: 'numeric',
    month: 'long',
    year: 'numeric',
  })

  const fechaDeHoy = hoy[0].toUpperCase() + hoy.slice(1)

  return (
    <>
      <Encabezado
        icono={House}
        titulo={
          <>
            <span className="max-md:hidden">Inicio</span>
            <span className="md:hidden">Hola, {usuario.nombre.split(' ')[0]}</span>
          </>
        }
        detalle={
          <>
            {r?.soporte && <span className="max-md:hidden">Resumen de operaciones de TI, </span>}
            {r?.soporte ? hoy : fechaDeHoy}
          </>
        }
      >
        {puede('inventario.equipos.crear') && (
          <Button
            variant="outline"
            onClick={() => {
              setRegistroUsado(true)
              setRegistrando(true)
            }}
          >
            <PackagePlus aria-hidden />
            Registrar equipos
          </Button>
        )}
      </Encabezado>
      {registroUsado && (
        <Suspense fallback={null}>
          <PanelDeRegistro abierto={registrando} alCerrar={() => setRegistrando(false)} />
        </Suspense>
      )}

      {consulta.isError ? (
        <Tarjeta titulo="No se pudo cargar tu inicio">
          <p className="p-4 text-sm text-muted-foreground" role="alert">
            {ErrorApi.desde(consulta.error).message}
          </p>
        </Tarjeta>
      ) : !r ? (
        <div className="grid gap-4 lg:grid-cols-12">
          <div className="hoja h-96 p-5 lg:col-span-8">
            <Skeleton className="h-full" />
          </div>
          <div className="hoja h-96 p-5 lg:col-span-4">
            <Skeleton className="h-full" />
          </div>
        </div>
      ) : (
        // Para marcar vencidos: la hora en que llegaron los datos (se actualizan cada minuto)
        <Contenido r={r} ahora={consulta.dataUpdatedAt} tareas={tareas} />
      )}
    </>
  )
}

/** Solo las tarjetas que tienen algo para quien mira: lo que no hay no deja un hueco */
export function Contenido({
  r,
  ahora,
  tareas,
}: {
  r: ResumenInicio
  ahora: number
  tareas: Tarea[]
}) {
  const { puede, usuario } = useSesion()
  const { soporte, estadisticas, misEquipos } = r
  const pestanas = pestanasDe(r, ahora)
  const porHacer = soporte ? tareas.filter((t) => !EN_LAS_CIFRAS.has(t.clave)) : tareas
  const vencidos = soporte?.vencidos ?? 0
  const pendientes = (porHacer.length > 0 || vencidos > 0) && (
    <Pendientes tareas={porHacer} vencidos={vencidos} esTi={!!soporte} />
  )
  const equipos = misEquipos.length > 0 && (
    <MisEquipos
      titulo={soporte ? 'A tu cargo' : 'Tus equipos'}
      equipos={misEquipos}
      veFicha={puede('inventario.equipos.ver-detalle')}
    />
  )
  const inventario = estadisticas && (
    <Inventario r={r} estadisticas={estadisticas} enlaces={puede('inventario.equipos.ver')} />
  )

  if (soporte)
    return (
      <div className="flex flex-col gap-4">
        <Accesos r={r} />
        <AvisoDeFirma usuario={usuario.id} />
        <Cifras r={r} />
        <div className={FILA}>
          <div className="min-w-0 grow-[3] basis-[38rem] max-sm:basis-full">
            {/* Quien reparte ve primero los de todos; un técnico, los suyos */}
            <EnMarcha
              pestanas={pestanas}
              primera={puede('soporte.tickets.repartir') ? 'plazos' : 'tickets'}
            />
          </div>
          {(pendientes || equipos) && (
            <div className={cn(TERCIO, 'flex flex-col gap-4 *:h-auto *:shrink-0 *:grow')}>
              {pendientes}
              {equipos}
            </div>
          )}
        </div>
        <div className={FILA}>
          <div className={TERCIO}>
            <Tarjeta
              titulo="Tickets por plazo"
              icono={Clock}
              extra={
                <VerTodo to="/soporte/tickets" search={{ vista: 'activos' }}>
                  Ver todos
                </VerTodo>
              }
            >
              <DonaDePlazos />
            </Tarjeta>
          </div>
          {inventario && <div className={TERCIO}>{inventario}</div>}
          <div className={TERCIO}>
            <Tarjeta titulo="Actividad reciente" icono={Zap}>
              <Actividad />
            </Tarjeta>
          </div>
        </div>
      </div>
    )

  return (
    <div className="flex flex-col gap-4">
      <Accesos r={r} />
      <VideoGuia usuario={usuario.id} />
      <AvisoDeFirma usuario={usuario.id} />
      {!pestanas.length && !pendientes && (
        <p className="hoja flex items-center gap-3 p-4 text-sm">
          <CircleCheck className="size-5 shrink-0 text-chart-3" aria-hidden />
          Estás al día. Cuando pidas algo, aquí verás en qué va.
        </p>
      )}
      {(pendientes || pestanas.length > 0) && (
        <div className={FILA}>
          {pendientes && <div className={TERCIO}>{pendientes}</div>}
          {pestanas.length > 0 && (
            <div className="min-w-0 grow-[2] basis-[28rem]">
              <EnMarcha pestanas={pestanas} />
            </div>
          )}
        </div>
      )}
      <div className={FILA}>
        {inventario && <div className={TERCIO}>{inventario}</div>}
        {equipos && <div className={TERCIO}>{equipos}</div>}
      </div>
    </div>
  )
}

/** Tarjetas en fila, del mismo alto; las que no entran bajan y ninguna deja su hueco */
const FILA = 'flex flex-wrap gap-4'
const TERCIO = 'min-w-0 grow basis-[20rem] empty:hidden max-sm:basis-full'

interface Pestana {
  id: string
  titulo: string
  cuenta?: number
  ver: () => ReactNode
}

/** Las pestañas del panel grande: solo las que tienen algo para quien mira */
function pestanasDe(r: ResumenInicio, ahora: number): Pestana[] {
  const { soporte, mios } = r
  const pedidos = mios.tickets.length + mios.solicitudes.length
  return [
    ...(soporte ? [{ id: 'plazos', titulo: 'Por atender', ver: () => <Plazos /> }] : []),
    ...(soporte?.cola.length
      ? [
          {
            id: 'tickets',
            titulo: 'Tus tickets',
            cuenta: soporte.misAsignados,
            ver: () => (
              <ul className="divide-y">
                {soporte.cola.map((t) => (
                  <FilaTicket key={t.id} t={t} ahora={ahora} search={{ vista: 'mios', t: t.id }} />
                ))}
              </ul>
            ),
          },
        ]
      : []),
    ...(mios.porAprobar.length
      ? [
          {
            id: 'aprobar',
            titulo: 'Esperan tu aprobación',
            cuenta: mios.solicitudesPorAprobar,
            ver: () => <PorAprobar solicitudes={mios.porAprobar} />,
          },
        ]
      : []),
    ...(pedidos
      ? [
          {
            id: 'pediste',
            titulo: 'Lo que pediste',
            cuenta: pedidos,
            ver: () => <LoQuePediste r={r} ahora={ahora} />,
          },
        ]
      : []),
  ]
}

function EnMarcha({ pestanas, primera }: { pestanas: Pestana[]; primera?: string }) {
  const [elegida, setElegida] = useState<string | null>(null)
  const actual = pestanas.find((p) => p.id === (elegida ?? primera)) ?? pestanas[0]
  // Una sola no es una pestaña: es el título
  if (pestanas.length === 1) {
    return (
      <Tarjeta titulo={actual.titulo} icono={ListChecks}>
        {actual.id === 'plazos' ? actual.ver() : <div className="px-4 py-1">{actual.ver()}</div>}
      </Tarjeta>
    )
  }

  return (
    <section aria-label="En marcha" className="hoja h-full min-w-0 overflow-hidden">
      <div
        role="tablist"
        aria-label="En marcha"
        className="flex gap-5 overflow-x-auto border-b px-4 [scrollbar-width:none]"
      >
        {pestanas.map((p) => (
          <button
            key={p.id}
            type="button"
            role="tab"
            aria-selected={p === actual}
            onClick={() => setElegida(p.id)}
            className="min-h-12 border-b-[3px] border-transparent pt-1 text-sm font-medium whitespace-nowrap text-muted-foreground outline-none hover:text-foreground focus-visible:text-primary aria-selected:border-primary aria-selected:text-foreground"
          >
            {p.titulo}
            {p.cuenta !== undefined && (
              <span className="ml-1.5 font-normal text-muted-foreground tabular-nums">
                {p.cuenta}
              </span>
            )}
          </button>
        ))}
      </div>
      <div
        role="tabpanel"
        aria-label={actual.titulo}
        className={cn(actual.id !== 'plazos' && 'px-4 py-1')}
      >
        {actual.ver()}
      </div>
    </section>
  )
}

/** Lo que espera algo de la persona: cada fila lleva a su lista ya filtrada */
function Pendientes({
  tareas,
  vencidos,
  esTi,
}: {
  tareas: Tarea[]
  vencidos: number
  esTi: boolean
}) {
  return (
    <Tarjeta
      titulo={vencidos ? 'Atención prioritaria' : esTi ? 'Pendientes' : 'Te toca a ti'}
      icono={vencidos ? TriangleAlert : ListChecks}
      urgente={vencidos > 0}
      extra={
        vencidos > 0 && (
          <Link
            to="/soporte/tickets"
            search={{ vista: 'vencidos' } as never}
            className="rounded-full bg-[#d92d2a] px-2.5 py-1 text-xs font-semibold text-white outline-none hover:bg-[#b92522] focus-visible:ring-2 focus-visible:ring-ring"
          >
            {vencidos} {vencidos === 1 ? 'vencido' : 'vencidos'}
          </Link>
        )
      }
    >
      <ul className="divide-y px-4">
        {tareas.map((t) => (
          <li key={t.clave} className="flex min-h-14 items-center gap-3 max-md:min-h-16">
            <span
              className={cn(
                'grid size-8 shrink-0 place-items-center rounded-lg max-md:size-10.5 max-md:rounded-xl',
                TONO[t.tono],
              )}
            >
              <IconoDeTarea tarea={t} />
            </span>
            <span className="min-w-0 flex-1 text-sm leading-snug text-pretty">{t.titulo}</span>
            <b className="font-semibold tabular-nums">{t.cantidad}</b>
            <Button asChild variant="outline" size="sm">
              <Link
                to={t.destino.to}
                search={t.destino.search as never}
                aria-label={`${VERBOS[t.clave] ?? 'Ver'}: ${t.titulo}`}
              >
                {VERBOS[t.clave] ?? 'Ver'}
              </Link>
            </Button>
          </li>
        ))}
      </ul>
    </Tarjeta>
  )
}

function IconoDeTarea({ tarea }: { tarea: Tarea }) {
  const Icono = ICONO_TAREA[tarea.clave] ?? pantallaDe(tarea.destino.to)?.icono ?? CircleCheck
  return <Icono className="size-4.5 max-md:size-5.5" aria-hidden />
}

function PorAprobar({ solicitudes }: { solicitudes: ResumenInicio['mios']['porAprobar'] }) {
  return (
    <ul className="divide-y">
      {solicitudes.map((s) => (
        <li key={s.id} className="flex items-center gap-3 py-2.5">
          <span className="min-w-0 flex-1">
            <span className="block truncate text-sm">{s.persona}</span>
            <span className="block text-xs text-muted-foreground">
              {s.codigo} · {s.estadoEtiqueta} · {fecha(s.creadaAt)}
            </span>
          </span>
          <Button asChild variant="outline" size="sm">
            <Link to="/soporte/solicitudes" search={{ vista: 'por_aprobar', s: s.id }}>
              Revisar
            </Link>
          </Button>
        </li>
      ))}
    </ul>
  )
}

function FilaTicket({
  t,
  ahora,
  search,
  conPlazo = true,
}: {
  t: TicketResumido
  ahora: number
  search: { vista?: string; t: number }
  /** El plazo es de TI: a quien pidió el ticket le basta su estado */
  conPlazo?: boolean
}) {
  const vencido = conPlazo && t.venceResolucionAt && new Date(t.venceResolucionAt).getTime() < ahora
  return (
    <li>
      <Link
        to="/soporte/tickets"
        search={search as never}
        className="-mx-2 flex items-center gap-3 rounded-lg px-2 py-2.5 hover:bg-muted/60"
      >
        <span className="min-w-0 flex-1">
          <span className="block truncate text-sm">{t.titulo}</span>
          <span className="block text-xs text-muted-foreground">
            {t.codigo} · {t.estadoEtiqueta}
          </span>
          {!conPlazo && <Avance de={avanceDe('ticket', t.estado)} />}
        </span>
        {vencido ? (
          <span className="shrink-0 rounded-full bg-destructive/10 px-2 py-0.5 text-[11px] font-medium text-destructive">
            Vencido
          </span>
        ) : conPlazo && t.venceResolucionAt ? (
          <span className="shrink-0 text-xs text-muted-foreground">
            Vence {fechaHora(t.venceResolucionAt)}
          </span>
        ) : null}
      </Link>
    </li>
  )
}

/** Por dónde va lo que pidió, en pasos; el estado ya está escrito al lado */
function Avance({ de: avance }: { de: ReturnType<typeof avanceDe> }) {
  if (!avance) return null
  return (
    <span className="mt-2 mb-0.5 flex max-w-72 gap-1" aria-hidden>
      {Array.from({ length: avance.de }, (_, i) => (
        <span
          key={i}
          className={cn('h-1.5 flex-1 rounded-full', i < avance.paso ? 'bg-primary' : 'bg-border')}
        />
      ))}
    </span>
  )
}

/** Lo que la persona pidió: sus tickets abiertos y sus últimas solicitudes */
function LoQuePediste({ r, ahora }: { r: ResumenInicio; ahora: number }) {
  const { tickets, solicitudes } = r.mios
  return (
    <ul className="divide-y">
      {tickets.map((t) => (
        <FilaTicket key={`t${t.id}`} t={t} ahora={ahora} search={{ t: t.id }} conPlazo={false} />
      ))}
      {solicitudes.map((s) => (
        <li key={`s${s.id}`}>
          <Link
            to="/soporte/solicitudes"
            search={{ vista: 'mias', s: s.id }}
            className="-mx-2 flex items-center gap-3 rounded-lg px-2 py-2.5 hover:bg-muted/60"
          >
            <span className="min-w-0 flex-1">
              <span className="block truncate text-sm">Solicitud para {s.persona}</span>
              <span className="block text-xs text-muted-foreground">
                {s.codigo} · {fecha(s.creadaAt)}
              </span>
              <Avance de={avanceDe('solicitud', s.estado)} />
            </span>
            <span className="shrink-0 text-xs text-muted-foreground">{s.estadoEtiqueta}</span>
          </Link>
        </li>
      ))}
    </ul>
  )
}

/** Unos pocos a la vista; al pedir todos, la lista se desliza y la tarjeta no crece */
function MisEquipos({
  titulo,
  equipos,
  veFicha,
}: {
  titulo: string
  equipos: MiEquipo[]
  veFicha: boolean
}) {
  const { abrir } = useVistaRapida()
  const [todos, setTodos] = useState(false)
  // Primero los que esperan la firma del acta
  const ordenados = [...equipos].sort((a, b) => Number(b.actaPendiente) - Number(a.actaPendiente))
  const visibles = todos ? ordenados : ordenados.slice(0, EQUIPOS_A_LA_VISTA)
  return (
    <Tarjeta
      titulo={titulo}
      icono={UserRound}
      extra={
        equipos.length > EQUIPOS_A_LA_VISTA && (
          <Button variant="link" size="sm" className="px-0" onClick={() => setTodos(!todos)}>
            {todos ? 'Ver menos' : `Ver los ${equipos.length}`}
          </Button>
        )
      }
    >
      <ul className={cn('divide-y px-4', todos && 'max-h-45 overflow-y-auto')}>
        {visibles.map((e) => {
          const contenido = (
            <>
              <CuadroDeEquipo tipo={e.tipo} />
              <span className="min-w-0 flex-1">
                <span className="block truncate text-sm font-medium">{nombreDeEquipo(e)}</span>
                <span className="block truncate text-xs text-muted-foreground">
                  {[
                    e.tipo !== nombreDeEquipo(e) && e.tipo,
                    e.lineaNumero && `línea ${e.lineaNumero}`,
                  ]
                    .filter(Boolean)
                    .join(', ')}
                </span>
              </span>
              {e.actaPendiente && (
                <span className="shrink-0 rounded-full bg-amber-500/12 px-2 py-0.5 text-[11px] font-medium text-amber-800 dark:text-amber-300">
                  Acta por firmar
                </span>
              )}
            </>
          )
          const clase = '-mx-2 flex items-center gap-3 rounded-md px-2 py-2.5'
          return (
            <li key={e.asignacionId}>
              {!veFicha ? (
                <button
                  type="button"
                  onClick={() => abrir('mi-equipo', e.etiqueta)}
                  className={cn(
                    clase,
                    'w-[calc(100%+1rem)] text-left outline-none hover:bg-muted/60 focus-visible:ring-2 focus-visible:ring-ring',
                  )}
                >
                  {contenido}
                  <ChevronRight className="size-4 shrink-0 text-muted-foreground" aria-hidden />
                </button>
              ) : e.actaPendiente && e.actaId ? (
                <Link
                  to="/inventario/actas"
                  search={{ a: e.actaId }}
                  className={cn(clase, 'hover:bg-muted/60')}
                >
                  {contenido}
                </Link>
              ) : (
                <Link
                  to="/inventario/equipos/$etiqueta"
                  params={{ etiqueta: e.etiqueta }}
                  className={cn(clase, 'hover:bg-muted/60')}
                >
                  {contenido}
                </Link>
              )}
            </li>
          )
        })}
      </ul>
    </Tarjeta>
  )
}

/** "82 %"; lo que no llega a 1 no se redondea a cero */
const porcentaje = (parte: number) => (parte < 0.01 ? '<1 %' : `${Math.round(parte * 100)} %`)

/** Los equipos por estado, cada uno con su barra; lleva a la lista ya filtrada */
function Inventario({
  r,
  estadisticas,
  enlaces,
}: {
  r: ResumenInicio
  estadisticas: NonNullable<ResumenInicio['estadisticas']>
  enlaces: boolean
}) {
  const { puede } = useSesion()
  const sinCompra = usePorCompletar(puede('operaciones.compras.ver')).data
  const avisos = avisosDelInventario(
    r,
    Array.isArray(sinCompra) ? sinCompra.filter((e) => e.desde).length : 0,
  )
  const estados = estadisticas.estados.filter((e) => e.total > 0).sort((a, b) => b.total - a.total)
  const info = (estado: string) =>
    ESTADOS[estado as keyof typeof ESTADOS] ?? { nombre: estado, punto: 'bg-zinc-400' }
  return (
    <Tarjeta
      titulo="Equipos por estado"
      icono={Monitor}
      extra={
        <span className="text-sm text-muted-foreground tabular-nums">
          {estadisticas.total} registrados
        </span>
      }
    >
      <ul className="py-2">
        {estados.map((e) => {
          const clase =
            'grid min-h-9 grid-cols-[8.5rem_minmax(0,1fr)_3rem_3rem] items-center gap-3 px-4 text-sm'
          const contenido = (
            <>
              <span className="truncate">{info(e.estado).nombre}</span>
              <span aria-hidden>
                <span
                  className={cn('block h-2 min-w-1 rounded-full', info(e.estado).punto)}
                  style={{ width: `${(e.total / estados[0].total) * 100}%` }}
                />
              </span>
              <b className="text-right font-semibold tabular-nums">{e.total}</b>
              <span className="text-right text-muted-foreground tabular-nums">
                {porcentaje(e.total / estadisticas.total)}
              </span>
            </>
          )
          return (
            <li key={e.estado}>
              {enlaces ? (
                <Link
                  to="/inventario/equipos"
                  search={{ estado: e.estado }}
                  className={cn(clase, 'hover:bg-muted/60')}
                >
                  {contenido}
                </Link>
              ) : (
                <span className={clase}>{contenido}</span>
              )}
            </li>
          )
        })}
      </ul>
      {avisos.length > 0 && (
        <ul aria-label="Por revisar" className="mt-auto border-t py-1">
          {avisos.map((a) => (
            <li key={a.titulo}>
              <Link
                to={a.to}
                search={a.search as never}
                className="flex min-h-9 items-center gap-2.5 px-4 text-sm outline-none hover:bg-muted/60 focus-visible:ring-2 focus-visible:ring-ring"
              >
                <TriangleAlert className="size-4 shrink-0 text-chart-4" aria-hidden />
                <span className="min-w-0 flex-1 truncate">{a.titulo}</span>
                <b className="font-semibold tabular-nums">{a.cantidad}</b>
                <ChevronRight className="size-4 text-muted-foreground" aria-hidden />
              </Link>
            </li>
          ))}
        </ul>
      )}
    </Tarjeta>
  )
}
