import { useEffect, useRef, useState } from 'react'
import { keepPreviousData, useQuery } from '@tanstack/react-query'
import { getRouteApi } from '@tanstack/react-router'
import { ChevronLeft, ChevronRight, CircleCheck, FileCheck2, Plus, SearchX } from 'lucide-react'
import { Button } from '@/components/ui/button'
import { Sheet, SheetContent, SheetDescription, SheetTitle } from '@/components/ui/sheet'
import { Skeleton } from '@/components/ui/skeleton'
import { Atajo, Buscador } from '@/compartido/bandeja'
import { hace, usePantallaAncha } from '@/compartido/pantalla'
import { api, ErrorApi } from '@/nucleo/api'
import { useTituloDePantalla } from '@/nucleo/camino'
import { useSesion } from '@/nucleo/sesion'
import { cn } from '@/lib/utils'
import { DetalleDeSolicitud } from './detalle-solicitud'
import { NuevaSolicitud } from './nueva-solicitud'
import {
  API_SOLICITUDES,
  ESPERA_APROBACION,
  ESTADOS,
  espera,
  vistasDe,
  type Bandeja,
  type BusquedaSolicitudes,
  type FilaSolicitud,
  type VistaSolicitudes,
} from './modelo'

const ruta = getRouteApi('/con-sesion/soporte/solicitudes')

/**
 * Solicitudes de accesos y equipos: la lista a la izquierda y la solicitud abierta al lado (en un panel, en
 * pantallas chicas). Cada quien ve lo suyo: TI su cola, quien aprueba lo que le toca, el resto lo que pidió.
 */
