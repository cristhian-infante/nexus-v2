import { useEffect, useRef, useState } from 'react'
import { keepPreviousData, useQuery } from '@tanstack/react-query'
import { getRouteApi } from '@tanstack/react-router'
import { toast } from 'sonner'
import {
  AlarmClock,
  Archive,
  ChevronLeft,
  ChevronRight,
  CircleCheck,
  Inbox,
  List,
  MessageCircle,
  Headset,
  Plus,
  PauseCircle,
  SearchX,
  Ticket,
  TriangleAlert,
  UserRound,
  type LucideIcon,
} from 'lucide-react'
import { SinNadaAun } from '@/compartido/sin-nada-aun'
import { BotonDeFiltros, FiltrosPuestos } from '@/compartido/filtros-movil'
import { Encabezado } from '@/diseno/encabezado'
import { Button } from '@/components/ui/button'
import { Sheet, SheetContent, SheetDescription, SheetTitle } from '@/components/ui/sheet'
import { Skeleton } from '@/components/ui/skeleton'
import { Atajo, Buscador } from '@/compartido/bandeja'
import { hace, usePantallaAncha } from '@/compartido/pantalla'
import { FiltroMultiple } from '@/compartido/filtro-multiple'
import { api, ErrorApi } from '@/nucleo/api'
import { useTituloDePantalla } from '@/nucleo/camino'
import { useSesion } from '@/nucleo/sesion'
import { cn } from '@/lib/utils'
import { BarraDeLote } from './acciones-en-lote'
import { NuevoTicket } from './nuevo-ticket'
import { DetalleDeTicket, EVENTO_ASIGNAR, EVENTO_RESPONDER } from './detalle-ticket'
import {
  API_TICKETS,
  GRUPOS_URGENCIA,
  PRIORIDADES,
  VISTAS,
  grupoDeUrgencia,
  parametrosBandeja,
  plazoDelTicket,
  plazoUsado,
  type Bandeja,
  type BusquedaTickets,
  type GrupoUrgencia,
  type ResumenTicket,
  type VistaBandeja,
} from './modelo'
import { Avatar, EstadoDeTicket, IconoCategoria, Plazo } from './piezas'

const ruta = getRouteApi('/con-sesion/soporte/tickets')

const ICONO_VISTA: Record<VistaBandeja, LucideIcon> = {
  mios: UserRound,
  esperando: PauseCircle,
  confirmar: CircleCheck,
  sin_asignar: Inbox,
  vencidos: AlarmClock,
  activos: List,
  cerrados: Archive,
}

const ICONO_GRUPO: Record<GrupoUrgencia, { icono: LucideIcon; tono: string }> = {
  vencidos: { icono: TriangleAlert, tono: 'text-red-700 dark:text-red-400' },
  por_vencer: { icono: AlarmClock, tono: 'text-amber-800 dark:text-amber-300' },
  a_tiempo: { icono: Ticket, tono: 'text-muted-foreground' },
  sin_plazo: { icono: Ticket, tono: 'text-muted-foreground' },
  en_pausa: { icono: PauseCircle, tono: 'text-muted-foreground' },
  por_confirmar: { icono: CircleCheck, tono: 'text-emerald-700 dark:text-emerald-400' },
  cerrados: { icono: Archive, tono: 'text-muted-foreground' },
}

/** Opciones de los filtros: categorías y sedes (las mismas del formulario de nuevo ticket) */
interface OpcionesFormulario {
  categorias: { id: number; nombre: string; grupo: string; icono: string | null }[]
  sedes: { id: number; nombre: string }[]
}

const elegidos = (valor: string | undefined) => (valor ? valor.split(',').filter(Boolean) : [])
const unir = (valores: string[]) => (valores.length ? valores.join(',') : undefined)

/**
 * Bandeja de tickets: las vistas de trabajo a la izquierda, la lista ordenada por urgencia al centro y el ticket
 * abierto a la derecha (en pantallas angostas, en un panel). Se actualiza sola y avisa lo nuevo.
 */
