import { useRef, useState } from 'react'
import { useQuery } from '@tanstack/react-query'
import { getRouteApi } from '@tanstack/react-router'
import { ChevronLeft, ChevronRight, Download, Plus, SearchX, Smartphone } from 'lucide-react'
import { BotonDeFiltros, FiltrosPuestos } from '@/compartido/filtros-movil'
import { Encabezado } from '@/diseno/encabezado'
import { Button } from '@/components/ui/button'
import { Sheet, SheetContent, SheetDescription, SheetTitle } from '@/components/ui/sheet'
import { Skeleton } from '@/components/ui/skeleton'
import { Buscador } from '@/compartido/bandeja'
import { PanelLateral } from '@/compartido/panel'
import { usePantallaAncha } from '@/compartido/pantalla'
import { Seleccion } from '@/compartido/seleccion'
import { cn } from '@/lib/utils'
import { api, ErrorApi, urlApi } from '@/nucleo/api'
import { fecha } from '@/nucleo/formato'
import type { Pagina } from '@/nucleo/pagina'
import { useTituloDePantalla } from '@/nucleo/camino'
import { useSesion } from '@/nucleo/sesion'
import { EditarLinea } from './acciones'
import { DetalleDeLinea, InsigniaLinea, LogoOperador } from './detalle'
import {
  API_LINEAS,
  dinero,
  ESTADOS_LINEA,
  gastoTotal,
  numeroLegible,
  type BusquedaLineas,
  type EstadoLinea,
  type Linea,
  type OpcionesLineas,
  type ResumenLineas,
} from './modelo'

const ruta = getRouteApi('/con-sesion/inventario/lineas')