export function BandejaSolicitudes() {
  useTituloDePantalla('Solicitudes')
  const busqueda = ruta.useSearch() as BusquedaSolicitudes
  const navigate = ruta.useNavigate()
  const ancha = usePantallaAncha()
  const buscador = useRef<HTMLInputElement>(null)
  const [ahora, setAhora] = useState(() => Date.now())
  const [creando, setCreando] = useState(false)
  const { puede } = useSesion()
  const puedeCrear = puede('soporte.solicitudes.crear')

  const parametros = {
    vista: busqueda.vista,
    busqueda: busqueda.q,
    pagina: busqueda.pagina,
  }
  const bandeja = useQuery({
    queryKey: ['solicitudes', 'bandeja', parametros],
    queryFn: () => api.get<Bandeja>(API_SOLICITUDES, parametros),
    placeholderData: keepPreviousData,
    refetchInterval: 60_000,
  })
  const b = bandeja.data
  const filas = b?.solicitudes.datos ?? []
  // Sin vista elegida, la API elige la que corresponde (TI: por atender; quien aprueba: por aprobar)
  const vista = busqueda.vista ?? b?.vista
  const vistas = b ? vistasDe(b) : []
  // Quien aún no pidió nada ni tiene nada por aprobar: sin el panel vacío al lado, con la invitación a pedir
  const primeraVez =
    !!b && !b.esTi && b.solicitudes.total === 0 && vistas.length === 1 && !busqueda.q && !busqueda.s

  useEffect(() => {
    const reloj = window.setInterval(() => setAhora(Date.now()), 15_000)
    return () => window.clearInterval(reloj)
  }, [])

  const cambiar = (cambios: Partial<BusquedaSolicitudes>, reemplazar = false) =>
    navigate({
      search: (previo) => ({ ...previo, pagina: undefined, ...cambios }),
      replace: reemplazar,
    })
  const abrir = (id: number | undefined) =>
    navigate({ search: (previo) => ({ ...previo, s: id }), replace: true, resetScroll: false })

  // Atajos: J/K moverse, / buscar, N nueva (no mientras se escribe)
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
      if (tecla === 'n' && puedeCrear) {
        e.preventDefault()
        setCreando(true)
      } else if (tecla === '/') {
        e.preventDefault()
        buscador.current?.focus()
      } else if ((tecla === 'j' || tecla === 'k') && filas.length) {
        e.preventDefault()
        const actual = filas.findIndex((f) => f.id === busqueda.s)
        const siguiente =
          actual < 0
            ? 0
            : Math.min(filas.length - 1, Math.max(0, actual + (tecla === 'j' ? 1 : -1)))
        abrir(filas[siguiente].id)
        document
          .getElementById(`solicitud-${filas[siguiente].id}`)
          ?.scrollIntoView({ block: 'nearest' })
      }
    }
    window.addEventListener('keydown', alPulsar)
    return () => window.removeEventListener('keydown', alPulsar)
  })

  return (
    <div
      className={cn(
        'grid gap-3 lg:h-[calc(100dvh-var(--alto-armazon))]',
        !primeraVez && 'lg:grid-cols-[minmax(0,1fr)_minmax(24rem,30rem)]',
      )}
    >
      <section
        aria-label="Lista de solicitudes"
        className="flex min-h-0 flex-col overflow-hidden rounded-xl border bg-card"
      >
        <div className="flex flex-col gap-2 border-b p-3">
          <div className="flex flex-wrap items-center gap-2">
            <h1 className="text-lg font-semibold tracking-tight">Solicitudes</h1>
            <span className="flex-1" />
            {/* La primera vez no hay qué buscar y la invitación a pedir está al centro */}
            {!primeraVez && (
              <Buscador
                etiqueta="Buscar solicitudes"
                ejemplo="Persona o SOL-0031"
                ref={buscador}
                valor={busqueda.q ?? ''}
                alCambiar={(q) => cambiar({ q: q || undefined }, true)}
              />
            )}
            {puedeCrear && !primeraVez && (
              <Button size="sm" className="h-8" onClick={() => setCreando(true)}>
                <Plus aria-hidden />
                Nueva solicitud
                <kbd className="ml-1 hidden rounded border border-current/30 px-1 font-mono text-[10px] opacity-70 sm:inline">
                  N
                </kbd>
              </Button>
            )}
          </div>
          {vistas.length > 1 && (
            <nav
              aria-label="Vistas"
              className="-mx-1 flex gap-1 overflow-x-auto px-1 [scrollbar-width:none]"
            >
              {vistas.map((v) => (
                <button
                  key={v.id}
                  type="button"
                  aria-current={vista === v.id ? 'page' : undefined}
                  onClick={() => cambiar({ vista: v.id, s: undefined })}
                  className={cn(
                    'inline-flex shrink-0 items-center gap-1.5 rounded-full px-3 py-1 text-sm transition-colors',
                    vista === v.id
                      ? 'bg-foreground text-background'
                      : 'text-muted-foreground hover:bg-muted hover:text-foreground',
                  )}
                >
                  {v.titulo}
                  {!!v.cuenta && (
                    <span
                      className={cn(
                        'text-xs tabular-nums',
                        v.id === 'sin_aprobador' && vista !== v.id && 'text-red-600',
                        vista === v.id ? 'opacity-80' : '',
                      )}
                    >
                      {v.cuenta}
                    </span>
                  )}
                </button>
              ))}
            </nav>
          )}
        </div>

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
          ) : filas.length === 0 ? (
            <Vacio
              buscando={!!busqueda.q}
              vista={vista}
              alCrear={primeraVez && puedeCrear ? () => setCreando(true) : undefined}
            />
          ) : (
            <ul
              className={cn(
                '@container transition-opacity',
                bandeja.isPlaceholderData && 'opacity-60',
              )}
            >
              {filas.map((f) => (
                <Fila
                  key={f.id}
                  f={f}
                  esTi={b.esTi}
                  abierta={busqueda.s === f.id}
                  alAbrir={() => abrir(f.id)}
                />
              ))}
            </ul>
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
                ? `Actualizado ${hace(bandeja.dataUpdatedAt, ahora)}`
                : ''}
          </span>
          <span className={cn('hidden gap-3', !primeraVez && 'xl:inline-flex')}>
            <Atajo teclas={['J', 'K']} texto="moverse" />
            <Atajo teclas={['/']} texto="buscar" />
            {puedeCrear && <Atajo teclas={['N']} texto="nueva" />}
          </span>
          <span className="flex-1" />
          {b && b.solicitudes.ultimaPagina > 1 && (
            <span className="inline-flex items-center gap-1">
              <span className="tabular-nums">
                Página {b.solicitudes.pagina} de {b.solicitudes.ultimaPagina}
              </span>
              <Button
                variant="ghost"
                size="icon"
                className="size-7"
                aria-label="Página anterior"
                disabled={b.solicitudes.pagina <= 1}
                onClick={() =>
                  cambiar({
                    pagina: b.solicitudes.pagina - 1 > 1 ? b.solicitudes.pagina - 1 : undefined,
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
                disabled={b.solicitudes.pagina >= b.solicitudes.ultimaPagina}
                onClick={() => cambiar({ pagina: b.solicitudes.pagina + 1 })}
              >
                <ChevronRight aria-hidden />
              </Button>
            </span>
          )}
        </footer>
      </section>

      {primeraVez ? null : ancha ? (
        <aside
          aria-label="Solicitud abierta"
          className="flex min-h-0 flex-col overflow-hidden rounded-xl border bg-card"
        >
          {busqueda.s ? (
            <DetalleDeSolicitud key={busqueda.s} id={busqueda.s} />
          ) : (
            <div className="grid flex-1 place-items-center p-6 text-center">
              <div className="flex flex-col items-center gap-2">
                <span className="grid size-10 place-items-center rounded-full bg-muted text-muted-foreground">
                  <FileCheck2 className="size-5" aria-hidden />
                </span>
                <p className="text-sm font-medium">Elige una solicitud</p>
                <p className="max-w-56 text-xs text-pretty text-muted-foreground">
                  Se abre aquí, con lo pedido y en qué paso va.
                </p>
              </div>
            </div>
          )}
        </aside>
      ) : (
        <Sheet open={!!busqueda.s} onOpenChange={(abierto) => !abierto && abrir(undefined)}>
          <SheetContent side="bottom" className="h-[88dvh] gap-0 rounded-t-2xl p-0">
            <SheetTitle className="sr-only">Solicitud</SheetTitle>
            <SheetDescription className="sr-only">Lo pedido y en qué paso va.</SheetDescription>
            {busqueda.s && <DetalleDeSolicitud key={busqueda.s} id={busqueda.s} conCierre />}
          </SheetContent>
        </Sheet>
      )}
      <NuevaSolicitud
        abierta={creando}
        alCerrar={() => setCreando(false)}
        alVer={(id) => cambiar({ vista: 'mias', s: id })}
      />
    </div>
  )
}

function Fila({
  f,
  esTi,
  abierta,
  alAbrir,
}: {
  f: FilaSolicitud
  esTi: boolean
  abierta: boolean
  alAbrir: () => void
}) {
  const estado = ESTADOS[f.estado]
  const esperando = ESPERA_APROBACION.includes(f.estado)
  const cuanto = espera(f.minutosEspera)
  const derecha = esperando
    ? `${f.aprobadorActual ?? ''}${cuanto ? ` · ${cuanto}` : ''}`
    : (f.estado === 'en_atencion' || f.estado === 'pend_completar') && f.tecnico
      ? `Atiende ${f.tecnico}`
      : f.estado === 'aprobada' && cuanto
        ? `Espera ${cuanto}`
        : null

  return (
    <li id={`solicitud-${f.id}`} className="border-t first:border-t-0">
      <button
        type="button"
        aria-current={abierta ? 'true' : undefined}
        onClick={alAbrir}
        className={cn(
          'grid w-full grid-cols-[minmax(0,1fr)_auto] items-center gap-x-3 gap-y-1 px-3 py-2.5 text-left transition-colors',
          abierta ? 'bg-accent' : 'hover:bg-muted/60',
        )}
      >
        <span className="min-w-0">
          <span className="flex items-baseline gap-2">
            <span className="shrink-0 font-mono text-xs text-muted-foreground">{f.codigo}</span>
            <span className="truncate text-sm font-medium">{f.personaNombre}</span>
            {f.puedoAprobar && (
              <span className="shrink-0 rounded-full bg-primary px-1.5 text-[10px] font-medium text-primary-foreground">
                Te toca
              </span>
            )}
          </span>
          <span className="mt-0.5 block truncate text-xs text-muted-foreground">
            {f.paraQuien === 'ingreso_nuevo' && (
              <span className="font-medium text-foreground/80">Ingreso nuevo · </span>
            )}
            {f.resumen}
            {esTi && f.area ? ` · ${f.area}` : ''}
          </span>
        </span>
        <span className="flex flex-col items-end gap-1">
          <span className={cn('rounded-full px-2 py-0.5 text-[11px] font-medium', estado.tono)}>
            {estado.titulo}
          </span>
          {derecha && (
            <span className="max-w-40 truncate text-[11px] text-muted-foreground tabular-nums">
              {derecha}
            </span>
          )}
        </span>
      </button>
    </li>
  )
}

function Vacio({
  buscando,
  vista,
  alCrear,
}: {
  buscando: boolean
  vista: VistaSolicitudes | undefined
  /** Aún no pidió nada: se le invita a pedir */
  alCrear?: () => void
}) {
  if (alCrear) {
    return (
      <div className="flex flex-col items-center gap-2 px-6 py-20 text-center">
        <span className="grid size-12 place-items-center rounded-full bg-primary/10 text-primary">
          <FileCheck2 className="size-6" aria-hidden />
        </span>
        <p className="mt-1 font-medium">Aún no tienes solicitudes</p>
        <p className="max-w-sm text-sm text-pretty text-muted-foreground">
          Pide accesos (correo, SIGA, SAP, IA) o equipos, para ti o para alguien que ingresa. Te
          avisamos en cada paso.
        </p>
        <Button className="mt-3" onClick={alCrear}>
          <Plus aria-hidden />
          Nueva solicitud
        </Button>
      </div>
    )
  }
  const textos: Partial<Record<VistaSolicitudes, string>> = {
    ti: 'Cuando una solicitud quede aprobada, aparece aquí para atenderla.',
    por_aprobar: 'No tienes solicitudes por aprobar.',
    mias: 'Pide accesos o equipos, para ti o para alguien que ingresa, con "Nueva solicitud".',
    en_atencion: 'Ninguna se está atendiendo ahora.',
    esperan: 'Ninguna espera aprobación.',
    sin_aprobador: 'Todas tienen quién las apruebe.',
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
      <p className="text-sm font-medium">{buscando ? 'Sin resultados' : 'Nada pendiente aquí'}</p>
      <p className="max-w-xs text-xs text-pretty text-muted-foreground">
        {buscando
          ? 'Nada coincide con la búsqueda.'
          : ((vista && textos[vista]) ?? 'Aquí verás las solicitudes.')}
      </p>
    </div>
  )
}
