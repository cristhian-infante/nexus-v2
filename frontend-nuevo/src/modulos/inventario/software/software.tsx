import { useRef, useState } from 'react'
import { useQuery } from '@tanstack/react-query'
import { getRouteApi } from '@tanstack/react-router'
import { AppWindow, Plus, SearchX, Trash2, TriangleAlert } from 'lucide-react'
import { Encabezado } from '@/diseno/encabezado'
import { Button } from '@/components/ui/button'
import { Sheet, SheetContent, SheetDescription, SheetTitle } from '@/components/ui/sheet'
import { Skeleton } from '@/components/ui/skeleton'
import { Buscador } from '@/compartido/bandeja'
import { hoyLocal } from '@/compartido/formulario'
import { PanelLateral } from '@/compartido/panel'
import { usePantallaAncha } from '@/compartido/pantalla'
import { cn } from '@/lib/utils'
import { filtrar } from '@/modulos/inventario/calidad/modelo'
import { api, ErrorApi } from '@/nucleo/api'
import { useTituloDePantalla } from '@/nucleo/camino'
import { useSesion } from '@/nucleo/sesion'
import { FichaDePrograma } from './ficha'
import { FormularioPrograma, UnirRepetidos } from './formularios'
import {
  API_PROGRAMAS,
  diasEntre,
  FILTROS,
  leFaltan,
  parecenRepetidos,
  porVencer,
  textoVence,
  type BusquedaSoftware,
  type FiltroPrograma,
  type Programa,
} from './modelo'
import { PapeleraDeSoftware, PERMISOS_PAPELERA } from './papelera'
import { IconoDePrograma, Marca } from './piezas'

const ruta = getRouteApi('/con-sesion/software/licencias')

