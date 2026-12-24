import { useState, type ReactNode } from 'react'
import { Link, useNavigate } from '@tanstack/react-router'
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
  Inbox,
  Laptop,
  MessageCircleReply,
  ThumbsUp,
  Ticket,
  UserRound,
  UserRoundCheck,
  UserRoundPlus,
  Wrench,
  type LucideIcon,
} from 'lucide-react'
import { Button } from '@/components/ui/button'
import { Skeleton } from '@/components/ui/skeleton'
import { CuadroDeEquipo } from '@/compartido/icono-equipo'
import { useVistaRapida } from '@/compartido/vista-rapida'
import { Encabezado } from '@/diseno/encabezado'
import { pantallaDe } from '@/diseno/menu'
import { ESTADOS } from '@/modulos/inventario/equipos/modelo'
import { MiFirmaDeCorreo } from '@/modulos/operaciones/firmas-correo/mi-firma'
import { NuevaSolicitud } from '@/modulos/soporte/solicitudes/nueva-solicitud'
import { NuevoTicket } from '@/modulos/soporte/tickets/nuevo-ticket'
import { ErrorApi } from '@/nucleo/api'
import { useTituloDePantalla } from '@/nucleo/camino'
import { fecha, fechaHora } from '@/nucleo/formato'
import { useSesion } from '@/nucleo/sesion'
import { cn } from '@/lib/utils'
import { VideoGuia, yaVioLaGuia } from './guia/video-guia'
import { Plazos } from './plazos'
import { usePendientes } from './pendientes'
import {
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

const EQUIPOS_A_LA_VISTA = 5

/**
 * Inicio: en la franja, las cifras de la mesa de ayuda y del inventario (solo para quien puede verlas); debajo, los
 * tickets por plazo y lo demás que está en marcha, lo que le toca hacer, los equipos por estado y los que tiene a cargo.
 */
export function Inicio() {
  useTituloDePantalla('Inicio')
  const { puede, usuario } = useSesion()
  const navigate = useNavigate()
  const [nuevoTicket, setNuevoTicket] = useState(false)
  const [nuevaSolicitud, setNuevaSolicitud] = useState(false)
  const { consulta, tareas } = usePendientes()
  const r = consulta.data
  const hoy = new Date().toLocaleDateString('es-PE', {
    weekday: 'long',
    day: 'numeric',
    month: 'long',
    year: 'numeric',
  })

  return (
    <>
      <Encabezado
        titulo={
          <>
            <span className="max-md:hidden">Inicio</span>
            <span className="md:hidden">Hola, {usuario.nombre.split(' ')[0]}</span>
          </>
        }
        detalle={hoy[0].toUpperCase() + hoy.slice(1)}
        debajo={r && <Cifras r={r} veEquipos={puede('inventario.equipos.ver')} />}
      >
        {r?.acciones.crearSolicitud && (
          <Button variant="outline" onClick={() => setNuevaSolicitud(true)}>
            Nueva solicitud
          </Button>
        )}
        {r?.acciones.crearTicket && (
          <Button onClick={() => setNuevoTicket(true)}>Nuevo ticket</Button>
        )}
      </Encabezado>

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

      <NuevoTicket
        abierto={nuevoTicket}
        alCerrar={() => setNuevoTicket(false)}
        alVer={(id) => navigate({ to: '/soporte/tickets', search: { t: id } })}
      />
      <NuevaSolicitud
        abierta={nuevaSolicitud}
        alCerrar={() => setNuevaSolicitud(false)}
        alVer={(id) => navigate({ to: '/soporte/solicitudes', search: { vista: 'mias', s: id } })}
      />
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
  // Primero, hasta que lo vea; después queda al final, sin quitarle el lugar a lo pendiente
  const [guiaVista] = useState(() => yaVioLaGuia(usuario.id))
  const guia = !r.soporte && <VideoGuia usuario={usuario.id} />
  const pestanas = pestanasDe(r, ahora)
  const enMarcha = pestanas.length > 0
  const pendientes = tareas.length > 0
  return (
    <div className="flex flex-col gap-4">
      {!guiaVista && guia}
      {!enMarcha && !pendientes && (
        <p className="hoja flex items-center gap-3 p-4 text-sm">
          <CircleCheck className="size-5 shrink-0 text-chart-3" aria-hidden />
          Estás al día. Cuando pidas algo, aquí verás en qué va.
        </p>
      )}
      {(enMarcha || pendientes) && (
        <div className="grid grid-cols-1 items-start gap-4 lg:grid-cols-12">
          {enMarcha && (
            <EnMarcha
              pestanas={pestanas}
              className={cn('max-md:order-1', pendientes ? 'lg:col-span-8' : 'lg:col-span-12')}
            />
          )}
          {pendientes && (
            <Pendientes tareas={tareas} className={enMarcha ? 'lg:col-span-4' : 'lg:col-span-12'} />
          )}
        </div>
      )}
      <div className="grid grid-cols-[repeat(auto-fit,minmax(min(100%,28rem),1fr))] items-start gap-4 empty:hidden">
        {r.estadisticas && (
          <Inventario estadisticas={r.estadisticas} enlaces={puede('inventario.equipos.ver')} />
        )}
        {r.misEquipos.length > 0 && (
          <Tarjeta titulo="A tu cargo">
            <MisEquipos equipos={r.misEquipos} veFicha={puede('inventario.equipos.ver-detalle')} />
          </Tarjeta>
        )}
        <MiFirmaDeCorreo />
      </div>
      {guiaVista && guia}
    </div>
  )
}

interface Cifra {
  titulo: string
  valor: number
  nota?: string
  icono: LucideIcon
  urgente?: boolean
  to: string
  search: Record<string, string>
}

/** Las cifras del día, en vidrio sobre la franja: cada una lleva a su lista ya filtrada */
function Cifras({ r, veEquipos }: { r: ResumenInicio; veEquipos: boolean }) {
  const { soporte, estadisticas, mios } = r
  const libres = estadisticas?.estados.find((e) => e.estado === 'DISPONIBLE')?.total ?? 0
  const tickets = (vista: string) => ({ to: '/soporte/tickets', search: { vista } })
  const cifras: Cifra[] = [
    ...(soporte
      ? [
          {
            titulo: 'Tickets abiertos',
            valor: soporte.abiertos,
            nota: soporte.creadosHoy === 1 ? '1 creado hoy' : `${soporte.creadosHoy} creados hoy`,
            icono: Ticket,
            ...tickets('activos'),
          },
          {
            titulo: 'Vencidos',
            valor: soporte.vencidos,
            icono: Clock,
            urgente: soporte.vencidos > 0,
            ...tickets('vencidos'),
          },
          {
            titulo: 'Sin asignar',
            valor: soporte.sinAsignar,
            icono: UserRound,
            ...tickets('sin_asignar'),
          },
          {
            titulo: 'Resueltos',
            valor: soporte.resueltosSemana,
            nota: 'en 7 días',
            icono: CircleCheck,
            ...tickets('cerrados'),
          },
          {
            titulo: 'Actas por firmar',
            valor: mios.actasPorFirmar,
            icono: FileSignature,
            to: '/inventario/actas',
            search: { vista: 'MIAS' },
          },
        ]
      : []),
    ...(estadisticas && veEquipos
      ? [
          {
            titulo: 'Equipos',
            valor: estadisticas.total,
            nota: `${libres} libres`,
            icono: Laptop,
            to: '/inventario/equipos',
            search: {},
          },
        ]
      : []),
  ]
  if (cifras.length < 2) return null
  return (
    <ul
      data-heroe
      className="mt-4 mb-2 flex flex-wrap gap-px overflow-hidden rounded-xl border border-white/20 p-1.5 md:grid md:grid-cols-3 md:bg-white/15 md:p-0 xl:grid-flow-col xl:auto-cols-fr xl:grid-cols-none"
    >
      {cifras.map(({ titulo, valor, nota, icono: Icono, urgente, to, search }, i) => (
        <li
          key={titulo}
          className={cn(
            'md:bg-[#1a3c78] md:dark:bg-[#1b3259]',
            // En el celular la primera manda, con su avance; las demás van debajo
            i === 0 ? 'basis-full' : 'grow basis-[30%]',
          )}
        >
          <Link
            to={to}
            search={search as never}
            className="block h-full rounded-2xl px-2.5 py-2.5 transition-colors md:rounded-none md:px-4 md:py-3 outline-none hover:bg-white/8 focus-visible:ring-2 focus-visible:ring-white focus-visible:ring-inset"
          >
            <span className="flex items-center gap-1.5 text-sm text-[#c9d8f0]">
              <Icono className={cn('size-4 shrink-0', i > 0 && 'max-md:hidden')} aria-hidden />
              <span className={cn('truncate', i > 0 && 'max-md:text-xs')}>{titulo}</span>
            </span>
            <span className="mt-0.5 flex items-baseline gap-2">
              <b
                className={cn(
                  'leading-tight font-semibold tabular-nums md:text-2xl',
                  i === 0 ? 'text-[2.5rem]' : 'text-xl',
                  urgente && 'text-[#ffb4ad]',
                )}
              >
                {valor.toLocaleString('es-PE')}
              </b>
              {nota && <span className="truncate text-xs text-[#c9d8f0]">{nota}</span>}
            </span>
            {i === 0 && soporte && soporte.abiertos > 0 && (
              <span className="mt-2.5 mb-1 flex h-2.5 gap-1 md:hidden" aria-hidden>
                {soporte.vencidos > 0 && (
                  <span
                    className="min-w-2 rounded-full bg-[#ffa199]"
                    style={{ width: `${(soporte.vencidos / soporte.abiertos) * 100}%` }}
                  />
                )}
                <span className="flex-1 rounded-full bg-[#8fd9b6]" />
              </span>
            )}
          </Link>
        </li>
      ))}
    </ul>
  )
}

function Tarjeta({
  titulo,
  extra,
  className,
  children,
}: {
  titulo: string
  extra?: ReactNode
  className?: string
  children: ReactNode
}) {
  return (
    <section className={cn('hoja min-w-0 overflow-hidden', className)}>
      <div className="flex min-h-12 flex-wrap items-center gap-2 border-b px-4 py-2">
        <h2 className="text-base font-semibold">{titulo}</h2>
        <span className="ml-auto">{extra}</span>
      </div>
      {children}
    </section>
  )
}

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
    ...(soporte ? [{ id: 'plazos', titulo: 'Tickets por plazo', ver: () => <Plazos /> }] : []),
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

function EnMarcha({ pestanas, className }: { pestanas: Pestana[]; className?: string }) {
  const [elegida, setElegida] = useState<string | null>(null)
  const actual = pestanas.find((p) => p.id === elegida) ?? pestanas[0]

  return (
    <section aria-label="En marcha" className={cn('hoja min-w-0 overflow-hidden', className)}>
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
function Pendientes({ tareas, className }: { tareas: Tarea[]; className?: string }) {
  return (
    <Tarjeta titulo="Pendientes" className={className}>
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
            </span>
            <span className="shrink-0 text-xs text-muted-foreground">{s.estadoEtiqueta}</span>
          </Link>
        </li>
      ))}
    </ul>
  )
}

function MisEquipos({ equipos, veFicha }: { equipos: MiEquipo[]; veFicha: boolean }) {
  const { abrir } = useVistaRapida()
  const [todos, setTodos] = useState(false)
  // Primero los que esperan la firma del acta
  const ordenados = [...equipos].sort((a, b) => Number(b.actaPendiente) - Number(a.actaPendiente))
  const visibles = todos ? ordenados : ordenados.slice(0, EQUIPOS_A_LA_VISTA)
  return (
    <>
      <ul className="divide-y px-4">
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
      {equipos.length > visibles.length && (
        <Button variant="link" size="sm" className="mx-1 mb-1" onClick={() => setTodos(true)}>
          Ver los {equipos.length}
        </Button>
      )}
    </>
  )
}

/** "82 %"; lo que no llega a 1 no se redondea a cero */
const porcentaje = (parte: number) => (parte < 0.01 ? '<1 %' : `${Math.round(parte * 100)} %`)

/** Los equipos por estado, cada uno con su barra; lleva a la lista ya filtrada */
function Inventario({
  estadisticas,
  enlaces,
}: {
  estadisticas: NonNullable<ResumenInicio['estadisticas']>
  enlaces: boolean
}) {
  const estados = estadisticas.estados.filter((e) => e.total > 0).sort((a, b) => b.total - a.total)
  const info = (estado: string) =>
    ESTADOS[estado as keyof typeof ESTADOS] ?? { nombre: estado, punto: 'bg-zinc-400' }
  return (
    <Tarjeta
      titulo="Equipos por estado"
      extra={
        <span className="text-sm text-muted-foreground tabular-nums">
          {estadisticas.total} en total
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
    </Tarjeta>
  )
}
