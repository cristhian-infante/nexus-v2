import { useRef, useState } from 'react'
import { keepPreviousData, useQuery, useQueryClient } from '@tanstack/react-query'
import { getRouteApi } from '@tanstack/react-router'
import { ChevronLeft, ChevronRight, CircleCheck, Plus, SearchX, Wrench } from 'lucide-react'
import { SinNadaAun } from '@/compartido/sin-nada-aun'
import { Encabezado } from '@/diseno/encabezado'
import { Button } from '@/components/ui/button'
import { Sheet, SheetContent, SheetDescription, SheetTitle } from '@/components/ui/sheet'
import { Skeleton } from '@/components/ui/skeleton'
import { Buscador } from '@/compartido/bandeja'
import { usePantallaAncha } from '@/compartido/pantalla'
import { api, ErrorApi, type Pagina } from '@/nucleo/api'
import { useTituloDePantalla } from '@/nucleo/camino'
import { fecha } from '@/nucleo/formato'
import { useSesion } from '@/nucleo/sesion'
import { cn } from '@/lib/utils'
import { Avance } from './avance'
import { cubreElDia, Dias } from './dias'
import { DetalleDeProgramacion } from './detalle'
import { InformeMantenimiento } from './informe'
import {
  API_MANTENIMIENTOS,
  ESTADOS_INFORME,
  ESTADOS_PROGRAMACION,
  TIPOS,
  TONOS,
  type BusquedaMantenimientos,
  type EstadoInforme,
  type EstadoProgramacion,
  type FilaProgramacion,
  type MiInforme,
  type VistaMantenimientos,
} from './modelo'
import { ProgramarMantenimiento } from './programar'

const ruta = getRouteApi('/con-sesion/inventario/mantenimientos')

/**
 * Mantenimientos: las programaciones a la izquierda y la abierta al lado, con sus equipos y el informe de cada uno.
 * Quien solo es usuario de un equipo ve "Míos": los informes que le toca firmar.
 */
