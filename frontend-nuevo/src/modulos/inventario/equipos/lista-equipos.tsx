import { useEffect, useState } from 'react'
import { keepPreviousData, useQuery } from '@tanstack/react-query'
import { Link, getRouteApi } from '@tanstack/react-router'
import {
  AlertCircle,
  ArrowDown,
  ArrowUp,
  ChevronLeft,
  ChevronRight,
  ChevronsUpDown,
  Download,
  Plus,
  SearchX,
} from 'lucide-react'
import { CuadroDeEquipo } from '@/compartido/icono-equipo'
import { Encabezado } from '@/diseno/encabezado'
import { Button } from '@/components/ui/button'
import { InputGroup, InputGroupAddon, InputGroupInput } from '@/components/ui/input-group'
import { Skeleton } from '@/components/ui/skeleton'
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from '@/components/ui/table'
import { FiltroMultiple, type OpcionFiltro } from '@/compartido/filtro-multiple'
import { BotonDeFiltros, FiltrosPuestos, Pildora } from '@/compartido/filtros-movil'
import { verEntidad } from '@/compartido/vista-rapida'
import { api, ErrorApi, urlApi } from '@/nucleo/api'
import { useTituloDePantalla } from '@/nucleo/camino'
import type { Pagina } from '@/nucleo/pagina'
import { useSesion } from '@/nucleo/sesion'
import { cn } from '@/lib/utils'
import { QrCode, Search } from 'lucide-react'
import { useAbrirEscaner } from '@/compartido/abrir-escaner'
import { type BusquedaEquipos, type Filtro, elegidos, hayFiltros, parametrosApi } from './busqueda'
import { fecha } from '@/nucleo/formato'
import { AccionesDeFila } from './acciones-equipo'
import { BarraDeMarcados } from './acciones-en-lote'
import { EstadoDeEquipo } from './estado-equipo'
import { PanelDeRegistro } from './registro/registrar-equipos'
import {
  API_EQUIPOS,
  ESTADOS,
  OPCIONES_MODALIDAD,
  type EstadoEquipo,
  type FacetasEquipo,
  type FilaEquipo,
  type OpcionesEquipo,
  descripcion,
  textoMotivo,
} from './modelo'

const ruta = getRouteApi('/con-sesion/inventario/equipos')

