import { useState, type ReactNode } from 'react'
import { Link, useNavigate } from '@tanstack/react-router'
import { Check, Laptop, Plus, Smartphone } from 'lucide-react'
import { Button } from '@/components/ui/button'
import { Skeleton } from '@/components/ui/skeleton'
import { Anillo, FONDO, type Tramo } from '@/diseno/anillo'
import { ESTADOS } from '@/modulos/inventario/equipos/modelo'
import { MiFirmaDeCorreo } from '@/modulos/operaciones/firmas-correo/mi-firma'
import { NuevaSolicitud } from '@/modulos/soporte/solicitudes/nueva-solicitud'
import { NuevoTicket } from '@/modulos/soporte/tickets/nuevo-ticket'
import { ErrorApi } from '@/nucleo/api'
import { useTituloDePantalla } from '@/nucleo/camino'
import { fecha, fechaHora } from '@/nucleo/formato'
import { useSesion } from '@/nucleo/sesion'
import { cn } from '@/lib/utils'
import { LoQuePaso } from './lo-que-paso'
import { usePendientes } from './pendientes'
import {
  resumenDeTareas,
  saludo,
  type MiEquipo,
  type ResumenInicio,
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

const EQUIPOS_A_LA_VISTA = 4

/**
 * Inicio: el anillo del día (un tramo por cada cosa que toca hacer; se cierra al resolverla) con su lista al lado y lo
 * que pasó; debajo, el contexto de cada quien (la mesa de ayuda para TI, lo que espera su aprobación, lo que pidió, sus
 * equipos y, con el permiso global, el inventario).
 */
export function Inicio() {
  useTituloDePantalla('Inicio')
  const { usuario, puede } = useSesion()
  const navigate = useNavigate()
  const [nuevoTicket, setNuevoTicket] = useState(false)
  const [nuevaSolicitud, setNuevaSolicitud] = useState(false)
  const [horaDeEntrada] = useState(() => new Date().getHours())
  const { consulta, tareas, tramos, cerradas } = usePendientes()
  const [marcada, setMarcada] = useState<string | null>(null)
  const r = consulta.data
  // Para marcar vencidos: la hora en que llegaron los datos (se actualizan cada minuto)
  const ahora = consulta.dataUpdatedAt

  return (
    <div className="w-full max-w-[120rem]">
      {consulta.isError ? (
        <p className="mt-6 text-sm text-muted-foreground" role="alert">
          {ErrorApi.desde(consulta.error).message}
        </p>
      ) : !r ? (
        <div className="grid items-center gap-8 py-6 lg:grid-cols-[minmax(0,24rem)_minmax(0,1fr)] lg:gap-16">
          <Skeleton className="mx-auto aspect-square w-60 rounded-full lg:w-full" />
          <Skeleton className="h-80" />
        </div>
      ) : (
        <>
          <div className="grid items-center gap-6 py-2 lg:grid-cols-[minmax(0,24rem)_minmax(0,1fr)] lg:gap-14 lg:py-5 xl:grid-cols-[minmax(0,27rem)_minmax(0,1fr)] xl:gap-20">
            <AnilloDelDia
              tramos={tramos}
              faltan={tareas.length}
              marcada={marcada}
              alMarcar={setMarcada}
              alElegir={(clave) => {
                const t = tareas.find((tarea) => tarea.clave === clave)
                if (t) navigate({ to: t.destino.to, search: t.destino.search as never })
              }}
            />
            <div className="min-w-0">
              <header className="flex flex-wrap items-end gap-3">
                <div className="min-w-0 basis-full sm:flex-1 sm:basis-0">
                  <h1 className="font-heading text-3xl font-bold tracking-tight text-balance xl:text-[2.75rem] xl:leading-[1.1]">
                    {tareas.length === 0 && cerradas.length > 0
                      ? 'Cerraste el día'
                      : `${saludo(horaDeEntrada)}, ${usuario.nombre.split(' ')[0]}`}
                  </h1>
                  <p className="mt-1.5 text-base text-pretty text-muted-foreground">
                    {resumenDeTareas(tareas)}
                  </p>
                </div>
                {r.acciones.crearSolicitud && (
                  <Button variant="outline" onClick={() => setNuevaSolicitud(true)}>
                    <Plus aria-hidden />
                    Nueva solicitud
                  </Button>
                )}
                {r.acciones.crearTicket && (
                  <Button variant="outline" onClick={() => setNuevoTicket(true)}>
                    <Plus aria-hidden />
                    Nuevo ticket
                  </Button>
                )}
              </header>

              {tramos.length > 0 && (
                <ul aria-label="Por cerrar hoy" className="mt-5 divide-y border-y">
                  {tareas.map((t) => (
                    <li
                      key={t.clave}
                      onPointerEnter={() => setMarcada(t.clave)}
                      onPointerLeave={() => setMarcada(null)}
                      className={cn(
                        'flex min-h-15 items-center gap-3 transition-colors sm:gap-4',
                        marcada === t.clave && 'bg-card',
                      )}
                    >
                      <span
                        className={cn('my-2.5 w-2 self-stretch rounded-full', FONDO[t.tono])}
                        aria-hidden
                      />
                      <span className="min-w-8 font-heading text-2xl font-bold tabular-nums">
                        {t.cantidad}
                      </span>
                      <span className="min-w-0 flex-1 font-medium text-pretty">{t.titulo}</span>
                      <Button
                        asChild
                        variant={t.tono === 'normal' ? 'outline' : 'default'}
                        className="mr-1"
                      >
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
                  {cerradas.map(([clave, titulo]) => (
                    <li
                      key={clave}
                      className="flex min-h-12 items-center gap-3 text-muted-foreground sm:gap-4"
                    >
                      <span
                        className={cn('my-2.5 w-2 self-stretch rounded-full', FONDO.cerrado)}
                        aria-hidden
                      />
                      <Check className="min-w-8 size-5" aria-hidden />
                      <span className="min-w-0 flex-1">{titulo}</span>
                      <span className="mr-3 text-sm">Cerrado hoy</span>
                    </li>
                  ))}
                </ul>
              )}
              <LoQuePaso />
            </div>
          </div>

          <div className="mt-4 grid items-start gap-4 lg:grid-cols-[minmax(0,1.3fr)_minmax(0,1fr)]">
            <div className="flex flex-col gap-4">
              {r.soporte && <MesaDeAyuda soporte={r.soporte} ahora={ahora} />}
              {r.mios.porAprobar.length > 0 && (
                <Tarjeta titulo="Esperan tu aprobación">
                  <ul className="divide-y">
                    {r.mios.porAprobar.map((s) => (
                      <li key={s.id} className="flex items-center gap-3 py-2">
                        <span className="min-w-0 flex-1">
                          <span className="block truncate text-sm">{s.persona}</span>
                          <span className="block text-xs text-muted-foreground">
                            {s.codigo} · {s.estadoEtiqueta} · {fecha(s.creadaAt)}
                          </span>
                        </span>
                        <Button asChild variant="outline" size="sm">
                          <Link
                            to="/soporte/solicitudes"
                            search={{ vista: 'por_aprobar', s: s.id }}
                          >
                            Revisar
                          </Link>
                        </Button>
                      </li>
                    ))}
                  </ul>
                </Tarjeta>
              )}
              {!r.soporte && <LoQuePediste r={r} ahora={ahora} />}
            </div>
            <div className="flex flex-col gap-4">
              {r.misEquipos.length > 0 && (
                <MisEquipos
                  equipos={r.misEquipos}
                  veFicha={puede('inventario.equipos.ver-detalle')}
                />
              )}
              {r.soporte && <LoQuePediste r={r} ahora={ahora} />}
              <MiFirmaDeCorreo />
            </div>
          </div>

          {r.estadisticas && (
            <Inventario estadisticas={r.estadisticas} enlaces={puede('inventario.equipos.ver')} />
          )}
        </>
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
    </div>
  )
}

function AnilloDelDia({
  faltan,
  marcada,
  ...anillo
}: {
  tramos: Tramo[]
  faltan: number
  marcada: string | null
  alMarcar: (clave: string | null) => void
  alElegir: (clave: string) => void
}) {
  const completo = faltan === 0
  const lento = 'transition duration-700 motion-reduce:transition-none'
  return (
    <div className="relative mx-auto aspect-square w-[min(15rem,64vw)] lg:w-full">
      <Anillo
        {...anillo}
        activo={marcada}
        className={cn('size-full', lento, completo && 'pointer-events-none opacity-0 delay-500')}
      />
      <p
        aria-hidden={completo}
        className={cn(
          'pointer-events-none absolute inset-0 flex flex-col items-center justify-center',
          lento,
          completo && 'opacity-0',
        )}
      >
        <span className="font-heading text-6xl leading-none font-bold tracking-tighter tabular-nums lg:text-8xl">
          {faltan}
        </span>
        <span className="mt-1 text-sm text-muted-foreground lg:text-base">por cerrar hoy</span>
      </p>
      {/* El símbolo del logo: la parte izquierda de la misma imagen */}
      <span
        aria-hidden
        className={cn(
          'pointer-events-none absolute inset-0 m-auto aspect-[197/160] w-4/5 bg-[url(/images/marca/logo-horizontal.png)] bg-[length:332%_auto] bg-no-repeat',
          lento,
          completo ? 'delay-500' : 'scale-75 opacity-0',
        )}
      />
    </div>
  )
}

function Tarjeta({
  titulo,
  extra,
  children,
}: {
  titulo: string
  extra?: ReactNode
  children: ReactNode
}) {
  return (
    <section className="rounded-2xl bg-card p-5">
      <div className="mb-2 flex flex-wrap items-baseline gap-2">
        <h2 className="font-heading text-lg font-bold">{titulo}</h2>
        <span className="ml-auto">{extra}</span>
      </div>
      {children}
    </section>
  )
}

function MesaDeAyuda({
  soporte,
  ahora,
}: {
  soporte: NonNullable<ResumenInicio['soporte']>
  ahora: number
}) {
  return (
    <Tarjeta
      titulo="Mesa de ayuda"
      extra={
        <span className="flex gap-4 text-xs text-muted-foreground tabular-nums">
          <span>
            <b className="font-medium text-foreground">{soporte.abiertos}</b> abiertos
          </span>
          <span>
            <b className="font-medium text-foreground">{soporte.creadosHoy}</b> creados hoy
          </span>
          <span>
            <b className="font-medium text-foreground">{soporte.resueltosSemana}</b> resueltos en 7
            días
          </span>
        </span>
      }
    >
      <p className="mb-1 text-xs text-muted-foreground">
        Tus tickets, por el plazo que vence antes
      </p>
      {soporte.cola.length === 0 ? (
        <p className="py-2 text-sm text-muted-foreground">No tienes tickets asignados.</p>
      ) : (
        <ul className="divide-y">
          {soporte.cola.map((t) => (
            <FilaTicket key={t.id} t={t} ahora={ahora} search={{ vista: 'mios', t: t.id }} />
          ))}
        </ul>
      )}
    </Tarjeta>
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
        className="-mx-2 flex items-center gap-3 rounded-md px-2 py-2 hover:bg-muted/60"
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
  if (tickets.length === 0 && solicitudes.length === 0) return null
  return (
    <Tarjeta titulo="Lo que pediste">
      <ul className="divide-y">
        {tickets.map((t) => (
          <FilaTicket key={`t${t.id}`} t={t} ahora={ahora} search={{ t: t.id }} conPlazo={false} />
        ))}
        {solicitudes.map((s) => (
          <li key={`s${s.id}`}>
            <Link
              to="/soporte/solicitudes"
              search={{ vista: 'mias', s: s.id }}
              className="-mx-2 flex items-center gap-3 rounded-md px-2 py-2 hover:bg-muted/60"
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
    </Tarjeta>
  )
}

function MisEquipos({ equipos, veFicha }: { equipos: MiEquipo[]; veFicha: boolean }) {
  const [todos, setTodos] = useState(false)
  // Primero los que esperan la firma del acta
  const ordenados = [...equipos].sort((a, b) => Number(b.actaPendiente) - Number(a.actaPendiente))
  const visibles = todos ? ordenados : ordenados.slice(0, EQUIPOS_A_LA_VISTA)
  return (
    <Tarjeta titulo="Tus equipos">
      <ul className="divide-y">
        {visibles.map((e) => {
          const Icono = e.categoria === 'MOVIL' ? Smartphone : Laptop
          const contenido = (
            <>
              <Icono className="size-4 shrink-0 text-muted-foreground" aria-hidden />
              <span className="min-w-0 flex-1">
                <span className="block text-sm">{e.etiqueta}</span>
                <span className="block truncate text-xs text-muted-foreground">
                  {[e.tipo, [e.fabricante, e.modelo].filter(Boolean).join(' '), e.lineaNumero]
                    .filter(Boolean)
                    .join(' · ')}
                </span>
              </span>
              {e.actaPendiente && (
                <span className="shrink-0 rounded-full bg-amber-500/12 px-2 py-0.5 text-[11px] font-medium text-amber-800 dark:text-amber-300">
                  Acta por firmar
                </span>
              )}
            </>
          )
          const clase = '-mx-2 flex items-center gap-3 rounded-md px-2 py-2'
          return (
            <li key={e.asignacionId}>
              {e.actaPendiente && e.actaId ? (
                <Link
                  to="/inventario/actas"
                  search={{ a: e.actaId }}
                  className={cn(clase, 'hover:bg-muted/60')}
                >
                  {contenido}
                </Link>
              ) : veFicha ? (
                <Link
                  to="/inventario/equipos/$etiqueta"
                  params={{ etiqueta: e.etiqueta }}
                  className={cn(clase, 'hover:bg-muted/60')}
                >
                  {contenido}
                </Link>
              ) : (
                <div className={clase}>{contenido}</div>
              )}
            </li>
          )
        })}
      </ul>
      {equipos.length > visibles.length && (
        <Button variant="link" size="sm" className="h-auto p-0" onClick={() => setTodos(true)}>
          Ver los {equipos.length}
        </Button>
      )}
    </Tarjeta>
  )
}

/** Una sola barra con los equipos por estado; cada estado lleva a la lista ya filtrada */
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
    <section className="mt-4 rounded-2xl bg-card p-5">
      <div className="flex flex-wrap items-baseline gap-2">
        <h2 className="font-heading text-lg font-bold">Inventario</h2>
        <span className="ml-auto text-xs text-muted-foreground tabular-nums">
          <b className="font-medium text-foreground">{estadisticas.total}</b> equipos ·{' '}
          {estadisticas.activos} en uso o disponibles
        </span>
      </div>
      <div className="mt-3 flex h-2.5 gap-0.5" role="img" aria-label="Equipos por estado">
        {estados.map((e) => (
          <span
            key={e.estado}
            title={`${info(e.estado).nombre}: ${e.total}`}
            className={cn('min-w-1 rounded-sm', info(e.estado).punto)}
            style={{ flex: `${e.total} 0 0` }}
          />
        ))}
      </div>
      <ul className="mt-3 flex flex-wrap gap-x-5 gap-y-1">
        {estados.map((e) => {
          const texto = (
            <>
              <span className={cn('size-2 rounded-sm', info(e.estado).punto)} aria-hidden />
              {info(e.estado).nombre}
              <b className="font-medium text-foreground tabular-nums">{e.total}</b>
            </>
          )
          return (
            <li key={e.estado}>
              {enlaces ? (
                <Link
                  to="/inventario/equipos"
                  search={{ estado: e.estado }}
                  className="inline-flex items-center gap-1.5 text-xs text-muted-foreground hover:text-foreground hover:underline"
                >
                  {texto}
                </Link>
              ) : (
                <span className="inline-flex items-center gap-1.5 text-xs text-muted-foreground">
                  {texto}
                </span>
              )}
            </li>
          )
        })}
      </ul>
    </section>
  )
}