export function BandejaMantenimientos() {
  useTituloDePantalla('Mantenimientos')
  const busqueda = ruta.useSearch() as BusquedaMantenimientos
  const navigate = ruta.useNavigate()
  const ancha = usePantallaAncha()
  const buscador = useRef<HTMLInputElement>(null)
  const queryClient = useQueryClient()
  const { puede } = useSesion()
  const ve = puede('inventario.mantenimientos.ver')
  const programa = puede('inventario.mantenimientos.programar')
  const [programando, setProgramando] = useState(false)
  const [dia, setDia] = useState<string | null>(null)

  const mios = useQuery({
    queryKey: ['mantenimientos', 'mios'],
    queryFn: () => api.get<MiInforme[]>(`${API_MANTENIMIENTOS}/mios`),
    refetchInterval: 60_000,
  })
  const vista: VistaMantenimientos = ve ? (busqueda.vista ?? 'ACTIVAS') : 'MIOS'
  const enMios = vista === 'MIOS'

  const parametros = { estado: vista, busqueda: busqueda.q, pagina: busqueda.pagina }
  const lista = useQuery({
    queryKey: ['mantenimientos', 'lista', parametros],
    queryFn: () => api.get<Pagina<FilaProgramacion>>(API_MANTENIMIENTOS, parametros),
    enabled: ve && !enMios,
    placeholderData: keepPreviousData,
    refetchInterval: 60_000,
  })
  const conteos = useQuery({
    queryKey: ['mantenimientos', 'conteos'],
    queryFn: () => api.get<Record<EstadoProgramacion, number>>(`${API_MANTENIMIENTOS}/conteos`),
    enabled: ve,
    refetchInterval: 60_000,
  })

  const cambiar = (cambios: Partial<BusquedaMantenimientos>, reemplazar = false) =>
    navigate({
      search: (previo) => ({ ...previo, pagina: undefined, ...cambios }),
      replace: reemplazar,
    })
  const abrir = (cambios: Pick<BusquedaMantenimientos, 'p' | 'i'>) =>
    navigate({ search: (previo) => ({ ...previo, ...cambios }), replace: true, resetScroll: false })
  const refrescar = () => void queryClient.invalidateQueries({ queryKey: ['mantenimientos'] })

  const porFirmar = (mios.data ?? []).filter((m) => m.estado === 'POR_FIRMAR').length
  const c = conteos.data
  const vistas: { id: VistaMantenimientos; titulo: string; cuenta?: number; aviso?: boolean }[] = ve
    ? [
        { id: 'ACTIVAS', titulo: 'Activas', cuenta: c ? c.PROGRAMADA + c.EN_CURSO : undefined },
        { id: 'COMPLETADA', titulo: 'Completadas', cuenta: c?.COMPLETADA },
        { id: 'CANCELADA', titulo: 'Canceladas', cuenta: c?.CANCELADA },
        ...(mios.data?.length || enMios
          ? [{ id: 'MIOS' as const, titulo: 'Míos', cuenta: porFirmar, aviso: true }]
          : []),
      ]
    : []

  const abierto = busqueda.i || busqueda.p
  const panel = busqueda.i ? (
    <InformeMantenimiento
      key={`i${busqueda.i}`}
      id={busqueda.i}
      alVolver={busqueda.p ? () => abrir({ i: undefined }) : undefined}
      alCambiar={refrescar}
    />
  ) : busqueda.p ? (
    <DetalleDeProgramacion
      key={`p${busqueda.p}`}
      id={busqueda.p}
      alAbrirInforme={(i) => abrir({ i })}
      alCambiar={refrescar}
    />
  ) : null

  const b = lista.data
  // Solo si caben todas en una página: con más, un día podría parecer libre sin estarlo
  const conDias = !ancha && vista === 'ACTIVAS' && !busqueda.q && !!b?.total && b.ultimaPagina <= 1
  const filas = conDias && dia ? b.datos.filter((f) => cubreElDia(f, dia)) : (b?.datos ?? [])
  // A su equipo nunca le hicieron uno: sin cabecera ni panel vacíos al lado
  const sinNada = !ve && mios.data?.length === 0 && !abierto

  return (
    <div
      className={cn(
        'grid gap-3 lg:h-[calc(100dvh-var(--alto-armazon))]',
        !sinNada && 'lg:grid-cols-[minmax(0,1fr)_minmax(26rem,34rem)]',
      )}
    >
      <Encabezado titulo={ve ? 'Mantenimientos' : 'Mis mantenimientos'}>
        {programa && (
          <Button size="sm" onClick={() => setProgramando(true)}>
            <Plus aria-hidden />
            Programar
          </Button>
        )}
      </Encabezado>
      <section
        aria-label="Programaciones"
        className="flex min-h-0 flex-col overflow-hidden rounded-xl border bg-card"
      >
        {(ve || porFirmar > 0) && (
          <div className="flex flex-col gap-2 border-b p-3">
            <div className="flex flex-wrap items-center gap-2">
              {ve && !enMios && (
                <Buscador
                  etiqueta="Buscar programaciones"
                  ejemplo="Nombre, técnico o etiqueta"
                  ref={buscador}
                  valor={busqueda.q ?? ''}
                  alCambiar={(q) => cambiar({ q: q || undefined }, true)}
                />
              )}
            </div>
            {vistas.length > 0 && (
              <nav
                aria-label="Vistas"
                className="-mx-1 flex gap-1 overflow-x-auto px-1 [scrollbar-width:none]"
              >
                {vistas.map((v) => (
                  <button
                    key={v.id}
                    type="button"
                    aria-current={vista === v.id ? 'page' : undefined}
                    onClick={() => cambiar({ vista: v.id, p: undefined, i: undefined })}
                    className={cn(
                      'inline-flex shrink-0 items-center gap-1.5 rounded-md px-3 py-1 text-sm transition-colors',
                      vista === v.id
                        ? 'bg-accent font-medium text-accent-foreground'
                        : 'text-muted-foreground hover:bg-muted hover:text-foreground',
                    )}
                  >
                    {v.titulo}
                    {!!v.cuenta && (
                      <span
                        className={cn(
                          'text-xs tabular-nums',
                          v.aviso && vista !== v.id && 'font-semibold text-amber-600',
                          vista === v.id && 'opacity-80',
                        )}
                      >
                        {v.cuenta}
                      </span>
                    )}
                  </button>
                ))}
              </nav>
            )}
            {conDias && (
              <div className="md:hidden">
                <Dias filas={b.datos} elegido={dia} alElegir={setDia} />
              </div>
            )}
            {enMios && porFirmar > 0 && (
              <p className="flex items-center gap-2.5 rounded-lg bg-amber-500/12 px-3 py-2 text-sm text-amber-900 dark:text-amber-200">
                <Wrench className="size-4 shrink-0" aria-hidden />
                <span>
                  <span className="font-medium">
                    Tienes {porFirmar} {porFirmar === 1 ? 'informe' : 'informes'} por firmar.
                  </span>{' '}
                  Así confirmas el mantenimiento de tu equipo.
                </span>
              </p>
            )}
          </div>
        )}

        <div className="min-h-0 flex-1 overflow-y-auto">
          {sinNada ? (
            <SinNadaAun
              icono={Wrench}
              titulo="Aún no tienes mantenimientos"
              texto="Cuando TI le haga mantenimiento a tu equipo, aquí verás el informe para firmarlo."
            />
          ) : enMios ? (
            !mios.data ? (
              <Cargando />
            ) : mios.data.length === 0 ? (
              <Vacio buscando={false} vista="MIOS" />
            ) : (
              <ul>
                {mios.data.map((m) => (
                  <FilaMia
                    key={m.id}
                    m={m}
                    abierta={busqueda.i === m.id}
                    alAbrir={() => abrir({ i: m.id, p: undefined })}
                  />
                ))}
              </ul>
            )
          ) : lista.isError ? (
            <p className="p-6 text-sm text-muted-foreground" role="alert">
              {ErrorApi.desde(lista.error).message}
            </p>
          ) : !b ? (
            <Cargando />
          ) : b.datos.length === 0 ? (
            <Vacio buscando={!!busqueda.q} vista={vista} />
          ) : filas.length === 0 ? (
            <p className="py-10 text-center text-sm text-muted-foreground">
              No hay mantenimientos ese día.
            </p>
          ) : (
            <ul className={cn('transition-opacity', lista.isPlaceholderData && 'opacity-60')}>
              {filas.map((f) => (
                <FilaProgramacionEnLista
                  key={f.id}
                  f={f}
                  abierta={busqueda.p === f.id}
                  alAbrir={() => abrir({ p: f.id, i: undefined })}
                />
              ))}
            </ul>
          )}
        </div>

        {!enMios && b && b.ultimaPagina > 1 && (
          <footer className="flex items-center justify-end gap-1 border-t px-3 py-2 text-xs text-muted-foreground">
            <span className="tabular-nums">
              Página {b.pagina} de {b.ultimaPagina}
            </span>
            <Button
              variant="ghost"
              size="icon"
              className="size-7"
              aria-label="Página anterior"
              disabled={b.pagina <= 1}
              onClick={() => cambiar({ pagina: b.pagina - 1 > 1 ? b.pagina - 1 : undefined })}
            >
              <ChevronLeft aria-hidden />
            </Button>
            <Button
              variant="ghost"
              size="icon"
              className="size-7"
              aria-label="Página siguiente"
              disabled={b.pagina >= b.ultimaPagina}
              onClick={() => cambiar({ pagina: b.pagina + 1 })}
            >
              <ChevronRight aria-hidden />
            </Button>
          </footer>
        )}
      </section>

      {sinNada ? null : ancha ? (
        <aside
          aria-label="Programación abierta"
          className="flex min-h-0 flex-col overflow-hidden rounded-xl border bg-card"
        >
          {panel ?? (
            <div className="grid flex-1 place-items-center p-6 text-center">
              <div className="flex flex-col items-center gap-2">
                <span className="grid size-10 place-items-center rounded-full bg-muted text-muted-foreground">
                  <Wrench className="size-5" aria-hidden />
                </span>
                <p className="text-sm font-medium">
                  {enMios ? 'Elige un informe' : 'Elige una programación'}
                </p>
                <p className="max-w-60 text-xs text-pretty text-muted-foreground">
                  {enMios
                    ? 'Se abre aquí, para revisarlo y firmarlo.'
                    : 'Se abre aquí, con sus equipos y el informe de cada uno.'}
                </p>
              </div>
            </div>
          )}
        </aside>
      ) : (
        <Sheet open={!!abierto} onOpenChange={(a) => !a && abrir({ p: undefined, i: undefined })}>
          <SheetContent side="bottom" className="h-[90dvh] gap-0 rounded-t-2xl p-0">
            <SheetTitle className="sr-only">Mantenimiento</SheetTitle>
            <SheetDescription className="sr-only">
              La programación, sus equipos y sus informes.
            </SheetDescription>
            {panel}
          </SheetContent>
        </Sheet>
      )}

      {programando && (
        <ProgramarMantenimiento
          alCerrar={() => setProgramando(false)}
          alGuardar={(id) => {
            setProgramando(false)
            refrescar()
            cambiar({ vista: 'ACTIVAS', q: undefined, p: id, i: undefined })
          }}
        />
      )}
    </div>
  )
}