/** Inventario › Software y licencias: cada programa con sus equipos y, al lado, sus licencias */
export function SoftwareYLicencias() {
  useTituloDePantalla('Software y licencias')
  const busqueda = ruta.useSearch() as BusquedaSoftware
  const navigate = ruta.useNavigate()
  const ancha = usePantallaAncha()
  const { puede } = useSesion()
  const buscador = useRef<HTMLInputElement>(null)
  const [panel, setPanel] = useState<'nuevo' | 'repetidos' | 'papelera' | null>(null)
  const lista = useQuery({
    queryKey: ['software', 'lista'],
    queryFn: () => api.get<Programa[]>(API_PROGRAMAS),
  })

  const hoy = hoyLocal()
  const todos = lista.data ?? []
  const filtros = (Object.keys(FILTROS) as FiltroPrograma[]).filter(
    (f) => !FILTROS[f].deLicencias || puede('inventario.licencias.ver'),
  )
  const visibles = filtrar(
    busqueda.t ? todos.filter((p) => FILTROS[busqueda.t!].pasa(p, hoy)) : todos,
    (p) => `${p.ficha.nombreMostrar} ${p.ficha.fabricante ?? ''}`,
    busqueda.q,
  )
  const puedeUnir = (p: Programa) =>
    puede(`inventario.${p.slug}.editar`) && puede(`inventario.${p.slug}.eliminar`)
  const repetidos = parecenRepetidos(todos.filter(puedeUnir))
  // En pantalla ancha se abre el primero; en el celular, primero la lista
  const abierto = busqueda.p
    ? todos.find((p) => p.ficha.id === busqueda.p)
    : ancha
      ? visibles[0]
      : undefined

  const cambiar = (cambios: Partial<BusquedaSoftware>, reemplazar = false) =>
    void navigate({
      search: (p) => ({ ...p, ...cambios }),
      replace: reemplazar,
      resetScroll: false,
    })
  const abrir = (p: number | undefined) => cambiar({ p }, true)
  const cerrar = () => setPanel(null)

  const ficha = abierto && (
    <FichaDePrograma
      key={abierto.ficha.id}
      programa={abierto}
      programas={todos}
      alCambiar={abrir}
    />
  )

  return (
    <div className="grid gap-3 lg:h-[calc(100dvh-var(--alto-armazon))] lg:grid-cols-[minmax(20rem,26rem)_minmax(0,1fr)]">
      <Encabezado titulo="Software y licencias">
        {puede(PERMISOS_PAPELERA) && (
          <Button
            variant="ghost"
            size="icon"
            className="size-8"
            aria-label="Papelera"
            title="Papelera"
            onClick={() => setPanel('papelera')}
          >
            <Trash2 aria-hidden />
          </Button>
        )}
        {puede(['inventario.aplicaciones.crear', 'inventario.sistemas-operativos.crear']) && (
          <Button size="sm" className="h-8" onClick={() => setPanel('nuevo')}>
            <Plus aria-hidden />
            Programa
          </Button>
        )}
      </Encabezado>
      <section
        aria-label="Lista de programas"
        className="flex min-h-0 flex-col overflow-hidden rounded-xl border bg-card"
      >
        <div className="flex flex-col gap-2 border-b p-3">
          <div className="[&>*]:sm:w-full">
            <Buscador
              ref={buscador}
              etiqueta="Buscar programas"
              ejemplo="Buscar programa"
              valor={busqueda.q ?? ''}
              alCambiar={(q) => cambiar({ q: q || undefined, p: undefined }, true)}
            />
          </div>
          <nav aria-label="Filtros" className="flex flex-wrap gap-1">
            {[undefined, ...filtros].map((f) => (
              <button
                key={f ?? 'todos'}
                type="button"
                aria-current={busqueda.t === f ? 'page' : undefined}
                data-vacia={
                  (f && lista.data && !todos.some((p) => FILTROS[f].pasa(p, hoy))) || undefined
                }
                onClick={() => cambiar({ t: f, p: undefined })}
                className={cn(
                  'inline-flex items-center gap-1.5 rounded-md px-2.5 py-1 text-xs transition-colors',
                  busqueda.t === f
                    ? 'bg-accent font-medium text-accent-foreground'
                    : 'text-muted-foreground hover:bg-muted hover:text-foreground',
                )}
              >
                {f ? FILTROS[f].titulo : 'Todos'}
                {lista.data && (
                  <span className="tabular-nums opacity-80">
                    {f ? todos.filter((p) => FILTROS[f].pasa(p, hoy)).length : todos.length}
                  </span>
                )}
              </button>
            ))}
          </nav>
          {repetidos.length > 0 && (
            <div className="flex items-center gap-2 rounded-lg bg-amber-500/10 py-1 pr-1 pl-3 text-xs text-amber-900 dark:text-amber-200">
              <TriangleAlert className="size-3.5 shrink-0" aria-hidden />
              <span className="flex-1 text-pretty">
                {repetidos.length === 1
                  ? '1 nombre parece repetido'
                  : `${repetidos.length} nombres parecen repetidos`}
              </span>
              <Button
                variant="ghost"
                size="sm"
                className="h-7 text-xs"
                onClick={() => setPanel('repetidos')}
              >
                Revisar
              </Button>
            </div>
          )}
        </div>

        <div className="min-h-0 flex-1 overflow-y-auto">
          {lista.isError ? (
            <p role="alert" className="p-6 text-sm text-muted-foreground">
              {ErrorApi.desde(lista.error).message}
            </p>
          ) : !lista.data ? (
            <div className="flex flex-col gap-1 p-3">
              {Array.from({ length: 8 }, (_, i) => (
                <Skeleton key={i} className="h-12 w-full" />
              ))}
            </div>
          ) : visibles.length === 0 ? (
            <div className="flex flex-col items-center gap-2 p-10 text-center">
              <SearchX className="size-6 text-muted-foreground" aria-hidden />
              <p className="text-sm text-muted-foreground">
                {todos.length ? 'Ningún programa coincide.' : 'Todavía no hay programas.'}
              </p>
            </div>
          ) : (
            <ul className="divide-y">
              {visibles.map((p) => (
                <li key={p.ficha.id}>
                  <button
                    type="button"
                    aria-current={abierto === p ? 'true' : undefined}
                    onClick={() => abrir(p.ficha.id)}
                    className={cn(
                      'flex w-full items-center gap-3 px-3 py-2.5 text-left transition-colors',
                      abierto === p ? 'bg-accent' : 'hover:bg-muted/60',
                    )}
                  >
                    <IconoDePrograma programa={p} />
                    <span className="min-w-0 flex-1">
                      <span className="block truncate text-sm font-medium">
                        {p.ficha.nombreMostrar}
                      </span>
                      <span className="block text-xs text-muted-foreground tabular-nums">
                        {p.ficha.instalaciones} {p.ficha.instalaciones === 1 ? 'equipo' : 'equipos'}
                      </span>
                    </span>
                    <Situacion programa={p} hoy={hoy} />
                  </button>
                </li>
              ))}
            </ul>
          )}
        </div>
      </section>

      {ancha ? (
        <section
          aria-label={abierto?.ficha.nombreMostrar ?? 'Programa'}
          className="flex min-h-0 flex-col overflow-hidden rounded-xl border bg-card"
        >
          {ficha ?? (
            <div className="flex flex-1 flex-col items-center justify-center gap-2 p-6 text-center">
              <AppWindow className="size-6 text-muted-foreground" aria-hidden />
              <p className="text-sm text-muted-foreground">
                {lista.data && busqueda.p ? 'Ese programa ya no existe.' : 'Elige un programa.'}
              </p>
            </div>
          )}
        </section>
      ) : (
        <Sheet open={!!ficha} onOpenChange={(a) => !a && abrir(undefined)}>
          <SheetContent side="bottom" className="h-[88dvh] gap-0 rounded-t-2xl p-0">
            <SheetTitle className="sr-only">
              {abierto?.ficha.nombreMostrar ?? 'Programa'}
            </SheetTitle>
            <SheetDescription className="sr-only">Sus licencias y sus equipos.</SheetDescription>
            {ficha}
          </SheetContent>
        </Sheet>
      )}

      <PanelLateral abierto={!!panel} alCerrar={cerrar} ancho={panel === 'repetidos' ? 'md' : 'lg'}>
        {panel === 'nuevo' && (
          <FormularioPrograma programa={null} alTerminar={cerrar} alCrear={abrir} />
        )}
        {panel === 'repetidos' && (
          <UnirRepetidos pares={repetidos} alTerminar={cerrar} alUnir={abrir} />
        )}
        {panel === 'papelera' && <PapeleraDeSoftware alTerminar={cerrar} />}
      </PanelLateral>
    </div>
  )
}

/** Lo que pide atención de sus licencias, en una palabra */
function Situacion({ programa, hoy }: { programa: Programa; hoy: string }) {
  const faltan = leFaltan(programa)
  if (!programa.ficha.estado) return <Marca tono="neutro">Desactivado</Marca>
  if (faltan > 0) return <Marca tono="mal">{faltan === 1 ? 'Falta 1' : `Faltan ${faltan}`}</Marca>
  if (porVencer(programa, hoy)) {
    const dias = diasEntre(hoy, programa.vence!)
    return <Marca tono={dias < 0 ? 'mal' : 'pronto'}>{textoVence(dias)}</Marca>
  }
  if (programa.ficha.licencias > 0) return <Marca tono="bien">Con licencia</Marca>
  return null
}