/** Inventario › Líneas móviles: la lista por estado con la línea abierta al lado, y lo que se paga al mes */
export function BandejaLineas() {
  const busqueda = ruta.useSearch() as BusquedaLineas
  const navigate = ruta.useNavigate()
  const ancha = usePantallaAncha()
  const { puede } = useSesion()
  const buscador = useRef<HTMLInputElement>(null)
  const [creando, setCreando] = useState(false)
  const pagina = busqueda.pagina ?? 1

  const filtros: Record<string, string> = {}
  if (busqueda.q) filtros.busqueda = busqueda.q
  if (busqueda.estado) filtros.estado = busqueda.estado
  if (busqueda.operador) filtros.operadorId = String(busqueda.operador)
  if (busqueda.plan) filtros.planId = String(busqueda.plan)
  if (busqueda.empresa) filtros.empresaId = String(busqueda.empresa)
  if (busqueda.contrato) filtros.contratoId = String(busqueda.contrato)

  const lista = useQuery({
    queryKey: ['lineas', 'lista', filtros, pagina],
    queryFn: () => api.get<Pagina<Linea>>(API_LINEAS, { ...filtros, pagina: String(pagina) }),
    placeholderData: (previo) => previo,
  })
  useTituloDePantalla('Líneas móviles')
  const resumen = useQuery({
    queryKey: ['lineas', 'resumen', filtros],
    queryFn: () => api.get<ResumenLineas>(`${API_LINEAS}/resumen`, filtros),
    placeholderData: (previo) => previo,
  })
  const opciones = useQuery({
    queryKey: ['lineas', 'opciones'],
    queryFn: () => api.get<OpcionesLineas>(`${API_LINEAS}/opciones`),
  })

  const filtrar = (cambios: Partial<BusquedaLineas>, reemplazar = false) =>
    navigate({
      search: (p) => ({ ...p, ...cambios, pagina: undefined }),
      replace: reemplazar,
    })
  const irAPagina = (p: number) =>
    navigate({ search: (previo) => ({ ...previo, pagina: p > 1 ? p : undefined }) })
  const abrir = (l: number | undefined) =>
    navigate({ search: (p) => ({ ...p, l }), replace: true, resetScroll: false })

  /** Al cambiar de operador se quitan el plan y el contrato que son de otro */
  const elegirOperador = (operador: number | undefined) => {
    const deOtro = (lista: { id: number; operadorId: number }[] | undefined, id?: number) =>
      !!operador && lista?.find((x) => x.id === id)?.operadorId !== operador
    void filtrar({
      operador,
      ...(deOtro(opciones.data?.planes, busqueda.plan) ? { plan: undefined } : {}),
      ...(deOtro(opciones.data?.contratos, busqueda.contrato) ? { contrato: undefined } : {}),
    })
  }
  const delOperador = (x: { operadorId: number }) =>
    !busqueda.operador || x.operadorId === busqueda.operador

  const elegido = (id: number | undefined) => (id ? [String(id)] : [])
  const grupos = [
    {
      clave: 'operador',
      titulo: 'Operador',
      todos: 'Todos los operadores',
      opciones: (opciones.data?.operadores ?? []).map((o) => ({
        valor: String(o.id),
        etiqueta: o.nombre,
      })),
      elegidos: elegido(busqueda.operador),
    },
    {
      clave: 'plan',
      titulo: 'Plan',
      todos: 'Todos los planes',
      opciones: (opciones.data?.planes ?? []).filter(delOperador).map((p) => ({
        valor: String(p.id),
        etiqueta: busqueda.operador ? p.nombre : `${p.operador} · ${p.nombre}`,
      })),
      elegidos: elegido(busqueda.plan),
    },
    {
      clave: 'empresa',
      titulo: 'Empresa',
      todos: 'Todas las empresas',
      opciones: (opciones.data?.empresas ?? []).map((e) => ({
        valor: String(e.id),
        etiqueta: e.nombre,
      })),
      elegidos: elegido(busqueda.empresa),
    },
    {
      clave: 'contrato',
      titulo: 'Contrato',
      todos: 'Todos los contratos',
      opciones: (opciones.data?.contratos ?? []).filter(delOperador).map((c) => ({
        valor: String(c.id),
        etiqueta: c.codigo,
      })),
      elegidos: elegido(busqueda.contrato),
    },
  ]
  // De cada uno se elige uno solo: el último
  const alFiltrar = (clave: string, valores: string[]) => {
    const id = Number(valores.at(-1)) || undefined
    if (clave === 'operador') elegirOperador(id)
    else void filtrar({ [clave]: id })
  }

  const b = lista.data
  const conFiltros = Object.keys(filtros).length > 0
  const panel = busqueda.l ? (
    <DetalleDeLinea key={busqueda.l} id={busqueda.l} alCerrar={() => abrir(undefined)} />
  ) : null
  // Suspendidas y de baja solo si hay (o si es el filtro puesto)
  const estados = (Object.keys(ESTADOS_LINEA) as EstadoLinea[]).filter(
    (e) =>
      !['SUSPENDIDA', 'BAJA'].includes(e) ||
      busqueda.estado === e ||
      (resumen.data?.porEstado[e] ?? 0) > 0,
  )

  return (
    <div className="flex flex-col gap-3 lg:h-[calc(100dvh-var(--alto-armazon))]">
      <Encabezado titulo="Líneas móviles">
        <Button asChild variant="outline" size="sm" className="h-8">
          <a
            download
            href={urlApi(
              `${API_LINEAS}/exportar${conFiltros ? `?${new URLSearchParams(filtros)}` : ''}`,
            )}
          >
            <Download aria-hidden />
            Excel
          </a>
        </Button>
        {puede('inventario.lineas.crear') && (
          <Button size="sm" className="h-8" onClick={() => setCreando(true)}>
            <Plus aria-hidden />
            Nueva línea
          </Button>
        )}
      </Encabezado>
      {resumen.data && (resumen.data.gasto.length > 0 || conFiltros) && (
        <dl
          aria-label="Gasto mensual"
          className="flex flex-wrap gap-x-8 gap-y-2 rounded-xl border bg-card px-4 py-2.5"
        >
          {(resumen.data.gasto.length
            ? gastoTotal(resumen.data.gasto)
            : [{ moneda: 'PEN', monto: 0 }]
          ).map((g) => (
            <div key={g.moneda} className="max-md:w-full">
              <dt className="text-xs text-muted-foreground">
                {conFiltros ? 'Al mes por lo filtrado' : 'Se paga al mes'}
              </dt>
              <dd className="font-semibold tabular-nums">{dinero(g.monto, g.moneda)}</dd>
            </div>
          ))}
          {resumen.data.gasto.map((g) => (
            <div key={`${g.operadorId}-${g.moneda}`}>
              <dt className="text-xs text-muted-foreground">
                {g.operador} · {g.lineas} {g.lineas === 1 ? 'línea' : 'líneas'}
              </dt>
              <dd className="tabular-nums">{dinero(g.monto, g.moneda)}</dd>
            </div>
          ))}
        </dl>
      )}

      <div className="grid min-h-0 flex-1 gap-3 lg:grid-cols-[minmax(0,1fr)_minmax(22rem,28rem)]">
        <section
          aria-label="Lista de líneas"
          className="flex min-h-0 flex-col overflow-hidden rounded-xl border bg-card"
        >
          <div className="flex flex-col gap-2 border-b p-3">
            <div className="flex flex-wrap items-center gap-2">
              <Buscador
                ref={buscador}
                etiqueta="Buscar líneas"
                ejemplo="Número, persona o equipo"
                valor={busqueda.q ?? ''}
                alCambiar={(q) => filtrar({ q: q || undefined }, true)}
                className="min-w-0 max-md:flex-1"
              />
              <BotonDeFiltros
                grupos={grupos}
                alCambiar={alFiltrar}
                alLimpiar={() =>
                  void filtrar({
                    operador: undefined,
                    plan: undefined,
                    empresa: undefined,
                    contrato: undefined,
                  })
                }
                resultados={{ total: b?.total, uno: 'línea', varios: 'líneas' }}
              />
            </div>
            <nav aria-label="Estados" className="flex flex-wrap gap-1">
              {[undefined, ...estados].map((e) => (
                <button
                  key={e ?? 'todas'}
                  type="button"
                  aria-current={busqueda.estado === e ? 'page' : undefined}
                  data-vacia={(e && resumen.data && !resumen.data.porEstado[e]) || undefined}
                  onClick={() => filtrar({ estado: e })}
                  className={cn(
                    'inline-flex items-center gap-1.5 rounded-md px-3 py-1 text-sm transition-colors',
                    busqueda.estado === e
                      ? 'bg-accent font-medium text-accent-foreground'
                      : 'text-muted-foreground hover:bg-muted hover:text-foreground',
                  )}
                >
                  {e ? ESTADOS_LINEA[e].plural : 'Todas'}
                  {resumen.data && (
                    <span className="text-xs tabular-nums opacity-80">
                      {e ? (resumen.data.porEstado[e] ?? 0) : resumen.data.total}
                    </span>
                  )}
                </button>
              ))}
            </nav>
            <FiltrosPuestos grupos={grupos} alCambiar={alFiltrar} />
            <div className="hidden gap-2 md:grid md:grid-cols-2 xl:grid-cols-4">
              {grupos.map((g) => (
                <Seleccion
                  key={g.clave}
                  aria-label={g.titulo}
                  tamano="sm"
                  valor={g.elegidos[0] ?? ''}
                  alCambiar={(v) => alFiltrar(g.clave, v ? [v] : [])}
                  opciones={[
                    { valor: '', titulo: g.todos },
                    ...g.opciones.map((o) => ({ valor: o.valor, titulo: o.etiqueta })),
                  ]}
                />
              ))}
            </div>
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
              <div className="flex flex-col items-center gap-2 p-10 text-center">
                <SearchX className="size-6 text-muted-foreground" aria-hidden />
                <p className="text-sm text-muted-foreground">
                  {conFiltros ? 'Ninguna línea coincide.' : 'Todavía no hay líneas.'}
                </p>
              </div>
            ) : (
              <ul className="divide-y">
                {b.datos.map((l) => (
                  <li key={l.id}>
                    <button
                      type="button"
                      aria-current={busqueda.l === l.id ? 'true' : undefined}
                      onClick={() => void abrir(l.id)}
                      className={cn(
                        'flex w-full items-center gap-3 px-3 py-2.5 text-left transition-colors',
                        busqueda.l === l.id ? 'bg-accent' : 'hover:bg-muted/60',
                      )}
                    >
                      <LogoOperador linea={l} />
                      <span className="min-w-0 flex-1">
                        <span className="block text-sm font-medium tabular-nums">
                          {numeroLegible(l.numero)}
                        </span>
                        <span className="block truncate text-xs text-muted-foreground">
                          {l.reserva
                            ? `Para ${l.reserva.persona}${l.reserva.hasta ? ` · hasta ${fecha(l.reserva.hasta)}` : ''}`
                            : [l.persona ?? l.empresa, l.equipo].filter(Boolean).join(' · ')}
                        </span>
                      </span>
                      <span className="hidden max-w-40 text-right text-xs text-muted-foreground sm:block">
                        <span className="block truncate">{l.plan}</span>
                        <span className="tabular-nums">{dinero(l.cargo, l.moneda)}</span>
                      </span>
                      <InsigniaLinea linea={l} />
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
            aria-label="Línea abierta"
            className="flex min-h-0 flex-col overflow-hidden rounded-xl border bg-card"
          >
            {panel ?? (
              <div className="flex flex-1 flex-col items-center justify-center gap-2 p-6 text-center">
                <span className="grid size-10 place-items-center rounded-full bg-muted text-muted-foreground">
                  <Smartphone className="size-5" aria-hidden />
                </span>
                <p className="text-sm font-medium">Elige una línea</p>
                <p className="max-w-60 text-xs text-pretty text-muted-foreground">
                  Se abre aquí con su contrato y su historial, para asignarla, reservarla o
                  devolverla.
                </p>
              </div>
            )}
          </aside>
        ) : (
          <Sheet open={!!panel} onOpenChange={(a) => !a && void abrir(undefined)}>
            <SheetContent side="bottom" className="h-[88dvh] gap-0 rounded-t-2xl p-0">
              <SheetTitle className="sr-only">Línea</SheetTitle>
              <SheetDescription className="sr-only">Sus datos y su historial.</SheetDescription>
              {panel}
            </SheetContent>
          </Sheet>
        )}
      </div>

      <PanelLateral abierto={creando} alCerrar={() => setCreando(false)}>
        <EditarLinea
          linea={null}
          alTerminar={() => setCreando(false)}
          alCrear={(id) => void abrir(id)}
        />
      </PanelLateral>
    </div>
  )
}
