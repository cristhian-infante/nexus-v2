import { useRef, useState } from 'react'
import { useQuery } from '@tanstack/react-query'
import { getRouteApi } from '@tanstack/react-router'
import { Laptop, Plus, ReceiptText, SearchX, Trash2, TriangleAlert } from 'lucide-react'
import { Encabezado } from '@/diseno/encabezado'
import { Button } from '@/components/ui/button'
import { Sheet, SheetContent, SheetDescription, SheetTitle } from '@/components/ui/sheet'
import { Skeleton } from '@/components/ui/skeleton'
import { Buscador } from '@/compartido/bandeja'
import { useConfirmar } from '@/compartido/confirmar'
import { PanelLateral } from '@/compartido/panel'
import { usePantallaAncha } from '@/compartido/pantalla'
import { cn } from '@/lib/utils'
import { dinero, filtrar } from '@/modulos/inventario/calidad/modelo'
import { api, ErrorApi } from '@/nucleo/api'
import { useTituloDePantalla } from '@/nucleo/camino'
import { fecha } from '@/nucleo/formato'
import { useSesion } from '@/nucleo/sesion'
import { CompletarProveedores } from './completar'
import { usePorCompletar } from './compra-de-equipos'
import { consultaDetalle, FichaDeCompra } from './ficha'
import { FormularioCompra } from './formulario'
import {
  API_COMPRAS,
  FILTROS,
  proveedoresDe,
  sinProveedor,
  type BusquedaCompras,
  type CompraEnLista,
  type FiltroCompra,
} from './modelo'
import { PapeleraDeCompras } from './papelera'
import { PorCompletar } from './por-completar'

const ruta = getRouteApi('/con-sesion/operaciones/compras')

type Panel =
  | { tipo: 'nueva' }
  | { tipo: 'editar'; id: number }
  | { tipo: 'completar'; id: number | null }
  | { tipo: 'equipos' }
  | { tipo: 'papelera' }