function Cargando() {
  return (
    <div className="flex flex-col gap-1 p-3">
      {Array.from({ length: 6 }, (_, i) => (
        <Skeleton key={i} className="h-16 w-full" />
      ))}
    </div>
  )
}

/** El avance de la lista: el servidor solo manda cuántos van, así que se arma con esas cuentas */
const estadosDeFila = (f: FilaProgramacion): EstadoInforme[] => [
  ...Array<EstadoInforme>(f.terminados).fill('FIRMADO'),
  ...Array<EstadoInforme>(f.porFirmar).fill('POR_FIRMAR'),
  ...Array<EstadoInforme>(Math.max(0, f.equipos - f.terminados - f.porFirmar)).fill('PENDIENTE'),
]

function FilaProgramacionEnLista({
  f,
  abierta,
  alAbrir,
}: {
  f: FilaProgramacion
  abierta: boolean
  alAbrir: () => void
}) {
  const estado = ESTADOS_PROGRAMACION[f.estado]
  return (
    <li className="border-t first:border-t-0">
      <button
        type="button"
        aria-current={abierta ? 'true' : undefined}
        onClick={alAbrir}
        className={cn(
          'flex w-full flex-col gap-1.5 px-3 py-2.5 text-left transition-colors',
          abierta ? 'bg-accent' : 'hover:bg-muted/60',
        )}
      >
        <span className="flex items-baseline gap-2">
          <span className="shrink-0 font-mono text-xs text-muted-foreground">{f.codigo}</span>
          <span className="min-w-0 flex-1 truncate text-sm font-medium">{f.nombre}</span>
          <span
            className={cn(
              'shrink-0 rounded-full px-2 py-0.5 text-[11px] font-medium',
              TONOS[estado.tono],
            )}
          >
            {estado.nombre}
          </span>
        </span>
        <span className="truncate text-xs text-muted-foreground">
          {TIPOS[f.tipo] ?? f.tipo} · {fecha(f.fechaInicio)} al {fecha(f.fechaFin)} · {f.tecnico}
        </span>
        {f.equipos > 0 && <Avance estados={estadosDeFila(f)} />}
      </button>
    </li>
  )
}

