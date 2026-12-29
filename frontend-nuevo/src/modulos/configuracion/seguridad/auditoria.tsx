import { useRef, useState } from 'react'
import { useQuery } from '@tanstack/react-query'
import { getRouteApi } from '@tanstack/react-router'
import { ArrowRight, ChevronLeft, ChevronRight, History, RotateCcw, X } from 'lucide-react'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { Sheet, SheetContent, SheetDescription, SheetTitle } from '@/components/ui/sheet'
import { Skeleton } from '@/components/ui/skeleton'
import { BotonDeFiltros, FiltrosPuestos, type GrupoDeFiltro } from '@/compartido/filtros-movil'
import { Buscador } from '@/compartido/bandeja'
import { usePantallaAncha } from '@/compartido/pantalla'
import { Seleccion } from '@/compartido/seleccion'
import { useVistaRapida } from '@/compartido/vista-rapida'
import { cn } from '@/lib/utils'
import { api, ErrorApi } from '@/nucleo/api'
import { fecha, fechaHora } from '@/nucleo/formato'
import type { Pagina } from '@/nucleo/pagina'
import { useSesion } from '@/nucleo/sesion'
import {
  ACCIONES_AUDITORIA,
  API_AUDITORIA,
  equipoDe,
  type BusquedaSeguridad,
  type Movimiento,
  type OpcionesAuditoria,
} from './modelo'
import { LoQueSeDeshizo } from './deshechos'
import { VolverAVersion } from './version'

const ruta = getRouteApi('/con-sesion/configuracion/seguridad')

const Insignia = ({ m }: { m: Movimiento }) => (
  <span
    className={cn(
      'shrink-0 rounded-full px-2 py-0.5 text-[11px] font-medium',
      ACCIONES_AUDITORIA[m.accion].tono,
    )}
  >
    {ACCIONES_AUDITORIA[m.accion].nombre}
  </span>
)