/** Operaciones › Compras: qué se compró o alquiló, a quién, con qué documento y con qué garantía */
export function Compras() {
  useTituloDePantalla('Compras')
  const busqueda = ruta.useSearch() as BusquedaCompras
  const navigate = ruta.useNavigate()
  const ancha = usePantallaAncha()
  const { puede } = useSesion()
  const buscador = useRef<HTMLInputElement>(null)
  const sinGuardar = useRef(false)
  const [panel, setPanel] = useState<Panel | null>(null)
  const [confirmar, dialogo] = useConfirmar()
  const lista = useQuery({
    queryKey: ['compras', 'lista'],
    queryFn: () => api.get<CompraEnLista[]>(`${API_COMPRAS}/todas`),
  })

  const porCompletar = usePorCompletar()
  const sinCompra = porCompletar.data ?? []
  const paraCompletar = sinCompra.filter((e) => e.desde).length

  const todas = lista.data ?? []
  const visibles = filtrar(
    busqueda.t ? todas.filter(FILTROS[busqueda.t].pasa) : todas,
    (c) => `${c.numeroDocumento} ${c.proveedor} ${c.equipos ?? ''}`,
    busqueda.q,
  )
  const pendientes = todas.filter(sinProveedor).length
  // En pantalla ancha se abre la primera; en el celular, primero la lista
  const abierta = busqueda.c
    ? todas.find((c) => c.id === busqueda.c)
    : ancha
      ? visibles[0]
      : undefined

  const cambiar = (cambios: Partial<BusquedaCompras>, reemplazar = false) =>
    void navigate({
      search: (p) => ({ ...p, ...cambios }),
      replace: reemplazar,
      resetScroll: false,
    })
  const abrir = (c: number | undefined) => cambiar({ c }, true)

  const mostrar = (nuevo: Panel | null) => {
    sinGuardar.current = false
    setPanel(nuevo)
  }
  /** Con una compra a medio escribir, un clic fuera del panel no la pierde sin preguntar */
  const cerrar = async () => {
    if (
      sinGuardar.current &&
      !(await confirmar({
        titulo: 'Cerrar sin guardar',
        mensaje: 'Lo que escribiste en esta compra se perderá.',
        textoConfirmar: 'Cerrar sin guardar',
        peligroso: true,
      }))
    ) {
      return
    }
    mostrar(null)
  }

  const ficha = abierta && (
    <FichaDeCompra
      key={abierta.id}
      compra={abierta}
      alEditar={() => mostrar({ tipo: 'editar', id: abierta.id })}
      alCompletar={() => mostrar({ tipo: 'completar', id: abierta.id })}
      alEliminar={() => abrir(undefined)}
    />
  )
  const formulario = {
    proveedores: proveedoresDe(todas),
    alCambiar: () => {
      sinGuardar.current = true
    },
    alTerminar: (id: number | null) => {
      if (id === null) {
        void cerrar()
        return
      }
      mostrar(null)
      // La guardada queda a la vista, aunque no pase el filtro que estaba puesto
      cambiar({ c: id }, true)
    },
  }

  return (
    <div className="grid gap-3 lg:h-[calc(100dvh-var(--alto-armazon))] lg:grid-cols-[minmax(20rem,26rem)_minmax(0,1fr)]">
      <Encabezado titulo="Compras">
        {puede('operaciones.compras.ver-papelera') && (
          <Button
            variant="ghost"
            size="icon"
            className="size-8"
            aria-label="Papelera"
            title="Papelera"
            onClick={() => mostrar({ tipo: 'papelera' })}
          >
            <Trash2 aria-hidden />
          </Button>
        )}
        {puede('operaciones.compras.crear') && (
          <Button size="sm" className="h-8" onClick={() => mostrar({ tipo: 'nueva' })}>
            <Plus aria-hidden />
            Compra
          </Button>
        )}
      </Encabezado>
      <section
        aria-label="Lista de compras"
        className="flex min-h-0 flex-col overflow-hidden rounded-xl border bg-card"
      >
        <div className="flex flex-col gap-2 border-b p-3">
          <div className="[&>*]:sm:w-full">
            <Buscador
              ref={buscador}
              etiqueta="Buscar compras"
              ejemplo="Documento, proveedor o equipo"
              valor={busqueda.q ?? ''}
              alCambiar={(q) => cambiar({ q: q || undefined, c: undefined }, true)}
            />
          </div>
          <nav aria-label="Filtros" className="flex flex-wrap gap-1">
            {([undefined, ...Object.keys(FILTROS)] as (FiltroCompra | undefined)[]).map((f) => (
              <button
                key={f ?? 'todas'}
                type="button"
                aria-current={busqueda.t === f ? 'page' : undefined}
                data-vacia={(f && lista.data && !todas.some(FILTROS[f].pasa)) || undefined}
                onClick={() => cambiar({ t: f, c: undefined })}
                className={cn(
                  'inline-flex items-center gap-1.5 rounded-md px-2.5 py-1 text-xs transition-colors',
                  busqueda.t === f
                    ? 'bg-accent font-medium text-accent-foreground'
                    : 'text-muted-foreground hover:bg-muted hover:text-foreground',
                )}
              >
                {f ? FILTROS[f].titulo : 'Todas'}
                {lista.data && (
                  <span className="tabular-nums opacity-80">
                    {f ? todas.filter(FILTROS[f].pasa).length : todas.length}
                  </span>
                )}
              </button>
            ))}
          </nav>
          {sinCompra.length > 0 && puede('operaciones.compras.crear') && (
            <div
              className={cn(
                'flex items-center gap-2 rounded-lg py-1 pr-1 pl-3 text-xs',
                paraCompletar
                  ? 'bg-amber-500/10 text-amber-900 dark:text-amber-200'
                  : 'bg-muted text-muted-foreground',
              )}
            >
              <Laptop className="size-3.5 shrink-0" aria-hidden />
              <span className="flex-1 text-pretty">
                {paraCompletar
                  ? `${paraCompletar} ${paraCompletar === 1 ? 'equipo nuevo' : 'equipos nuevos'} por completar`
                  : `${sinCompra.length} equipos anteriores sin compra`}
              </span>
              <Button
                variant="ghost"
                size="sm"
                className="h-7 text-xs"
                aria-label={
                  paraCompletar ? 'Completar los equipos nuevos' : 'Ver los equipos sin compra'
                }
                onClick={() => mostrar({ tipo: 'equipos' })}
              >
                {paraCompletar ? 'Completar' : 'Ver'}
              </Button>
            </div>
          )}
          {pendientes > 0 && puede('operaciones.compras.editar') && (
            <div className="flex items-center gap-2 rounded-lg bg-amber-500/10 py-1 pr-1 pl-3 text-xs text-amber-900 dark:text-amber-200">
              <TriangleAlert className="size-3.5 shrink-0" aria-hidden />
              <span className="flex-1 text-pretty">
                {pendientes} de {todas.length} no dicen el proveedor
              </span>
              <Button
                variant="ghost"
                size="sm"
                className="h-7 text-xs"
                onClick={() => mostrar({ tipo: 'completar', id: null })}
              >
                Completar
              </Button>
            </div>
          )}
        </div>

        <div className="relative min-h-0 flex-1 overflow-y-auto">
          {lista.isError ? (
            <p role="alert" className="p-6 text-sm text-muted-foreground">
              {ErrorApi.desde(lista.error).message}
            </p>
          ) : !lista.data ? (
            <div className="flex flex-col gap-1 p-3">
              {Array.from({ length: 8 }, (_, i) => (
                <Skeleton key={i} className="h-14 w-full" />
              ))}
            </div>
          ) : visibles.length === 0 ? (
            <div className="flex flex-col items-center gap-2 p-10 text-center">
              <SearchX className="size-6 text-muted-foreground" aria-hidden />
              <p className="text-sm text-muted-foreground">
                {todas.length ? 'Ninguna compra coincide.' : 'Todavía no hay compras.'}
              </p>
            </div>
          ) : (
            <ul className="divide-y">
              {visibles.map((c) => (
                <li key={c.id}>
                  <button
                    type="button"
                    aria-current={abierta === c ? 'true' : undefined}
                    onClick={() => abrir(c.id)}
                    className={cn(
                      'flex w-full items-start gap-3 px-3 py-2.5 text-left transition-colors',
                      abierta === c ? 'bg-accent' : 'hover:bg-muted/60',
                    )}
                  >
                    <span className="min-w-0 flex-1">
                      <span className="block truncate text-sm font-medium">
                        {c.numeroDocumento}
                      </span>
                      <span
                        className={cn(
                          'block truncate text-xs',
                          sinProveedor(c)
                            ? 'text-amber-800 dark:text-amber-300'
                            : 'text-muted-foreground',
                        )}
                      >
                        {sinProveedor(c) ? 'Sin proveedor' : c.proveedor}
                      </span>
                    </span>
                    <span className="shrink-0 text-right tabular-nums">
                      <span className="block text-sm">{dinero(c.total ?? 0, c.moneda)}</span>
                      <span className="block text-xs text-muted-foreground">
                        {fecha(c.fechaCompra)} · {c.items} {c.items === 1 ? 'equipo' : 'equipos'}
                      </span>
                    </span>
                  </button>
                </li>
              ))}
            </ul>
          )}
        </div>
      </section>

      {ancha ? (
        <section
          aria-label={abierta?.numeroDocumento ?? 'Compra'}
          className="flex min-h-0 flex-col overflow-hidden rounded-xl border bg-card"
        >
          {ficha ?? (
            <div className="flex flex-1 flex-col items-center justify-center gap-2 p-6 text-center">
              <ReceiptText className="size-6 text-muted-foreground" aria-hidden />
              <p className="text-sm text-muted-foreground">
                {lista.data && busqueda.c ? 'Esa compra ya no existe.' : 'Elige una compra.'}
              </p>
            </div>
          )}
        </section>
      ) : (
        <Sheet open={!!ficha} onOpenChange={(a) => !a && abrir(undefined)}>
          <SheetContent side="bottom" className="h-[88dvh] gap-0 rounded-t-2xl p-0">
            <SheetTitle className="sr-only">{abierta?.numeroDocumento ?? 'Compra'}</SheetTitle>
            <SheetDescription className="sr-only">
              Montos, documentos, garantía y equipos.
            </SheetDescription>
            {ficha}
          </SheetContent>
        </Sheet>
      )}

      <PanelLateral
        abierto={!!panel}
        alCerrar={() => void cerrar()}
        ancho={panel?.tipo === 'nueva' || panel?.tipo === 'editar' ? 'xl' : 'lg'}
      >
        {panel?.tipo === 'nueva' && <FormularioCompra compra={null} {...formulario} />}
        {panel?.tipo === 'editar' && <EditarCompra id={panel.id} {...formulario} />}
        {panel?.tipo === 'completar' && (
          <CompletarProveedores
            compras={todas}
            inicial={panel.id}
            alTerminar={() => mostrar(null)}
          />
        )}
        {panel?.tipo === 'equipos' && (
          <PorCompletar
            equipos={sinCompra}
            alCambiar={formulario.alCambiar}
            alTerminar={formulario.alTerminar}
          />
        )}
        {panel?.tipo === 'papelera' && <PapeleraDeCompras alTerminar={() => mostrar(null)} />}
      </PanelLateral>
      {dialogo}
    </div>
  )
}

function EditarCompra({
  id,
  ...formulario
}: { id: number } & Omit<React.ComponentProps<typeof FormularioCompra>, 'compra'>) {
  const { data, error } = useQuery(consultaDetalle(id))
  if (!data) {
    return (
      <div className="p-4 text-sm text-muted-foreground">
        <SheetTitle>Editar compra</SheetTitle>
        <p className="mt-2">{error ? ErrorApi.desde(error).message : 'Cargando…'}</p>
      </div>
    )
  }
  return <FormularioCompra compra={data} {...formulario} />
}