function FilaMia({ m, abierta, alAbrir }: { m: MiInforme; abierta: boolean; alAbrir: () => void }) {
  const estado = ESTADOS_INFORME[m.estado]
  return (
    <li className="border-t first:border-t-0">
      <button
        type="button"
        aria-current={abierta ? 'true' : undefined}
        onClick={alAbrir}
        className={cn(
          'flex w-full items-center gap-3 px-3 py-2.5 text-left transition-colors',
          abierta ? 'bg-accent' : 'hover:bg-muted/60',
        )}
      >
        <span className="min-w-0 flex-1">
          <span className="flex items-baseline gap-2">
            <span className="truncate text-sm font-medium">{m.descripcion || m.etiqueta}</span>
            {m.estado === 'POR_FIRMAR' && (
              <span className="shrink-0 rounded-full bg-primary px-1.5 text-[10px] font-medium text-primary-foreground">
                Te toca
              </span>
            )}
          </span>
          <span className="block truncate text-xs text-muted-foreground">
            {[m.etiqueta, m.programacion, fecha(m.fechaProgramada)].join(' · ')}
          </span>
        </span>
        <span
          className={cn(
            'shrink-0 rounded-full px-2 py-0.5 text-[11px] font-medium',
            TONOS[estado.tono],
          )}
        >
          {estado.nombre}
        </span>
      </button>
    </li>
  )
}

function Vacio({ buscando, vista }: { buscando: boolean; vista: VistaMantenimientos }) {
  const textos: Record<VistaMantenimientos, string> = {
    ACTIVAS: 'No hay mantenimientos en curso ni por empezar.',
    COMPLETADA: 'Aún no se completa ninguna programación.',
    CANCELADA: 'Ninguna programación cancelada.',
    MIOS: 'Cuando TI le haga mantenimiento a tu equipo, aquí verás el informe para firmarlo.',
  }
  return (
    <div className="flex flex-col items-center gap-2 px-6 py-16 text-center">
      <span className="grid size-10 place-items-center rounded-full bg-muted text-muted-foreground">
        {buscando ? (
          <SearchX className="size-5" aria-hidden />
        ) : (
          <CircleCheck className="size-5" aria-hidden />
        )}
      </span>
      <p className="text-sm font-medium">{buscando ? 'Sin resultados' : 'Nada por aquí'}</p>
      <p className="max-w-xs text-xs text-pretty text-muted-foreground">
        {buscando ? 'Nada coincide con la búsqueda.' : textos[vista]}
      </p>
    </div>
  )
}