export function BandejaTickets() {
  useTituloDePantalla('Tickets')
  const busqueda = ruta.useSearch() as BusquedaTickets
  const navigate = ruta.useNavigate()
  const ancha = usePantallaAncha()
  const buscador = useRef<HTMLInputElement>(null)
  const [ahora, setAhora] = useState(() => Date.now())
  /** Al limpiar, el buscador vuelve a empezar vacío */
  const [limpiezas, setLimpiezas] = useState(0)

  // TI es quien ve todos los tickets (la misma regla de la API); el resto ve los suyos
  const { puede } = useSesion()
  const esTi = puede('soporte.tickets.ver-todos')
  /** Marcar varios para asignarlos o cambiarles la prioridad: solo quien reparte */
  const puedeEnLote = puede('soporte.tickets.repartir')
  const puedeCrear = puede('soporte.tickets.crear')
  const [creando, setCreando] = useState(false)
  const [marcados, setMarcados] = useState<ReadonlySet<number>>(() => new Set())
  const parametros = parametrosBandeja(busqueda, esTi)
  const bandeja = useQuery({
    queryKey: ['tickets', 'bandeja', parametros],
    queryFn: () => api.get<Bandeja>(API_TICKETS, parametros),
    placeholderData: keepPreviousData,
    refetchInterval: 60_000,
  })
  const opciones = useQuery({
    queryKey: ['tickets', 'opciones'],
    queryFn: () => api.get<OpcionesFormulario>(`${API_TICKETS}/formulario`).catch(() => null),
    staleTime: 10 * 60_000,
  })
  const b = bandeja.data
  const filas = b?.tickets.datos ?? []
  // Solo cuentan los marcados que siguen en la lista (al cambiar de vista o filtro, se olvidan solos)
  const enLote = filas.filter((t) => marcados.has(t.id))
  const marcar = (id: number) =>
    setMarcados((previo) => {
      const nuevo = new Set(previo)
      if (nuevo.has(id)) nuevo.delete(id)
      else nuevo.add(id)
      return nuevo
    })

  useEffect(() => {
    const reloj = window.setInterval(() => setAhora(Date.now()), 15_000)
    return () => window.clearInterval(reloj)
  }, [])

  const cambiar = (cambios: Partial<BusquedaTickets>, reemplazar = false) =>
    navigate({
      search: (previo) => ({ ...previo, pagina: undefined, ...cambios }),
      replace: reemplazar,
    })
  const abrir = (id: number | undefined) =>
    navigate({ search: (previo) => ({ ...previo, t: id }), replace: true, resetScroll: false })

  // Lo nuevo que llega mientras se mira la bandeja (TI): se avisa, con un atajo para abrirlo
  const vistos = useRef<Set<number> | null>(null)
  useEffect(() => {
    if (!b) return
    const anteriores = vistos.current
    vistos.current = new Set([...(anteriores ?? []), ...b.tickets.datos.map((t) => t.id)])
    if (!anteriores || !b.esTi) return
    for (const t of b.tickets.datos) {
      if (!anteriores.has(t.id) && Date.now() - new Date(t.creadoEn).getTime() < 15 * 60_000) {
        toast(`Nuevo ticket ${t.codigo}`, {
          description: `${t.titulo} · ${t.creador ?? ''}`,
          action: { label: 'Ver', onClick: () => abrir(t.id) },
        })
      }
    }
  }, [b]) // eslint-disable-line react-hooks/exhaustive-deps

  // Atajos: J/K moverse, / buscar, A asignar, R responder (no mientras se escribe)
  useEffect(() => {
    const alPulsar = (e: KeyboardEvent) => {
      const destino = e.target as HTMLElement
      if (
        e.ctrlKey ||
        e.metaKey ||
        e.altKey ||
        destino.closest('input, textarea, select, [contenteditable], [role="dialog"]')
      ) {
        return
      }
      const tecla = e.key.toLowerCase()
      if (tecla === 'c' && puedeCrear) {
        e.preventDefault()
        setCreando(true)
      } else if (tecla === '/') {
        e.preventDefault()
        buscador.current?.focus()
      } else if ((tecla === 'j' || tecla === 'k') && filas.length) {
        e.preventDefault()
        const actual = filas.findIndex((t) => t.id === busqueda.t)
        const siguiente =
          actual < 0
            ? 0
            : Math.min(filas.length - 1, Math.max(0, actual + (tecla === 'j' ? 1 : -1)))
        abrir(filas[siguiente].id)
        document
          .getElementById(`ticket-${filas[siguiente].id}`)
          ?.scrollIntoView({ block: 'nearest' })
      } else if (tecla === 'x' && busqueda.t && puedeEnLote) {
        e.preventDefault()
        marcar(busqueda.t)
      } else if (tecla === 'a' && busqueda.t) {
        e.preventDefault()
        window.dispatchEvent(new Event(EVENTO_ASIGNAR))
      } else if (tecla === 'r' && busqueda.t) {
        e.preventDefault()
        window.dispatchEvent(new Event(EVENTO_RESPONDER))
      }
    }
    window.addEventListener('keydown', alPulsar)
    return () => window.removeEventListener('keydown', alPulsar)
  }) // se vuelve a enganchar en cada render: siempre ve la lista y el ticket actuales

  const vista = busqueda.vista ?? 'mios'
  const titulo = !esTi ? 'Mis tickets' : VISTAS.find((v) => v.id === vista)!.titulo
  const hayFiltros = !!(
    busqueda.q ||
    busqueda.prioridad ||
    busqueda.grupo ||
    busqueda.categoria ||
    busqueda.responsable ||
    busqueda.sede
  )
  const categorias = (opciones.data?.categorias ?? []).filter(
    (c) => !busqueda.grupo || elegidos(busqueda.grupo).includes(c.grupo),
  )

  const deCatalogo = (lista: { id: number; nombre: string }[] | undefined) =>
    (lista ?? []).map((x) => ({ valor: String(x.id), etiqueta: x.nombre }))
  const grupos = [
    {
      clave: 'prioridad',
      titulo: 'Prioridad',
      opciones: PRIORIDADES.map((x) => ({ valor: x.valor, etiqueta: x.titulo })),
      elegidos: elegidos(busqueda.prioridad),
    },
    {
      clave: 'grupo',
      titulo: 'Tipo',
      opciones: [
        { valor: 'soporte', etiqueta: 'Soporte técnico' },
        { valor: 'apps', etiqueta: 'SIGA y aplicaciones' },
      ],
      elegidos: elegidos(busqueda.grupo),
    },
    {
      clave: 'categoria',
      titulo: 'Categoría',
      opciones: deCatalogo(categorias),
      elegidos: elegidos(busqueda.categoria).slice(0, 1),
    },
    {
      clave: 'responsable',
      titulo: 'Responsable',
      opciones: (b?.tecnicos ?? []).map((t) => ({ valor: String(t.id), etiqueta: t.name })),
      elegidos: elegidos(busqueda.responsable),
    },
    {
      clave: 'sede',
      titulo: 'Sede',
      opciones: deCatalogo(opciones.data?.sedes),
      elegidos: elegidos(busqueda.sede),
    },
  ].filter((g) => g.opciones.length > 0)
  // La categoría admite una sola: la última elegida
  const alFiltrar = (clave: string, v: string[]) =>
    void cambiar({ [clave]: clave === 'categoria' ? v.at(-1) : unir(v) })
  const limpiar = () => {
    setLimpiezas((n) => n + 1)
    void navigate({ search: { vista: busqueda.vista, t: busqueda.t }, replace: true })
  }

  // Aún no pidió ayuda nunca: la invitación, sin buscador ni panel vacíos
  const sinNada = !esTi && b?.tickets.total === 0 && !hayFiltros && !busqueda.t

  return (
    <div
      className={cn(
        'grid gap-3 lg:h-[calc(100dvh-var(--alto-armazon))]',
        esTi
          ? 'lg:grid-cols-[13rem_minmax(0,1fr)_minmax(22rem,26rem)]'
          : !sinNada && 'lg:grid-cols-[minmax(0,1fr)_minmax(22rem,28rem)]',
      )}
    >
      <Encabezado
        titulo={esTi ? 'Tickets' : titulo}
        detalle={b && !sinNada && b.tickets.total.toLocaleString('es-PE')}
      >
        {puedeCrear && !sinNada && (
          <Button size="sm" className="h-8" onClick={() => setCreando(true)}>
            <Plus aria-hidden />
            Nuevo ticket
            <kbd className="ml-1 hidden rounded border border-current/30 px-1 font-mono text-[10px] opacity-70 sm:inline">
              C
            </kbd>
          </Button>
        )}
      </Encabezado>
      {esTi && b && (
        <Vistas
          bandeja={b}
          vista={vista}
          alElegir={(v) => cambiar({ vista: v === 'mios' ? undefined : v, t: undefined })}
          alFiltrarResponsable={(id) =>
            cambiar({ vista: 'activos', responsable: String(id), t: undefined })
          }
        />
      )}

      <section
        aria-label="Lista de tickets"
        className="flex min-h-0 flex-col overflow-hidden rounded-xl border bg-card"
      >
        {!sinNada && (
          <div className="flex flex-col gap-2 border-b p-3">
            <div className="flex flex-wrap items-center gap-2">
              <Buscador
                key={limpiezas}
                etiqueta="Buscar tickets"
                ejemplo="Buscar o ir a TIC-0012"
                ref={buscador}
                valor={busqueda.q ?? ''}
                alCambiar={(q) => cambiar({ q: q || undefined }, true)}
                className="min-w-0 max-md:flex-1"
              />
              {esTi && (
                <BotonDeFiltros
                  grupos={grupos}
                  alCambiar={alFiltrar}
                  alLimpiar={limpiar}
                  resultados={{ total: b?.tickets.total, uno: 'ticket', varios: 'tickets' }}
                />
              )}
            </div>
            {esTi && !ancha && (
              <nav
                aria-label="Vistas"
                className="-mx-1 flex gap-1 overflow-x-auto px-1 [scrollbar-width:none]"
              >
                {VISTAS.map((v) => {
                  const cuenta = b && cuentasDe(b)[v.id]
                  return (
                    <button
                      key={v.id}
                      type="button"
                      aria-current={vista === v.id ? 'page' : undefined}
                      onClick={() =>
                        cambiar({ vista: v.id === 'mios' ? undefined : v.id, t: undefined })
                      }
                      className={cn(
                        'inline-flex shrink-0 items-center gap-1.5 rounded-md px-3 py-1 text-sm transition-colors',
                        vista === v.id
                          ? 'bg-accent font-medium text-accent-foreground'
                          : 'text-muted-foreground',
                      )}
                    >
                      {v.titulo}
                      {!!cuenta && (
                        <span className="text-xs tabular-nums opacity-80">{cuenta}</span>
                      )}
                    </button>
                  )
                })}
              </nav>
            )}
            {enLote.length > 0 && b ? (
              <BarraDeLote
                elegidos={enLote}
                tecnicos={b.tecnicos}
                todosMarcados={enLote.length === filas.length}
                alMarcarTodos={(todos) =>
                  setMarcados(todos ? new Set(filas.map((t) => t.id)) : new Set())
                }
                alTerminar={(hechos) =>
                  setMarcados((previo) => new Set([...previo].filter((id) => !hechos.includes(id))))
                }
              />
            ) : esTi ? (
              <>
                <FiltrosPuestos grupos={grupos} alCambiar={alFiltrar} />
                <div className="hidden flex-wrap items-center gap-1.5 md:flex">
                  {grupos.map((g) => (
                    <FiltroMultiple
                      key={g.clave}
                      titulo={g.titulo}
                      opciones={g.opciones}
                      elegidos={g.elegidos}
                      alCambiar={(v) => alFiltrar(g.clave, v)}
                    />
                  ))}
                  {hayFiltros && (
                    <Button variant="ghost" size="sm" className="h-8" onClick={limpiar}>
                      Limpiar
                    </Button>
                  )}
                </div>
              </>
            ) : null}
          </div>
        )}

        <div className="min-h-0 flex-1 overflow-y-auto">
          {bandeja.isError ? (
            <p className="p-6 text-sm text-muted-foreground" role="alert">
              {ErrorApi.desde(bandeja.error).message}
            </p>
          ) : !b ? (
            <div className="flex flex-col gap-1 p-3">
              {Array.from({ length: 8 }, (_, i) => (
                <Skeleton key={i} className="h-12 w-full" />
              ))}
            </div>
          ) : sinNada ? (
            <SinNadaAun
              icono={Headset}
              titulo="Aún no tienes tickets"
              texto="Si algo de tu equipo o de un sistema no funciona, cuéntanoslo. Aquí verás en qué va cada pedido."
            >
              {puedeCrear && (
                <Button onClick={() => setCreando(true)}>
                  <Plus aria-hidden />
                  Nuevo ticket
                </Button>
              )}
            </SinNadaAun>
          ) : filas.length === 0 ? (
            <Vacio hayFiltros={hayFiltros} esTi={esTi} />
          ) : (
            <Lista
              filas={filas}
              esTi={esTi}
              abierto={busqueda.t}
              atenuada={bandeja.isPlaceholderData}
              alAbrir={abrir}
              marcados={puedeEnLote ? marcados : undefined}
              alMarcar={marcar}
            />
          )}
        </div>

        <footer className="flex flex-wrap items-center gap-x-4 gap-y-1 border-t px-3 py-2 text-xs text-muted-foreground">
          <span className="inline-flex items-center gap-1.5">
            <span
              className={cn(
                'size-1.5 rounded-full',
                bandeja.isError ? 'bg-red-500' : 'bg-emerald-500',
              )}
              aria-hidden
            />
            {bandeja.isFetching
              ? 'Actualizando…'
              : bandeja.dataUpdatedAt
                ? `En vivo · actualizado ${hace(bandeja.dataUpdatedAt, ahora)}`
                : ''}
          </span>
          {esTi && (
            <span className="hidden gap-3 xl:inline-flex">
              <Atajo teclas={['J', 'K']} texto="moverse" />
              {puedeEnLote && <Atajo teclas={['X']} texto="marcar" />}
              <Atajo teclas={['A']} texto="asignar" />
              <Atajo teclas={['R']} texto="responder" />
              <Atajo teclas={['/']} texto="buscar" />
              {puedeCrear && <Atajo teclas={['C']} texto="nuevo" />}
            </span>
          )}
          <span className="flex-1" />
          {b && b.tickets.ultimaPagina > 1 && (
            <span className="inline-flex items-center gap-1">
              <span className="tabular-nums">
                Página {b.tickets.pagina} de {b.tickets.ultimaPagina}
              </span>
              <Button
                variant="ghost"
                size="icon"
                className="size-7"
                aria-label="Página anterior"
                disabled={b.tickets.pagina <= 1}
                onClick={() =>
                  navigate({
                    search: (p) => ({
                      ...p,
                      pagina: b.tickets.pagina - 1 > 1 ? b.tickets.pagina - 1 : undefined,
                    }),
                  })
                }
              >
                <ChevronLeft aria-hidden />
              </Button>
              <Button
                variant="ghost"
                size="icon"
                className="size-7"
                aria-label="Página siguiente"
                disabled={b.tickets.pagina >= b.tickets.ultimaPagina}
                onClick={() =>
                  navigate({ search: (p) => ({ ...p, pagina: b.tickets.pagina + 1 }) })
                }
              >
                <ChevronRight aria-hidden />
              </Button>
            </span>
          )}
        </footer>
      </section>

      {sinNada ? null : ancha ? (
        <aside
          aria-label="Ticket abierto"
          className="flex min-h-0 flex-col overflow-hidden rounded-xl border bg-card"
        >
          {busqueda.t ? (
            <DetalleDeTicket key={busqueda.t} id={busqueda.t} carga={b?.tecnicos} />
          ) : (
            <div className="grid flex-1 place-items-center p-6 text-center">
              <div className="flex flex-col items-center gap-2">
                <span className="grid size-10 place-items-center rounded-full bg-muted text-muted-foreground">
                  <MessageCircle className="size-5" aria-hidden />
                </span>
                <p className="text-sm font-medium">Elige un ticket</p>
                <p className="max-w-56 text-xs text-pretty text-muted-foreground">
                  Se abre aquí, al lado de la lista.
                  {esTi ? ' Con J y K pasas al siguiente o al anterior.' : ''}
                </p>
              </div>
            </div>
          )}
        </aside>
      ) : (
        <Sheet open={!!busqueda.t} onOpenChange={(abierto) => !abierto && abrir(undefined)}>
          <SheetContent side="bottom" className="h-[88dvh] gap-0 rounded-t-2xl p-0">
            <SheetTitle className="sr-only">Ticket</SheetTitle>
            <SheetDescription className="sr-only">El ticket y su conversación.</SheetDescription>
            {busqueda.t && (
              <DetalleDeTicket key={busqueda.t} id={busqueda.t} carga={b?.tecnicos} conCierre />
            )}
          </SheetContent>
        </Sheet>
      )}
      <NuevoTicket
        abierto={creando || (puedeCrear && !!busqueda.nuevo)}
        alCerrar={() => {
          setCreando(false)
          if (busqueda.nuevo) {
            void navigate({ search: (p) => ({ ...p, nuevo: undefined }), replace: true })
          }
        }}
        alVer={abrir}
      />
    </div>
  )
}