/** Lista de equipos (docs/guia-nueva-version.md § 4): pulsar una fila abre su vista rápida sin salir de la lista. */
export function ListaEquipos() {
  useTituloDePantalla('Equipos')
  const { ver, registrar, ...busqueda } = ruta.useSearch() as BusquedaEquipos & { ver?: string }
  const navigate = ruta.useNavigate()
  const parametros = parametrosApi(busqueda)
  const { puede } = useSesion()
  const puedeRegistrar = puede('inventario.equipos.crear')

  const cambiar = (cambios: Partial<BusquedaEquipos>, reemplazar = false) =>
    navigate({
      search: (previo) => ({ ...previo, pagina: undefined, ...cambios }),
      replace: reemplazar,
    })

  const cambiarRegistro = (abierto: boolean) =>
    void navigate({ search: (previo) => ({ ...previo, registrar: abierto || undefined }) })

  const lista = useQuery({
    queryKey: ['equipos', 'lista', busqueda],
    queryFn: () =>
      api.get<Pagina<FilaEquipo>>(API_EQUIPOS, {
        ...parametros,
        pagina: busqueda.pagina,
        orden: busqueda.orden,
      }),
    placeholderData: keepPreviousData,
  })
  const facetas = useQuery({
    queryKey: ['equipos', 'facetas', parametros],
    queryFn: () => api.get<FacetasEquipo>(`${API_EQUIPOS}/facetas`, parametros),
    placeholderData: keepPreviousData,
  })
  const opciones = useQuery({
    queryKey: ['equipos', 'opciones'],
    queryFn: () => api.get<OpcionesEquipo>(`${API_EQUIPOS}/opciones`),
    staleTime: 5 * 60_000,
  })

  const conCantidad = (
    lista: { valor: string; etiqueta: string }[],
    faceta: keyof FacetasEquipo,
  ): OpcionFiltro[] =>
    lista.map((o) => ({
      ...o,
      cantidad: facetas.data ? (facetas.data[faceta][o.valor] ?? 0) : undefined,
    }))
  const deCatalogo = (catalogo: { id: number; nombre: string }[] | undefined) =>
    (catalogo ?? []).map((c) => ({ valor: String(c.id), etiqueta: c.nombre }))

  const filtros: { filtro: Filtro; titulo: string; opciones: OpcionFiltro[] }[] = [
    {
      filtro: 'tipo',
      titulo: 'Tipo',
      opciones: conCantidad(deCatalogo(opciones.data?.tiposActivo), 'tipos'),
    },
    {
      filtro: 'estado',
      titulo: 'Estado',
      opciones: conCantidad(
        (Object.keys(ESTADOS) as EstadoEquipo[]).map((e) => ({
          valor: e,
          etiqueta: ESTADOS[e].nombre,
        })),
        'estados',
      ),
    },
    {
      filtro: 'empresa',
      titulo: 'Empresa',
      opciones: conCantidad(deCatalogo(opciones.data?.empresas), 'empresas'),
    },
    {
      filtro: 'sede',
      titulo: 'Sede',
      opciones: conCantidad(deCatalogo(opciones.data?.sedes), 'sedes'),
    },
    {
      filtro: 'fabricante',
      titulo: 'Fabricante',
      opciones: conCantidad(deCatalogo(opciones.data?.fabricantes), 'fabricantes'),
    },
    {
      filtro: 'modelo',
      titulo: 'Modelo',
      opciones: conCantidad(deCatalogo(opciones.data?.modelos), 'modelos'),
    },
    {
      filtro: 'modalidad',
      titulo: 'Modalidad',
      opciones: conCantidad(OPCIONES_MODALIDAD, 'modalidades'),
    },
  ]

  // En el celular el estado va a la vista y los demás, en un panel
  const estados = elegidos(busqueda.estado)
  const grupos = filtros
    .filter(({ filtro }) => filtro !== 'estado')
    .map(({ filtro, ...f }) => ({ clave: filtro, ...f, elegidos: elegidos(busqueda[filtro]) }))
  const alFiltrar = (clave: string, valores: string[]) =>
    cambiar({ [clave]: valores.join(',') || undefined }, true)

  // Los marcados para las acciones en lote; se mantienen al cambiar de página
  const [marcados, setMarcados] = useState<Map<string, FilaEquipo>>(new Map())
  const alternar = (filas: FilaEquipo[], marcar: boolean) =>
    setMarcados((previos) => {
      const nuevos = new Map(previos)
      for (const f of filas) {
        if (marcar) {
          nuevos.set(f.etiqueta, f)
        } else {
          nuevos.delete(f.etiqueta)
        }
      }
      return nuevos
    })

  const exportar = new URLSearchParams(
    Object.entries(parametros).filter((p): p is [string, string] => !!p[1]),
  ).toString()
  const pagina = lista.data

  return (
    <div data-suelta-movil className="mx-auto flex w-full max-w-[120rem] flex-col gap-4">
      <Encabezado
        titulo="Equipos"
        detalle={
          pagina &&
          `${pagina.total.toLocaleString('es-PE')}${hayFiltros(busqueda) || busqueda.q ? ' coinciden' : ''}`
        }
      >
        <Button variant="outline" size="sm" data-solo-icono asChild>
          <a href={urlApi(`${API_EQUIPOS}/exportar${exportar ? `?${exportar}` : ''}`)} download>
            <Download aria-hidden />
            <span className="max-md:sr-only">Exportar a Excel</span>
          </a>
        </Button>
        {puedeRegistrar && (
          <Button size="sm" onClick={() => cambiarRegistro(true)}>
            <Plus aria-hidden />
            Registrar
            <span className="max-md:sr-only">equipos</span>
          </Button>
        )}
      </Encabezado>

      <div className="flex flex-wrap items-center gap-2">
        <BuscadorDeLista
          valor={busqueda.q ?? ''}
          alCambiar={(q) => cambiar({ q: q || undefined }, true)}
        />
        <BotonDeFiltros
          grupos={grupos}
          alCambiar={alFiltrar}
          alLimpiar={() =>
            cambiar(Object.fromEntries(grupos.map(({ clave }) => [clave, undefined])), true)
          }
          resultados={{ total: pagina?.total, uno: 'equipo', varios: 'equipos' }}
        />
        <div
          data-filtros
          role="group"
          aria-label="Estado"
          className="max-md:w-[calc(100%+1.5rem)] md:hidden"
        >
          <Pildora puesta={!estados.length} alPulsar={() => cambiar({ estado: undefined })}>
            Todos
          </Pildora>
          {filtros
            .find(({ filtro }) => filtro === 'estado')!
            .opciones.filter((o) => o.cantidad !== 0 || estados.includes(o.valor))
            .map((o) => (
              <Pildora
                key={o.valor}
                puesta={estados.includes(o.valor)}
                punto={ESTADOS[o.valor as EstadoEquipo].punto}
                cantidad={o.cantidad}
                alPulsar={() =>
                  cambiar({ estado: estados.includes(o.valor) ? undefined : o.valor })
                }
              >
                {o.etiqueta}
              </Pildora>
            ))}
        </div>
        <FiltrosPuestos grupos={grupos} alCambiar={alFiltrar} />
        <div className="hidden md:contents">
          {filtros.map(({ filtro, titulo, opciones }) => (
            <FiltroMultiple
              key={filtro}
              titulo={titulo}
              opciones={opciones}
              elegidos={elegidos(busqueda[filtro])}
              alCambiar={(valores) => cambiar({ [filtro]: valores.join(',') || undefined })}
            />
          ))}
          {hayFiltros(busqueda) && (
            <Button
              variant="ghost"
              size="sm"
              className="h-8"
              onClick={() =>
                cambiar(Object.fromEntries(filtros.map(({ filtro }) => [filtro, undefined])))
              }
            >
              Quitar filtros
            </Button>
          )}
        </div>
      </div>

      {lista.isError && !pagina ? (
        <ErrorDeLista error={lista.error} alReintentar={() => lista.refetch()} />
      ) : (
        <>
          <TablaEquipos
            filas={pagina?.datos}
            cargando={lista.isFetching}
            abierto={ver}
            orden={busqueda.orden}
            alOrdenar={(orden) => cambiar({ orden }, true)}
            marcados={marcados}
            alMarcar={alternar}
          />
          <ListaMovil filas={pagina?.datos} abierto={ver} />
          {pagina && pagina.total === 0 && (
            <SinResultados
              hayFiltros={hayFiltros(busqueda) || !!busqueda.q}
              alLimpiar={() => navigate({ search: {} })}
            />
          )}
          {pagina && pagina.ultimaPagina > 1 && (
            <Paginacion
              pagina={pagina.pagina}
              ultima={pagina.ultimaPagina}
              alIr={(p) =>
                navigate({ search: (previo) => ({ ...previo, pagina: p > 1 ? p : undefined }) })
              }
            />
          )}
          <BarraDeMarcados
            marcados={[...marcados.values()]}
            alQuitarMarcas={() => setMarcados(new Map())}
          />
        </>
      )}
      <PanelDeRegistro
        abierto={!!registrar && puedeRegistrar}
        alCerrar={() => cambiarRegistro(false)}
      />
    </div>
  )
}