/** Quién cambió qué y cuándo; al lado, cada dato con su valor anterior y el nuevo */
export function Auditoria() {
  const busqueda = ruta.useSearch() as BusquedaSeguridad
  const navigate = ruta.useNavigate()
  const ancha = usePantallaAncha()
  const buscador = useRef<HTMLInputElement>(null)
  const pagina = busqueda.pagina ?? 1

  const filtros: Record<string, string> = {}
  if (busqueda.q) filtros.busqueda = busqueda.q
  if (busqueda.tabla) filtros.tabla = busqueda.tabla
  if (busqueda.usuario !== undefined) filtros.usuarioId = String(busqueda.usuario)
  if (busqueda.desde) filtros.desde = busqueda.desde
  if (busqueda.hasta) filtros.hasta = busqueda.hasta
  if (busqueda.registro) filtros.registroId = String(busqueda.registro)

  const lista = useQuery({
    queryKey: ['seguridad', 'auditoria', filtros, pagina],
    queryFn: () =>
      api.get<Pagina<Movimiento>>(API_AUDITORIA, { ...filtros, pagina: String(pagina) }),
    placeholderData: (previo) => previo,
  })
  const opciones = useQuery({
    queryKey: ['seguridad', 'auditoria', 'opciones'],
    queryFn: () => api.get<OpcionesAuditoria>(`${API_AUDITORIA}/opciones`),
  })

  const filtrar = (cambios: Partial<BusquedaSeguridad>, reemplazar = false) =>
    navigate({
      search: (p) => ({ ...p, ...cambios, pagina: undefined, m: undefined }),
      replace: reemplazar,
    })
  const abrir = (m: number | undefined) =>
    navigate({ search: (p) => ({ ...p, m }), replace: true, resetScroll: false })
  const irAPagina = (p: number) =>
    navigate({
      search: (previo) => ({ ...previo, pagina: p > 1 ? p : undefined, m: undefined }),
    })

  const b = lista.data
  const abierto = b?.datos.find((m) => m.id === busqueda.m)
  const panel = abierto ? (
    <DetalleDelMovimiento
      key={abierto.id}
      m={abierto}
      yaEsSuHistorial={!!busqueda.registro}
      verHistorial={() =>
        void navigate({
          search: { p: 'auditoria', tabla: abierto.tabla, registro: abierto.registroId },
        })
      }
    />
  ) : null

  const grupos: GrupoDeFiltro[] = [
    {
      clave: 'tabla',
      titulo: 'Datos',
      opciones: (opciones.data?.tablas ?? []).map((t) => ({ valor: t.valor, etiqueta: t.nombre })),
      elegidos: busqueda.tabla ? [busqueda.tabla] : [],
    },
    {
      clave: 'usuario',
      titulo: 'Quién',
      opciones: (opciones.data?.usuarios ?? []).map((u) => ({
        valor: String(u.id),
        etiqueta: u.nombre,
      })),
      elegidos: busqueda.usuario === undefined ? [] : [String(busqueda.usuario)],
    },
    ...(['desde', 'hasta'] as const).map((campo) => {
      const dia = busqueda[campo]
      const titulo = campo === 'desde' ? 'Desde' : 'Hasta'
      return {
        clave: campo,
        titulo,
        opciones: dia ? [{ valor: dia, etiqueta: `${titulo} el ${fecha(dia)}` }] : [],
        elegidos: dia ? [dia] : [],
        campo: (
          <Input
            type="date"
            aria-label={titulo}
            className="h-8 min-w-0 flex-1 max-md:h-11 max-md:flex-none"
            min={campo === 'hasta' ? busqueda.desde : undefined}
            max={campo === 'desde' ? busqueda.hasta : undefined}
            value={dia ?? ''}
            onChange={(e) => filtrar({ [campo]: e.target.value || undefined }, true)}
          />
        ),
      }
    }),
  ]
  const alFiltrar = (clave: string, valores: string[]) => {
    const valor = valores.at(-1)
    void filtrar({ [clave]: clave === 'usuario' && valor ? Number(valor) : valor })
  }

  return (
    <div className="grid min-h-0 flex-1 gap-3 lg:grid-cols-[minmax(0,1fr)_minmax(22rem,28rem)]">
      <section
        aria-label="Movimientos"
        className="flex min-h-0 flex-col overflow-hidden rounded-xl border bg-card"
      >
        <div className="flex flex-col gap-2 border-b p-3">
          <div className="flex flex-wrap items-center gap-2">
            <Buscador
              // Al limpiar los filtros desde fuera, el texto también se vacía
              key={busqueda.registro ?? 'todos'}
              ref={buscador}
              etiqueta="Buscar en la auditoría"
              ejemplo="Persona, valor o etiqueta"
              valor={busqueda.q ?? ''}
              alCambiar={(q) => filtrar({ q: q || undefined }, true)}
              className="min-w-0 max-md:flex-1"
            />
            {!busqueda.registro && (
              <BotonDeFiltros
                grupos={grupos}
                alCambiar={alFiltrar}
                alLimpiar={() =>
                  void filtrar({
                    tabla: undefined,
                    usuario: undefined,
                    desde: undefined,
                    hasta: undefined,
                  })
                }
                resultados={{ total: b?.total, uno: 'movimiento', varios: 'movimientos' }}
              />
            )}
            <span className="flex-1 max-md:hidden" />
            {b && (
              <span className="text-sm text-muted-foreground tabular-nums max-md:w-full max-md:pl-1">
                {b.total.toLocaleString('en-US')} {b.total === 1 ? 'movimiento' : 'movimientos'}
              </span>
            )}
          </div>
          {busqueda.registro ? (
            <p className="flex items-center gap-2 text-sm">
              <History className="size-4 text-muted-foreground" aria-hidden />
              <span className="min-w-0 flex-1 truncate">
                Todo el historial de{' '}
                <span className="font-medium">{b?.datos[0]?.registro ?? 'este registro'}</span>
              </span>
              <Button
                size="sm"
                variant="outline"
                className="h-7"
                onClick={() => filtrar({ registro: undefined, tabla: undefined })}
              >
                <X aria-hidden />
                Ver todo
              </Button>
            </p>
          ) : (
            <>
              <FiltrosPuestos grupos={grupos} alCambiar={alFiltrar} />
              <div className="hidden gap-2 md:grid md:grid-cols-2 xl:grid-cols-4">
                {grupos.map((g) =>
                  g.campo ? (
                    <label
                      key={g.clave}
                      className="flex items-center gap-2 text-sm text-muted-foreground"
                    >
                      {g.titulo}
                      {g.campo}
                    </label>
                  ) : (
                    <Seleccion
                      key={g.clave}
                      aria-label={g.titulo}
                      tamano="sm"
                      valor={g.elegidos[0] ?? ''}
                      alCambiar={(v) => alFiltrar(g.clave, v ? [v] : [])}
                      opciones={[
                        { valor: '', titulo: g.clave === 'tabla' ? 'Todos los datos' : 'Todos' },
                        ...g.opciones.map((o) => ({ valor: o.valor, titulo: o.etiqueta })),
                      ]}
                    />
                  ),
                )}
              </div>
            </>
          )}
        </div>

        <div className="min-h-0 flex-1 overflow-y-auto">
          {lista.isError ? (
            <p role="alert" className="p-6 text-sm text-muted-foreground">
              {ErrorApi.desde(lista.error).message}
            </p>
          ) : !b ? (
            <div className="flex flex-col gap-1 p-3">
              {Array.from({ length: 8 }, (_, i) => (
                <Skeleton key={i} className="h-12 w-full" />
              ))}
            </div>
          ) : b.datos.length === 0 ? (
            <p className="p-10 text-center text-sm text-muted-foreground">
              Ningún movimiento coincide.
            </p>
          ) : (
            <ul className="divide-y">
              {b.datos.map((m) => (
                <li key={m.id}>
                  <button
                    type="button"
                    aria-current={busqueda.m === m.id ? 'true' : undefined}
                    onClick={() => void abrir(m.id)}
                    className={cn(
                      'flex w-full items-start gap-3 px-3 py-2.5 text-left transition-colors',
                      busqueda.m === m.id ? 'bg-accent' : 'hover:bg-muted/60',
                    )}
                  >
                    <span className="min-w-0 flex-1">
                      <span className="block truncate text-sm">
                        <span className="text-muted-foreground">{m.tablaNombre}:</span>{' '}
                        <span className="font-medium">{m.registro}</span>
                      </span>
                      <span className="block truncate text-xs text-muted-foreground">
                        {[m.usuario, m.descripcion].filter(Boolean).join(' · ')}
                      </span>
                    </span>
                    <span className="flex shrink-0 flex-col items-end gap-0.5">
                      <Insignia m={m} />
                      <span className="text-[11px] text-muted-foreground tabular-nums">
                        {fechaHora(m.fecha)}
                      </span>
                    </span>
                  </button>
                </li>
              ))}
            </ul>
          )}
        </div>

        {b && b.ultimaPagina > 1 && (
          <footer className="flex items-center justify-end gap-1 border-t px-3 py-1.5 text-xs text-muted-foreground">
            <span className="tabular-nums">
              Página {b.pagina} de {b.ultimaPagina}
            </span>
            <Button
              variant="ghost"
              size="icon"
              className="size-7"
              aria-label="Página anterior"
              disabled={b.pagina <= 1}
              onClick={() => void irAPagina(b.pagina - 1)}
            >
              <ChevronLeft aria-hidden />
            </Button>
            <Button
              variant="ghost"
              size="icon"
              className="size-7"
              aria-label="Página siguiente"
              disabled={b.pagina >= b.ultimaPagina}
              onClick={() => void irAPagina(b.pagina + 1)}
            >
              <ChevronRight aria-hidden />
            </Button>
          </footer>
        )}
      </section>

      {ancha ? (
        <aside
          aria-label="Movimiento abierto"
          className="flex min-h-0 flex-col overflow-hidden rounded-xl border bg-card"
        >
          {panel ?? (
            <div className="flex flex-1 flex-col items-center justify-center gap-2 p-6 text-center">
              <History className="size-6 text-muted-foreground" aria-hidden />
              <p className="text-sm font-medium">Elige un movimiento</p>
              <p className="max-w-60 text-xs text-pretty text-muted-foreground">
                Aquí ves qué había antes y qué quedó después.
              </p>
            </div>
          )}
        </aside>
      ) : (
        <Sheet open={!!panel} onOpenChange={(a) => !a && void abrir(undefined)}>
          <SheetContent side="bottom" className="h-[80dvh] gap-0 rounded-t-2xl p-0">
            <SheetTitle className="sr-only">Movimiento</SheetTitle>
            <SheetDescription className="sr-only">Lo que cambió.</SheetDescription>
            {panel}
          </SheetContent>
        </Sheet>
      )}
    </div>
  )
}