const cuentasDe = ({ resumen: r }: Bandeja): Partial<Record<VistaBandeja, number | null>> => ({
  mios: r.asignados,
  sin_asignar: r.sinAsignar,
  vencidos: r.vencidos,
  activos: r.activos,
})

/** Las vistas de trabajo, la carga del equipo y cómo va el día */
function Vistas({
  bandeja: b,
  vista,
  alElegir,
  alFiltrarResponsable,
}: {
  bandeja: Bandeja
  vista: VistaBandeja
  alElegir: (vista: VistaBandeja) => void
  alFiltrarResponsable: (id: number) => void
}) {
  const r = b.resumen
  const cuenta = cuentasDe(b)
  const maximo = Math.max(1, ...b.tecnicos.map((t) => t.activos))
  const aTiempo =
    r.resueltosHoy && r.resueltosHoyATiempo !== null
      ? Math.round((r.resueltosHoyATiempo / r.resueltosHoy) * 100)
      : null

  return (
    <nav
      aria-label="Vistas"
      className="flex min-h-0 flex-col gap-0.5 overflow-y-auto rounded-xl border bg-card p-2 max-lg:hidden"
    >
      {(['mio', 'ti'] as const).map((grupo) => (
        <div key={grupo} className="flex flex-col gap-0.5">
          <p className="px-2 pt-2 pb-1 text-[11px] font-medium text-muted-foreground">
            {grupo === 'mio' ? 'Mi trabajo' : 'Equipo de TI'}
          </p>
          {VISTAS.filter((v) => v.grupo === grupo).map((v) => {
            const Icono = ICONO_VISTA[v.id]
            const n = cuenta[v.id]
            return (
              <button
                key={v.id}
                type="button"
                aria-current={vista === v.id ? 'page' : undefined}
                onClick={() => alElegir(v.id)}
                className={cn(
                  'flex items-center gap-2 rounded-md px-2 py-1.5 text-left text-sm transition-colors',
                  vista === v.id
                    ? 'bg-accent font-medium text-accent-foreground'
                    : 'text-muted-foreground hover:bg-muted hover:text-foreground',
                )}
              >
                <Icono className="size-4 shrink-0" aria-hidden />
                <span className="flex-1 truncate">{v.titulo}</span>
                {!!n && (
                  <span
                    className={cn(
                      'text-xs tabular-nums',
                      v.id === 'vencidos' &&
                        'rounded-full bg-red-500/10 px-1.5 font-medium text-red-700 dark:text-red-400',
                    )}
                  >
                    {n}
                  </span>
                )}
              </button>
            )
          })}
        </div>
      ))}

      {b.tecnicos.length > 0 && (
        <div className="mt-2 flex flex-col gap-1">
          <p className="px-2 pt-2 pb-1 text-[11px] font-medium text-muted-foreground">
            Carga del equipo
          </p>
          {b.tecnicos.map((t) => (
            <button
              key={t.id}
              type="button"
              title={`Ver los tickets activos de ${t.name}`}
              onClick={() => alFiltrarResponsable(t.id)}
              className="flex items-center gap-2 rounded-md px-2 py-1 hover:bg-muted"
            >
              <Avatar nombre={t.name} id={t.id} className="size-5 text-[9px]" />
              <span className="sr-only">{t.name}</span>
              <span className="h-1.5 flex-1 overflow-hidden rounded-full bg-muted" aria-hidden>
                <span
                  className="block h-full rounded-full bg-primary/70"
                  style={{ width: `${(t.activos / maximo) * 100}%` }}
                />
              </span>
              <span className="w-5 text-right text-xs text-muted-foreground tabular-nums">
                {t.activos}
              </span>
            </button>
          ))}
        </div>
      )}

      {r.resueltosHoy !== null && (
        <div className="mt-auto rounded-lg bg-muted/60 p-2.5 text-sm">
          <p className="text-xs text-muted-foreground">Hoy</p>
          <p className="mt-1 flex justify-between">
            <span>Resueltos</span>
            <span className="font-medium tabular-nums">{r.resueltosHoy}</span>
          </p>
          {aTiempo !== null && (
            <p className="flex justify-between">
              <span>A tiempo</span>
              <span
                className={cn(
                  'font-medium tabular-nums',
                  aTiempo >= 90
                    ? 'text-emerald-700 dark:text-emerald-400'
                    : 'text-amber-800 dark:text-amber-300',
                )}
              >
                {aTiempo}%
              </span>
            </p>
          )}
        </div>
      )}
    </nav>
  )
}

