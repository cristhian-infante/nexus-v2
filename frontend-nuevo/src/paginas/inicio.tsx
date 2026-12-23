import { useState, type ReactNode } from 'react'
import { Link, useNavigate } from '@tanstack/react-router'
import { CircleCheck, FileCheck2, Laptop, Plus, Smartphone } from 'lucide-react'
import { Button } from '@/components/ui/button'
import { Skeleton } from '@/components/ui/skeleton'
import { Todo } from '@/diseno/todo'
import { ESTADOS } from '@/modulos/inventario/equipos/modelo'
import { MiFirmaDeCorreo } from '@/modulos/operaciones/firmas-correo/mi-firma'
import { NuevaSolicitud } from '@/modulos/soporte/solicitudes/nueva-solicitud'
import { NuevoTicket } from '@/modulos/soporte/tickets/nuevo-ticket'
import { ErrorApi } from '@/nucleo/api'
import { useTituloDePantalla } from '@/nucleo/camino'
import { fecha, fechaHora } from '@/nucleo/formato'
import { useSesion } from '@/nucleo/sesion'
import { cn } from '@/lib/utils'
import { Plazos } from './plazos'
import { usePendientes } from './pendientes'
import {
  resumenDeTareas,
  saludo,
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

const TONO: Record<Tarea['tono'], string> = {
  urgente: 'bg-destructive',
  atencion: 'bg-chart-4',
  normal: 'bg-primary',
}

const EQUIPOS_A_LA_VISTA = 5

/**
 * Inicio: el saludo y el buscador sobre las ondas; debajo, en vidrio, lo que está en marcha (los plazos de la mesa de
 * ayuda para TI, sus tickets, lo que espera su aprobación, lo que pidió, sus equipos), lo que le toca hacer y, para
 * quien puede verlo, cómo van la mesa de ayuda y el inventario.
 */
export function Inicio() {
  useTituloDePantalla('Inicio')
  const { usuario, puede } = useSesion()
  const navigate = useNavigate()
  const [nuevoTicket, setNuevoTicket] = useState(false)
  const [nuevaSolicitud, setNuevaSolicitud] = useState(false)
  const [horaDeEntrada] = useState(() => new Date().getHours())
  const { consulta, tareas } = usePendientes()
  const r = consulta.data
  const acceso =
    'inline-flex h-10 items-center gap-2 rounded-xl border border-white/30 bg-white/17 px-3.5 text-sm font-medium backdrop-blur-md outline-none transition-colors hover:bg-white/30 focus-visible:ring-2 focus-visible:ring-white'

  return (
    <div className="mx-auto w-full max-w-[100rem]">
      <header className="relative z-20 grid items-end gap-x-12 gap-y-5 px-1 pt-5 pb-6 text-white md:pt-9 md:pb-8 lg:grid-cols-[minmax(0,1fr)_minmax(0,33rem)]">
        <div>
          <h1 className="text-4xl leading-[1.03] font-semibold tracking-[-0.04em] text-balance md:text-5xl xl:text-[3.4rem]">
            {saludo(horaDeEntrada)}, {usuario.nombre.split(' ')[0]}
          </h1>
          {r && (
            <p className="mt-3 text-base text-pretty text-[#e1ebff] md:text-lg">
              {resumenDeTareas(tareas)}
            </p>
          )}
        </div>
        <div>
          <Todo enLinea />
          {r && (r.acciones.crearTicket || r.acciones.crearSolicitud) && (
            <div className="mt-3 flex flex-wrap gap-2">
              {r.acciones.crearTicket && (
                <button type="button" className={acceso} onClick={() => setNuevoTicket(true)}>
                  <Plus className="size-4.5" aria-hidden />
                  Nuevo ticket
                </button>
              )}
              {r.acciones.crearSolicitud && (
                <button type="button" className={acceso} onClick={() => setNuevaSolicitud(true)}>
                  <FileCheck2 className="size-4.5" aria-hidden />
                  Nueva solicitud
                </button>
              )}
            </div>
          )}
        </div>
      </header>

      {consulta.isError ? (
        <Tarjeta titulo="No se pudo cargar tu inicio">
          <p className="text-sm text-muted-foreground" role="alert">
            {ErrorApi.desde(consulta.error).message}
          </p>
        </Tarjeta>
      ) : !r ? (
        <div className="grid gap-4 lg:grid-cols-12">
          <div className="vidrio h-96 rounded-3xl p-6 lg:col-span-8">
            <Skeleton className="h-full" />
          </div>
          <div className="vidrio h-96 rounded-3xl p-6 lg:col-span-4">
            <Skeleton className="h-full" />
          </div>
        </div>
      ) : (
        <div className="grid gap-4 lg:grid-cols-12">
          {/* Para marcar vencidos: la hora en que llegaron los datos (se actualizan cada minuto) */}
          <EnMarcha
            r={r}
            ahora={consulta.dataUpdatedAt}
            veFicha={puede('inventario.equipos.ver-detalle')}
          />
          <TeToca tareas={tareas} />
          {r.soporte && <MesaDeAyuda soporte={r.soporte} />}
          {r.estadisticas && (
            <Inventario estadisticas={r.estadisticas} enlaces={puede('inventario.equipos.ver')} />
          )}
          <div className="lg:col-span-6 empty:hidden">
            <MiFirmaDeCorreo />
          </div>
        </div>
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
    <section className={cn('vidrio rounded-3xl p-5 md:px-6', className)}>
      <div className="mb-3 flex flex-wrap items-baseline gap-2">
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

/** El panel grande, en pestañas: solo las que tienen algo para quien mira */
function EnMarcha({ r, ahora, veFicha }: { r: ResumenInicio; ahora: number; veFicha: boolean }) {
  const [elegida, setElegida] = useState<string | null>(null)
  const { soporte, mios, misEquipos } = r
  const pedidos = mios.tickets.length + mios.solicitudes.length
  const pestanas: Pestana[] = [
    ...(soporte ? [{ id: 'plazos', titulo: 'Plazos', ver: () => <Plazos /> }] : []),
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
    ...(misEquipos.length
      ? [
          {
            id: 'equipos',
            titulo: 'Tus equipos',
            cuenta: misEquipos.length,
            ver: () => <MisEquipos equipos={misEquipos} veFicha={veFicha} />,
          },
        ]
      : []),
  ]
  const actual = pestanas.find((p) => p.id === elegida) ?? pestanas[0]

  return (
    <section
      aria-label="En marcha"
      className="vidrio min-w-0 overflow-hidden rounded-3xl lg:col-span-8"
    >
      {actual ? (
        <>
          <div
            role="tablist"
            aria-label="En marcha"
            className="flex gap-6 overflow-x-auto border-b px-5 [scrollbar-width:none] md:px-6"
          >
            {pestanas.map((p) => (
              <button
                key={p.id}
                type="button"
                role="tab"
                aria-selected={p === actual}
                onClick={() => setElegida(p.id)}
                className="-mb-px border-b-[3px] border-transparent pt-4.5 pb-3.5 font-medium whitespace-nowrap text-muted-foreground outline-none hover:text-foreground focus-visible:text-primary aria-selected:border-primary aria-selected:text-foreground"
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
          <div role="tabpanel" aria-label={actual.titulo} className="min-h-72 px-5 py-2 md:px-6">
            {actual.ver()}
          </div>
        </>
      ) : (
        <p className="px-6 py-16 text-center text-muted-foreground">
          Aquí verás tus pedidos y los equipos que tengas a tu cargo.
        </p>
      )}
    </section>
  )
}

/** Lo que espera algo de la persona: cada fila lleva a su lista ya filtrada */
function TeToca({ tareas }: { tareas: Tarea[] }) {
  return (
    <Tarjeta titulo="Te toca" className="lg:col-span-4">
      {tareas.length === 0 ? (
        <div className="grid justify-items-center gap-2 py-12 text-center">
          <CircleCheck className="size-10 text-chart-3" strokeWidth={1.5} aria-hidden />
          <p className="font-medium">Todo al día</p>
          <p className="text-sm text-muted-foreground">Lo nuevo aparecerá aquí.</p>
        </div>
      ) : (
        <ul className="divide-y">
          {tareas.map((t) => (
            <li key={t.clave} className="flex min-h-14 items-center gap-3">
              <span className={cn('size-2.5 shrink-0 rounded-full', TONO[t.tono])} aria-hidden />
              <span className="min-w-0 flex-1 text-sm leading-snug text-pretty">
                {t.titulo} <b className="ml-1 font-semibold tabular-nums">{t.cantidad}</b>
              </span>
              <Button asChild variant={t.tono === 'urgente' ? 'default' : 'outline'} size="sm">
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
      )}
    </Tarjeta>
  )
}

function MesaDeAyuda({ soporte }: { soporte: NonNullable<ResumenInicio['soporte']> }) {
  const cifras = [
    { valor: soporte.abiertos, titulo: 'Abiertos', vista: 'activos' },
    { valor: soporte.creadosHoy, titulo: 'Creados hoy', vista: 'activos' },
    { valor: soporte.resueltosSemana, titulo: 'Resueltos en 7 días', vista: 'cerrados' },
  ]
  return (
    <Tarjeta titulo="Mesa de ayuda" className="lg:col-span-6">
      <ul className="grid grid-cols-3 divide-x">
        {cifras.map((c) => (
          <li key={c.titulo} className="px-4 first:pl-0 last:pr-0">
            <Link
              to="/soporte/tickets"
              search={{ vista: c.vista } as never}
              className="block rounded-lg outline-none hover:text-primary focus-visible:ring-2 focus-visible:ring-ring"
            >
              <span className="block text-4xl font-semibold tracking-tight tabular-nums md:text-5xl">
                {c.valor}
              </span>
              <span className="mt-1.5 block text-sm text-muted-foreground">{c.titulo}</span>
            </Link>
          </li>
        ))}
      </ul>
    </Tarjeta>
  )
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
        className="-mx-2 flex items-center gap-3 rounded-md px-2 py-2.5 hover:bg-primary/7"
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
            className="-mx-2 flex items-center gap-3 rounded-md px-2 py-2.5 hover:bg-primary/7"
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
  const [todos, setTodos] = useState(false)
  // Primero los que esperan la firma del acta
  const ordenados = [...equipos].sort((a, b) => Number(b.actaPendiente) - Number(a.actaPendiente))
  const visibles = todos ? ordenados : ordenados.slice(0, EQUIPOS_A_LA_VISTA)
  return (
    <>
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
          const clase = '-mx-2 flex items-center gap-3 rounded-md px-2 py-2.5'
          return (
            <li key={e.asignacionId}>
              {e.actaPendiente && e.actaId ? (
                <Link
                  to="/inventario/actas"
                  search={{ a: e.actaId }}
                  className={cn(clase, 'hover:bg-primary/7')}
                >
                  {contenido}
                </Link>
              ) : veFicha ? (
                <Link
                  to="/inventario/equipos/$etiqueta"
                  params={{ etiqueta: e.etiqueta }}
                  className={cn(clase, 'hover:bg-primary/7')}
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
    </>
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
    <Tarjeta
      titulo="Equipos por estado"
      className="lg:col-span-6"
      extra={
        <span className="text-sm text-muted-foreground tabular-nums">
          {estadisticas.total} en total
        </span>
      }
    >
      <div className="mt-1 flex h-3 gap-0.5" role="img" aria-label="Equipos por estado">
        {estados.map((e) => (
          <span
            key={e.estado}
            title={`${info(e.estado).nombre}: ${e.total}`}
            className={cn('min-w-1 rounded-sm', info(e.estado).punto)}
            style={{ flex: `${e.total} 0 0` }}
          />
        ))}
      </div>
      <ul className="mt-3 grid gap-x-8 sm:grid-cols-2">
        {estados.map((e) => {
          const texto = (
            <>
              <span className={cn('size-2.5 rounded-sm', info(e.estado).punto)} aria-hidden />
              {info(e.estado).nombre}
              <b className="ml-auto font-semibold text-foreground tabular-nums">{e.total}</b>
            </>
          )
          return (
            <li key={e.estado}>
              {enlaces ? (
                <Link
                  to="/inventario/equipos"
                  search={{ estado: e.estado }}
                  className="flex min-h-9 items-center gap-2 text-sm hover:text-primary"
                >
                  {texto}
                </Link>
              ) : (
                <span className="flex min-h-9 items-center gap-2 text-sm">{texto}</span>
              )}
            </li>
          )
        })}
      </ul>
    </Tarjeta>
  )
}