/** Escribe y la lista se actualiza sola (sin llenar el historial: cada tecla reemplaza la dirección) */
function BuscadorDeLista({ valor, alCambiar }: { valor: string; alCambiar: (q: string) => void }) {
  const { puede } = useSesion()
  const abrirEscaner = useAbrirEscaner()
  const [texto, setTexto] = useState(valor)
  // Si la búsqueda cambia desde fuera (Volver, Quitar búsqueda), el cuadro la toma
  const [valorPrevio, setValorPrevio] = useState(valor)
  if (valor !== valorPrevio) {
    setValorPrevio(valor)
    setTexto(valor)
  }
  useEffect(() => {
    if (texto.trim() === valor) {
      return
    }
    const espera = setTimeout(() => alCambiar(texto.trim()), 300)
    return () => clearTimeout(espera)
  }, [texto]) // eslint-disable-line react-hooks/exhaustive-deps

  return (
    <InputGroup className="h-8 max-md:w-auto max-md:min-w-0 max-md:flex-1 md:w-72">
      <InputGroupAddon>
        <Search aria-hidden />
      </InputGroupAddon>
      <InputGroupInput
        type="search"
        className="text-ellipsis"
        aria-label="Buscar equipos"
        placeholder="Etiqueta, serie, persona o DNI"
        value={texto}
        onChange={(e) => setTexto(e.target.value)}
      />
      {abrirEscaner && puede('inventario.equipos.ver-detalle') && (
        <InputGroupAddon align="inline-end" className="md:hidden">
          <button
            type="button"
            aria-label="Escanear un equipo"
            onClick={abrirEscaner}
            className="grid size-10 place-items-center rounded-full text-primary outline-none focus-visible:ring-2 focus-visible:ring-ring active:bg-accent"
          >
            <QrCode className="size-5.5" aria-hidden />
          </button>
        </InputGroupAddon>
      )}
    </InputGroup>
  )
}