/** La lista, agrupada por urgencia (la API ya la ordena así) */
function Lista({
  filas,
  esTi,
  abierto,
  atenuada,
  alAbrir,
  marcados,
  alMarcar,
}: {
  filas: ResumenTicket[]
  esTi: boolean
  abierto: number | undefined
  atenuada: boolean
  alAbrir: (id: number) => void
  /** Sin esto no se pueden marcar (solo quien reparte) */
  marcados?: ReadonlySet<number>
  alMarcar: (id: number) => void
}) {
  const grupos: { grupo: GrupoUrgencia; filas: ResumenTicket[] }[] = []
  for (const t of filas) {
    const grupo = grupoDeUrgencia(t)
    const ultimo = grupos.at(-1)
    if (ultimo?.grupo === grupo) ultimo.filas.push(t)
    else grupos.push({ grupo, filas: [t] })
  }

  return (
    <div
      className={cn(
        '@container transition-opacity',
        atenuada && 'opacity-60',
        // En móvil la barra de los marcados flota abajo: que no tape la última fila
        !!marcados?.size && 'max-lg:pb-16',
      )}
    >
      {grupos.map((g, i) => {
        const { icono: Icono, tono } = ICONO_GRUPO[g.grupo]
        return (
          <section key={`${g.grupo}-${i}`} aria-label={GRUPOS_URGENCIA[g.grupo]}>
            {/* Quien solo reporta ve sus tickets sin agruparlos por plazo */}
            {esTi && (
              <h2
                className={cn(
                  'sticky top-0 z-10 flex items-center gap-1.5 bg-card/95 px-3 pt-2.5 pb-1 text-xs font-medium backdrop-blur',
                  tono,
                )}
              >
                <Icono className="size-3.5" aria-hidden />
                {GRUPOS_URGENCIA[g.grupo]}
                <span className="font-normal text-muted-foreground tabular-nums">
                  {g.filas.length}
                </span>
              </h2>
            )}
            <ul>
              {g.filas.map((t) => (
                <Fila
                  key={t.id}
                  t={t}
                  esTi={esTi}
                  abierto={abierto === t.id}
                  alAbrir={() => alAbrir(t.id)}
                  marcado={marcados?.has(t.id)}
                  marcando={!!marcados?.size}
                  alMarcar={marcados ? () => alMarcar(t.id) : undefined}
                />
              ))}
            </ul>
          </section>
        )
      })}
    </div>
  )
}