function DetalleDelMovimiento({
  m,
  yaEsSuHistorial,
  verHistorial,
}: {
  m: Movimiento
  yaEsSuHistorial: boolean
  verHistorial: () => void
}) {
  const { puede } = useSesion()
  const { abrir } = useVistaRapida()
  const [restaurando, setRestaurando] = useState(false)
  const equipo = puede('inventario.equipos.ver-detalle') ? equipoDe(m) : null
  if (restaurando) return <VolverAVersion m={m} alCerrar={() => setRestaurando(false)} />
  return (
    <div className="flex min-h-0 flex-1 flex-col">
      <header className="flex items-start gap-3 border-b p-4 pr-14 lg:pr-4">
        <div className="min-w-0 flex-1">
          <h2 className="font-semibold break-words">{m.registro}</h2>
          <p className="text-sm text-muted-foreground">
            {m.tablaNombre} · {m.usuario} · {fechaHora(m.fecha)}
          </p>
        </div>
        <Insignia m={m} />
      </header>
      <div className="min-h-0 flex-1 overflow-y-auto p-4 text-sm">
        {m.restauracion && (
          <div className="mb-3 border-b pb-3">
            <p className="font-medium text-pretty">{m.descripcion}</p>
            <LoQueSeDeshizo restauracion={m.restauracion} />
          </div>
        )}
        {m.cambios.length === 0 ? (
          <p className="text-muted-foreground">{m.descripcion ?? 'Sin más detalle.'}</p>
        ) : (
          <dl className="divide-y">
            {m.cambios.map((c) => (
              <div key={c.campo} className="py-2 first:pt-0">
                <dt className="text-xs text-muted-foreground">{c.etiqueta}</dt>
                <dd className="flex flex-wrap items-center gap-x-2">
                  {c.oculto ? (
                    <span className="text-muted-foreground italic">
                      Cambió (el valor es secreto)
                    </span>
                  ) : (
                    <>
                      {c.antes?.trim() && (
                        <>
                          <del className="break-all text-muted-foreground">{c.antes}</del>
                          <ArrowRight
                            className="size-3.5 shrink-0 text-muted-foreground"
                            aria-label="ahora"
                          />
                        </>
                      )}
                      <span className="font-medium break-all">
                        {c.despues?.trim() ? c.despues : 'vacío'}
                      </span>
                    </>
                  )}
                </dd>
              </div>
            ))}
          </dl>
        )}
      </div>
      <footer className="flex flex-wrap gap-2 border-t p-3 empty:hidden">
        {(m.accion === 'EDITO' || m.accion === 'CREO') && (
          <Button size="sm" variant="outline" onClick={() => setRestaurando(true)}>
            <RotateCcw aria-hidden />
            Volver a como estaba
          </Button>
        )}
        {!yaEsSuHistorial && (
          <Button size="sm" variant="outline" onClick={verHistorial}>
            <History aria-hidden />
            Ver todo su historial
          </Button>
        )}
        {equipo && (
          <Button size="sm" variant="outline" onClick={() => void abrir('equipo', equipo)}>
            Ver el equipo
          </Button>
        )}
      </footer>
    </div>
  )
}