const COLUMNAS: { clave: string; titulo: string }[] = [
  { clave: 'etiqueta', titulo: 'Equipo' },
  { clave: 'descripcion', titulo: 'Descripción' },
  { clave: 'asignado', titulo: 'Asignado a' },
  { clave: 'ubicacion', titulo: 'Ubicación' },
  { clave: 'estado', titulo: 'Estado' },
]

/** El enlace que abre la vista rápida del equipo: es un enlace real (se puede abrir en otra pestaña) */
function EnlaceEquipo({ etiqueta, className }: { etiqueta: string; className?: string }) {
  return (
    <Link
      to="."
      search={(previo) => ({ ...previo, ver: verEntidad('equipo', etiqueta) })}
      state={(previo) => ({ ...previo, vistaAbiertaAqui: true })}
      className={cn(
        'font-medium text-primary underline-offset-4 hover:underline focus-visible:outline-2 focus-visible:outline-ring',
        className,
      )}
    >
      {etiqueta}
    </Link>
  )
}

function TablaEquipos({
  filas,
  cargando,
  abierto,
  orden,
  alOrdenar,
  marcados,
  alMarcar,
}: {
  filas: FilaEquipo[] | undefined
  cargando: boolean
  abierto: string | undefined
  orden: string | undefined
  alOrdenar: (orden: string | undefined) => void
  marcados: Map<string, FilaEquipo>
  alMarcar: (filas: FilaEquipo[], marcar: boolean) => void
}) {
  const todos = !!filas?.length && filas.every((f) => marcados.has(f.etiqueta))
  const ordenarPor = (clave: string) =>
    alOrdenar(orden === clave ? `-${clave}` : orden === `-${clave}` ? undefined : clave)

  return (
    <div className="-mx-5 hidden overflow-hidden border-y md:block">
      <Table className={cn('transition-opacity', cargando && filas && 'opacity-60')}>
        <TableHeader>
          <TableRow className="hover:bg-transparent">
            <TableHead className="w-10 pr-0">
              <input
                type="checkbox"
                className="size-4 align-middle accent-primary"
                aria-label="Marcar todos los de esta página"
                checked={todos}
                disabled={!filas?.length}
                onChange={(evento) => filas && alMarcar(filas, evento.target.checked)}
              />
            </TableHead>
            {COLUMNAS.map(({ clave, titulo }) => {
              const icono =
                orden === clave ? ArrowUp : orden === `-${clave}` ? ArrowDown : ChevronsUpDown
              const Icono = icono
              return (
                <TableHead
                  key={clave}
                  aria-sort={
                    orden === clave ? 'ascending' : orden === `-${clave}` ? 'descending' : 'none'
                  }
                >
                  <button
                    type="button"
                    onClick={() => ordenarPor(clave)}
                    className="-mx-1 inline-flex items-center gap-1 rounded px-1 py-1 hover:text-foreground focus-visible:outline-2 focus-visible:outline-ring"
                  >
                    {titulo}
                    <Icono
                      className={cn('size-3.5', icono === ChevronsUpDown && 'opacity-40')}
                      aria-hidden
                    />
                  </button>
                </TableHead>
              )
            })}
            <TableHead className="w-10 pl-0">
              <span className="sr-only">Acciones</span>
            </TableHead>
          </TableRow>
        </TableHeader>
        <TableBody>
          {!filas
            ? Array.from({ length: 8 }, (_, i) => (
                <TableRow key={i}>
                  <TableCell />
                  {COLUMNAS.map((c) => (
                    <TableCell key={c.clave}>
                      <Skeleton className="h-4 w-24" />
                      <Skeleton className="mt-1.5 h-3 w-16" />
                    </TableCell>
                  ))}
                  <TableCell />
                </TableRow>
              ))
            : filas.map((e) => (
                <FilaDeEquipo
                  key={e.id}
                  equipo={e}
                  abierto={abierto === verEntidad('equipo', e.etiqueta)}
                  marcado={marcados.has(e.etiqueta)}
                  alMarcar={(marcar) => alMarcar([e], marcar)}
                />
              ))}
        </TableBody>
      </Table>
    </div>
  )
}