const COLOR_PLAZO = { vencido: 'bg-destructive', alerta: 'bg-chart-4', normal: 'bg-primary' }

function Fila({
  t,
  esTi,
  abierto,
  alAbrir,
  marcado = false,
  marcando = false,
  alMarcar,
}: {
  t: ResumenTicket
  esTi: boolean
  abierto: boolean
  alAbrir: () => void
  marcado?: boolean
  /** Hay alguno marcado: las casillas se ven todas */
  marcando?: boolean
  alMarcar?: () => void
}) {
  const activo = ['nuevo', 'en_progreso', 'esperando_usuario'].includes(t.estado)
  const plazo = esTi && activo ? plazoDelTicket(t.sla) : null
  const usado = plazoUsado(t.creadoEn, t.sla)
  return (
    <li
      id={`ticket-${t.id}`}
      className={cn('group/fila relative border-t first:border-t-0', marcado && 'bg-primary/5')}
    >
      {alMarcar && (
        <input
          type="checkbox"
          className={cn(
            'absolute top-1/2 left-2 z-10 size-4 -translate-y-1/2 accent-primary transition-opacity',
            marcado || marcando
              ? 'opacity-100'
              : 'opacity-0 group-hover/fila:opacity-100 focus-visible:opacity-100',
          )}
          aria-label={`Marcar ${t.codigo}`}
          checked={marcado}
          onChange={alMarcar}
        />
      )}
      <button
        type="button"
        aria-current={abierto ? 'true' : undefined}
        onClick={alAbrir}
        className={cn(
          'grid w-full grid-cols-[4px_minmax(0,1fr)] items-center gap-x-3 gap-y-1.5 px-3 py-2.5 text-left transition-colors @lg:grid-cols-[4px_minmax(0,1fr)_auto]',
          abierto ? 'bg-accent' : 'hover:bg-muted/60',
          alMarcar && 'pl-8',
        )}
      >
        <span
          className={cn(
            'row-span-2 h-full min-h-8 w-1 self-stretch rounded-full @lg:row-span-1',
            PRIORIDADES.find((p) => p.valor === t.prioridad)?.color,
          )}
          title={`Prioridad ${t.prioridadEtiqueta.toLowerCase()}`}
        />
        <span className="min-w-0">
          <span className="flex items-baseline gap-2">
            <span className="shrink-0 font-mono text-xs text-muted-foreground">{t.codigo}</span>
            <span className="truncate text-sm font-medium">{t.titulo}</span>
          </span>
          <span className="mt-0.5 flex items-center gap-1.5 truncate text-xs text-muted-foreground">
            <IconoCategoria icono={t.categoriaIcono} className="size-3" />
            <span className="truncate">
              {[t.categoria, esTi ? t.creador : null, esTi ? t.sede : null]
                .filter(Boolean)
                .join(' · ')}
            </span>
            {t.respuestas > 0 && (
              <span className="inline-flex shrink-0 items-center gap-0.5 tabular-nums">
                <MessageCircle className="size-3" aria-hidden />
                {t.respuestas}
                <span className="sr-only">{t.respuestas === 1 ? 'respuesta' : 'respuestas'}</span>
              </span>
            )}
          </span>
        </span>
        <span className="col-start-2 flex items-center gap-2 @lg:col-start-3 @max-lg:justify-between">
          {esTi && activo ? (
            <Plazo sla={t.sla} />
          ) : (
            <EstadoDeTicket estado={t.estado} etiqueta={t.estadoEtiqueta} />
          )}
          {esTi && <Avatar nombre={t.asignado} id={t.asignadoId} />}
        </span>
        {/* En el celular, cuánto del plazo ya pasó */}
        {plazo && usado !== null && (
          <span
            className="col-start-2 h-1.5 overflow-hidden rounded-full bg-muted md:hidden"
            aria-hidden
          >
            <span
              className={cn('block h-full rounded-full', COLOR_PLAZO[plazo.tono])}
              style={{ width: `${Math.max(usado, 4)}%` }}
            />
          </span>
        )}
      </button>
    </li>
  )
}

function Vacio({ hayFiltros, esTi }: { hayFiltros: boolean; esTi: boolean }) {
  return (
    <div className="flex flex-col items-center gap-2 px-6 py-16 text-center">
      <span className="grid size-10 place-items-center rounded-full bg-muted text-muted-foreground">
        {hayFiltros ? (
          <SearchX className="size-5" aria-hidden />
        ) : (
          <CircleCheck className="size-5" aria-hidden />
        )}
      </span>
      <p className="text-sm font-medium">{hayFiltros ? 'Sin resultados' : 'Nada pendiente aquí'}</p>
      <p className="max-w-xs text-xs text-pretty text-muted-foreground">
        {hayFiltros
          ? 'Nada coincide con la búsqueda o los filtros.'
          : esTi
            ? 'Cuando llegue algo, aparece aquí ordenado por urgencia.'
            : 'Aquí verás tus tickets y en qué va cada uno.'}
      </p>
    </div>
  )
}