function FilaDeEquipo({
  equipo: e,
  abierto,
  marcado,
  alMarcar,
}: {
  equipo: FilaEquipo
  abierto: boolean
  marcado: boolean
  alMarcar: (marcar: boolean) => void
}) {
  return (
    <TableRow
      data-state={abierto || marcado ? 'selected' : undefined}
      className="group cursor-pointer"
      // La fila entera abre la vista rápida; el enlace de la etiqueta es el mismo destino para el teclado.
      // Un clic dentro de un panel o menú abierto desde la fila (Reservar, Asignar…) también llega aquí, porque
      // React lo hace subir por los portales: solo cuenta lo que de verdad está dentro de la fila.
      onClick={(evento) => {
        const destino = evento.target as HTMLElement
        if (
          evento.currentTarget.contains(destino) &&
          !destino.closest('a,button,input,[role=menu]')
        ) {
          ;(evento.currentTarget.querySelector('a') as HTMLAnchorElement | null)?.click()
        }
      }}
    >
      <TableCell className="w-10 pr-0 align-top">
        <input
          type="checkbox"
          className="mt-0.5 size-4 accent-primary"
          aria-label={`Marcar ${e.etiqueta}`}
          checked={marcado}
          onChange={(evento) => alMarcar(evento.target.checked)}
        />
      </TableCell>
      <TableCell className="align-top">
        <div className="flex items-center gap-3">
          <CuadroDeEquipo tipo={e.tipoActivo} />
          <div>
            <EnlaceEquipo etiqueta={e.etiqueta} />
            <div className="text-xs text-muted-foreground">
              {e.numeroSerie ? `SN ${e.numeroSerie}` : 'Sin serie'}
            </div>
          </div>
        </div>
      </TableCell>
      <TableCell className="align-top">
        <div className="max-w-64 truncate">{descripcion(e)}</div>
        <div className="flex items-center gap-1.5 text-xs text-muted-foreground">
          {e.tipoActivo}
          {e.alquilado && <Etiquetita>Alquilado</Etiquetita>}
          {e.enGarantia && <Etiquetita>En garantía</Etiquetita>}
        </div>
      </TableCell>
      <TableCell className="align-top">
        {e.asignadoA ? (
          <>
            <div className="max-w-52 truncate">{e.asignadoA}</div>
            <div className="text-xs text-muted-foreground tabular-nums">
              {e.asignadoDni ? `DNI ${e.asignadoDni} · ` : ''}desde {fecha(e.asignadoDesde)}
            </div>
          </>
        ) : e.reserva ? (
          <>
            <div className="max-w-52 truncate text-violet-700 dark:text-violet-300">
              Para {e.reserva.persona ?? '—'}
            </div>
            <div className="text-xs text-muted-foreground tabular-nums">
              {e.reserva.paraQue}
              {e.reserva.hasta ? ` · hasta ${fecha(e.reserva.hasta)}` : ''}
            </div>
            {e.reserva.vencida && (
              <div className="text-xs font-medium text-amber-700 dark:text-amber-400">
                Reserva vencida
              </div>
            )}
          </>
        ) : (
          <span className="text-muted-foreground">—</span>
        )}
      </TableCell>
      <TableCell className="align-top">
        <div className="max-w-52 truncate">
          {[e.sede, e.ubicacion].filter(Boolean).join(' · ') || '—'}
        </div>
        <div className="text-xs text-muted-foreground">{e.empresa}</div>
      </TableCell>
      <TableCell className="align-top">
        <EstadoDeEquipo estado={e.estado} motivo={textoMotivo(e.motivoEstado)} />
      </TableCell>
      <TableCell className="w-10 pl-0 align-top">
        <AccionesDeFila fila={e} />
      </TableCell>
    </TableRow>
  )
}

const Etiquetita = ({ children }: { children: React.ReactNode }) => (
  <span className="rounded border px-1 text-[10px] leading-4 text-muted-foreground">
    {children}
  </span>
)

/** En el celular, cada equipo es una tarjeta (la tabla no entra) */
function ListaMovil({
  filas,
  abierto,
}: {
  filas: FilaEquipo[] | undefined
  abierto: string | undefined
}) {
  if (!filas) {
    return (
      <div className="flex flex-col gap-2 md:hidden">
        {Array.from({ length: 5 }, (_, i) => (
          <Skeleton key={i} className="h-22 rounded-[1.125rem]" />
        ))}
      </div>
    )
  }
  return (
    <ul className="flex flex-col gap-2.5 md:hidden">
      {filas.map((e) => (
        <li key={e.id} className="relative">
          <Link
            to="."
            search={(previo) => ({ ...previo, ver: verEntidad('equipo', e.etiqueta) })}
            state={(previo) => ({ ...previo, vistaAbiertaAqui: true })}
            className={cn(
              'flex items-center gap-3 rounded-[1.125rem] border bg-card p-3.5 pr-12 transition-transform active:scale-[0.985]',
              abierto === verEntidad('equipo', e.etiqueta) && 'bg-muted',
            )}
          >
            <CuadroDeEquipo tipo={e.tipoActivo} />
            <span className="flex min-w-0 flex-1 flex-col gap-1">
              <span className="flex items-center justify-between gap-2">
                <span className="font-medium text-primary">{e.etiqueta}</span>
                <EstadoDeEquipo estado={e.estado} />
              </span>
              <span className="truncate text-sm">{descripcion(e)}</span>
              <span className="truncate text-xs text-muted-foreground">
                {e.asignadoA ??
                  (e.reserva
                    ? `Para ${e.reserva.persona ?? '—'}`
                    : [e.sede, e.empresa].filter(Boolean).join(' · '))}
              </span>
            </span>
          </Link>
          <AccionesDeFila fila={e} className="absolute top-2 right-2" />
        </li>
      ))}
    </ul>
  )
}

function SinResultados({ hayFiltros, alLimpiar }: { hayFiltros: boolean; alLimpiar: () => void }) {
  return (
    <div className="grid place-items-center gap-2 rounded-lg border border-dashed p-10 text-center">
      <SearchX className="size-7 text-muted-foreground" aria-hidden />
      <p className="font-medium">
        {hayFiltros ? 'Ningún equipo coincide' : 'Todavía no hay equipos'}
      </p>
      {hayFiltros && (
        <>
          <p className="text-sm text-muted-foreground">
            Prueba con otra búsqueda o quitando un filtro.
          </p>
          <Button variant="outline" size="sm" onClick={alLimpiar}>
            Quitar búsqueda y filtros
          </Button>
        </>
      )}
    </div>
  )
}

function ErrorDeLista({ error, alReintentar }: { error: unknown; alReintentar: () => void }) {
  return (
    <div
      className="grid place-items-center gap-2 rounded-lg border border-dashed p-10 text-center"
      role="alert"
    >
      <AlertCircle className="size-7 text-destructive" aria-hidden />
      <p className="font-medium">No se pudo cargar la lista de equipos</p>
      <p className="text-sm text-muted-foreground">{ErrorApi.desde(error).message}</p>
      <Button variant="outline" size="sm" onClick={alReintentar}>
        Reintentar
      </Button>
    </div>
  )
}

function Paginacion({
  pagina,
  ultima,
  alIr,
}: {
  pagina: number
  ultima: number
  alIr: (p: number) => void
}) {
  return (
    <nav className="flex items-center justify-end gap-2 text-sm" aria-label="Páginas">
      <span className="text-muted-foreground tabular-nums">
        Página {pagina} de {ultima}
      </span>
      <Button
        variant="outline"
        size="icon-sm"
        disabled={pagina <= 1}
        onClick={() => alIr(pagina - 1)}
        aria-label="Página anterior"
      >
        <ChevronLeft />
      </Button>
      <Button
        variant="outline"
        size="icon-sm"
        disabled={pagina >= ultima}
        onClick={() => alIr(pagina + 1)}
        aria-label="Página siguiente"
      >
        <ChevronRight />
      </Button>
    </nav>
  )
}
