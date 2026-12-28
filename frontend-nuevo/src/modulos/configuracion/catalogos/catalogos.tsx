import { Fragment, useRef, useState } from 'react'
import { useQuery, useQueryClient } from '@tanstack/react-query'
import { getRouteApi, Link } from '@tanstack/react-router'
import {
  ArchiveRestore,
  Building2,
  ClipboardList,
  Headset,
  ImageOff,
  ImageUp,
  Laptop,
  PenLine,
  Smartphone,
  ChevronLeft,
  ChevronRight,
  ExternalLink,
  FolderOpen,
  Plus,
  Power,
  SearchX,
  Trash2,
} from 'lucide-react'
import { toast } from 'sonner'
import { Encabezado } from '@/diseno/encabezado'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import {
  Select,
  SelectContent,
  SelectGroup,
  SelectItem,
  SelectLabel,
  SelectTrigger,
  SelectValue,
} from '@/components/ui/select'
import { Sheet, SheetContent, SheetDescription, SheetTitle } from '@/components/ui/sheet'
import { Skeleton } from '@/components/ui/skeleton'
import { Switch } from '@/components/ui/switch'
import { Textarea } from '@/components/ui/textarea'
import { FotoAmpliable } from '@/compartido/foto-ampliable'
import { Seleccion } from '@/compartido/seleccion'
import { Buscador } from '@/compartido/bandeja'
import { useConfirmar } from '@/compartido/confirmar'
import { useDeshacer } from '@/compartido/deshacer'
import { Campo } from '@/compartido/panel'
import { usePantallaAncha } from '@/compartido/pantalla'
import { tipoDelModulo } from '@/modulos/configuracion/papelera/modelo'
import { api, ErrorApi, urlApi } from '@/nucleo/api'
import { useTituloDePantalla } from '@/nucleo/camino'
import { fechaHora } from '@/nucleo/formato'
import type { Pagina } from '@/nucleo/pagina'
import { useSesion } from '@/nucleo/sesion'
import { cn } from '@/lib/utils'
import {
  catalogoDe,
  catalogosVisibles,
  rutaDeImagen,
  type ImagenCatalogo,
  opcionesDe,
  type BusquedaCatalogos,
  type Catalogo,
  type CampoCatalogo,
  type Fila,
} from './definiciones'
import { FirmasDeTi } from './firmas'
import { PersonasYUsuarios } from './personas'
import { QuienAtiendeSolicitudes } from './soporte/atienden'
import { CategoriasDeTickets } from './soporte/categorias'
import { useCatalogosDeSoporte } from './soporte/datos'
import { huecosDelReparto } from './soporte/modelo'
import { OpcionesDeSolicitud } from './soporte/opciones'
import { AccesoRemoto } from './soporte/remoto'
import { RepartoDeTickets } from './soporte/reparto'
import { RespuestasRapidas } from './soporte/respuestas'
import { TiemposDeAtencion } from './soporte/tiempos'
import { nombreApp } from '@/nucleo/marca'

const ruta = getRouteApi('/con-sesion/configuracion/catalogos')

interface FilaPapelera {
  id: number
  nombre: string
  eliminadoEn: string
  eliminadoPor: string | null
}

/**
 * Administración › Catálogos: empresas, sedes, personas, tipos, fabricantes, modelos, operadores, planes, contratos,
 * firmas de TI y los de Soporte y Solicitudes en una sola pantalla. A la izquierda el catálogo, al centro su lista y a la derecha el que se edita.
 */
export function Catalogos() {
  useTituloDePantalla('Catálogos')
  const busqueda = ruta.useSearch() as BusquedaCatalogos
  const navigate = ruta.useNavigate()
  const { puede } = useSesion()
  const visibles = catalogosVisibles(puede)
  const catalogo = catalogoDe(busqueda.c) ?? visibles[0] ?? null

  // El punto del menú: hay tickets que se quedan sin asignar
  const soporte = useCatalogosDeSoporte(visibles.some((c) => c.clave === 'reparto'))
  const avisaReparto = !!soporte.data && huecosDelReparto(soporte.data).length > 0

  const elegir = (clave: string) =>
    navigate({ search: { c: clave as BusquedaCatalogos['c'] }, replace: true })

  if (!catalogo) {
    return <p className="p-6 text-sm text-muted-foreground">No tienes catálogos para ver.</p>
  }

  return (
    <div className="grid gap-3 lg:h-[calc(100dvh-var(--alto-armazon))] lg:grid-cols-[11rem_minmax(0,1fr)]">
      <nav
        aria-label="Catálogos"
        className="hidden min-h-0 flex-col overflow-y-auto rounded-xl border bg-card py-2 lg:flex"
      >
        {GRUPOS.map(({ titulo, icono: Icono }) => {
          const delGrupo = visibles.filter((c) => c.grupo === titulo)
          if (delGrupo.length === 0) return null
          return (
            <div
              key={titulo}
              role="group"
              aria-label={titulo}
              className="flex flex-col border-t px-2 pt-2.5 pb-2 first:border-t-0 first:pt-1"
            >
              <span className="flex items-center gap-1.5 px-1 pb-1.5 text-xs font-semibold text-foreground">
                <Icono className="size-3.5 text-muted-foreground" aria-hidden />
                {titulo}
              </span>
              <div className="ml-[0.6rem] flex flex-col gap-0.5 border-l pl-2">
                {delGrupo.map((c) => (
                  <button
                    key={c.clave}
                    type="button"
                    aria-current={c.clave === catalogo.clave ? 'page' : undefined}
                    onClick={() => elegir(c.clave)}
                    className={cn(
                      'flex items-center gap-1.5 rounded-md px-2 py-1.5 text-left text-sm transition-colors',
                      c.clave === catalogo.clave
                        ? 'bg-accent font-medium text-accent-foreground'
                        : 'text-muted-foreground hover:bg-muted hover:text-foreground',
                    )}
                  >
                    {c.titulo}
                    {c.clave === 'reparto' && avisaReparto && (
                      <span
                        role="img"
                        aria-label="Hay tickets que nadie recibe"
                        title="Hay tickets que nadie recibe"
                        className="size-2 shrink-0 rounded-full bg-amber-500"
                      />
                    )}
                  </button>
                ))}
              </div>
            </div>
          )
        })}
      </nav>

      <div className="flex min-h-0 flex-col gap-3">
        <div className="lg:hidden">
          <Select value={catalogo.clave} onValueChange={elegir}>
            <SelectTrigger className="w-full" aria-label="Catálogo">
              <SelectValue />
            </SelectTrigger>
            <SelectContent>
              {GRUPOS.map(({ titulo: grupo }) =>
                visibles.some((c) => c.grupo === grupo) ? (
                  <SelectGroup key={grupo}>
                    <SelectLabel>{grupo}</SelectLabel>
                    {visibles
                      .filter((c) => c.grupo === grupo)
                      .map((c) => (
                        <SelectItem key={c.clave} value={c.clave}>
                          {c.titulo}
                        </SelectItem>
                      ))}
                  </SelectGroup>
                ) : null,
              )}
            </SelectContent>
          </Select>
        </div>
        {PROPIAS[catalogo.clave] ? (
          <Fragment key={catalogo.clave}>{PROPIAS[catalogo.clave]}</Fragment>
        ) : catalogo.clave === 'personas' ? (
          <PersonasYUsuarios key={catalogo.clave} catalogo={catalogo} />
        ) : catalogo.especial ? (
          <FirmasDeTi key={catalogo.clave} catalogo={catalogo} />
        ) : (
          <PantallaCatalogo key={catalogo.clave} catalogo={catalogo} />
        )}
      </div>
    </div>
  )
}

/** Los que no siguen la lista y el formulario de siempre */
const PROPIAS: Partial<Record<Catalogo['clave'], React.ReactNode>> = {
  reportar: <CategoriasDeTickets />,
  reparto: <RepartoDeTickets />,
  tiempos: <TiemposDeAtencion />,
  respuestas: <RespuestasRapidas />,
  remoto: <AccesoRemoto />,
  pedidos: <OpcionesDeSolicitud />,
  atienden: <QuienAtiendeSolicitudes />,
}

const GRUPOS = [
  { titulo: 'Organización', icono: Building2 },
  { titulo: 'Equipos', icono: Laptop },
  { titulo: 'Líneas', icono: Smartphone },
  { titulo: 'Firmas', icono: PenLine },
  { titulo: 'Soporte', icono: Headset },
  { titulo: 'Solicitudes', icono: ClipboardList },
] as const

/** La lista de un catálogo (o su papelera) con el panel del elegido */
function PantallaCatalogo({ catalogo }: { catalogo: Catalogo }) {
  const busqueda = ruta.useSearch() as BusquedaCatalogos
  const navigate = ruta.useNavigate()
  const ancha = usePantallaAncha()
  const { puede } = useSesion()
  const buscador = useRef<HTMLInputElement>(null)
  const enPapelera = !!busqueda.papelera && catalogo.papelera
  const pagina = busqueda.pagina ?? 1

  const lista = useQuery({
    queryKey: ['catalogos', catalogo.clave, 'lista', busqueda.q ?? '', pagina],
    queryFn: () =>
      api.get<Pagina<Fila>>(catalogo.api, { busqueda: busqueda.q, pagina: String(pagina) }),
    enabled: !enPapelera,
    placeholderData: (previo) => previo,
  })
  const papelera = useQuery({
    queryKey: ['catalogos', catalogo.clave, 'papelera', busqueda.q ?? '', pagina],
    queryFn: () =>
      api.get<Pagina<FilaPapelera>>(`${catalogo.api}/papelera`, {
        busqueda: busqueda.q,
        pagina: String(pagina),
      }),
    enabled: enPapelera,
  })
  const enPapeleraTotal = useQuery({
    queryKey: ['catalogos', catalogo.clave, 'papelera', 'total'],
    queryFn: () => api.get<{ total: number }>(`${catalogo.api}/papelera/total`),
    enabled: catalogo.papelera && puede(`${catalogo.permisos}.ver-papelera`),
  })

  const cambiar = (cambios: Partial<BusquedaCatalogos>, reemplazar = false) =>
    navigate({ search: (p) => ({ ...p, ...cambios }), replace: reemplazar })
  const abrir = (id: BusquedaCatalogos['id']) =>
    navigate({ search: (p) => ({ ...p, id }), replace: true, resetScroll: false })

  const b = enPapelera ? papelera.data : lista.data
  const error = enPapelera ? papelera.error : lista.error
  const abierta =
    busqueda.id === 'nuevo' ? null : (lista.data?.datos.find((f) => f.id === busqueda.id) ?? null)
  const hayPanel = !enPapelera && (busqueda.id === 'nuevo' || !!abierta)

  const panel = hayPanel ? (
    <PanelCatalogo
      key={`${catalogo.clave}-${busqueda.id}`}
      catalogo={catalogo}
      fila={abierta}
      alCerrar={() => abrir(undefined)}
      alCrear={(id) => abrir(id ?? undefined)}
    />
  ) : null

  const genero = catalogo.femenino ? 'a' : 'o'

  return (
    <div className="grid min-h-0 flex-1 gap-3 lg:grid-cols-[minmax(0,1fr)_minmax(22rem,28rem)]">
      <Encabezado titulo={catalogo.titulo} detalle={b && b.total.toLocaleString('es-PE')}>
        {!enPapelera && puede(`${catalogo.permisos}.crear`) && (
          <Button size="sm" className="h-8" onClick={() => abrir('nuevo')}>
            <Plus aria-hidden />
            Nuev{genero} {catalogo.singular}
          </Button>
        )}
      </Encabezado>
      <section
        aria-label={`Lista de ${catalogo.titulo.toLowerCase()}`}
        className="flex min-h-0 flex-col overflow-hidden rounded-xl border bg-card"
      >
        <div className="flex flex-col gap-2 border-b p-3">
          <div className="flex flex-wrap items-center gap-2">
            <Buscador
              ref={buscador}
              etiqueta={`Buscar ${catalogo.titulo.toLowerCase()}`}
              ejemplo="Nombre"
              valor={busqueda.q ?? ''}
              alCambiar={(q) => cambiar({ q: q || undefined, pagina: undefined }, true)}
            />
          </div>
          {catalogo.papelera && puede(`${catalogo.permisos}.ver-papelera`) && (
            <nav aria-label="Vistas" className="flex gap-1">
              {[
                { papelera: false, titulo: 'En uso', cuenta: null },
                { papelera: true, titulo: 'Papelera', cuenta: enPapeleraTotal.data?.total },
              ].map((v) => (
                <button
                  key={v.titulo}
                  type="button"
                  aria-current={enPapelera === v.papelera ? 'page' : undefined}
                  onClick={() =>
                    cambiar({ papelera: v.papelera || undefined, pagina: undefined, id: undefined })
                  }
                  className={cn(
                    'inline-flex items-center gap-1.5 rounded-md px-3 py-1 text-sm transition-colors',
                    enPapelera === v.papelera
                      ? 'bg-accent font-medium text-accent-foreground'
                      : 'text-muted-foreground hover:bg-muted hover:text-foreground',
                  )}
                >
                  {v.titulo}
                  {v.cuenta != null && v.cuenta > 0 && (
                    <span className="text-xs tabular-nums opacity-80">{v.cuenta}</span>
                  )}
                </button>
              ))}
            </nav>
          )}
        </div>

        <div className="min-h-0 flex-1 overflow-y-auto">
          {error ? (
            <p className="p-6 text-sm text-muted-foreground" role="alert">
              {ErrorApi.desde(error).message}
            </p>
          ) : !b ? (
            <div className="flex flex-col gap-1 p-3">
              {Array.from({ length: 8 }, (_, i) => (
                <Skeleton key={i} className="h-12 w-full" />
              ))}
            </div>
          ) : b.datos.length === 0 ? (
            <div className="grid place-items-center p-10 text-center">
              <div className="flex flex-col items-center gap-2">
                <SearchX className="size-6 text-muted-foreground" aria-hidden />
                <p className="text-sm text-muted-foreground">
                  {busqueda.q
                    ? 'Nada coincide con la búsqueda.'
                    : enPapelera
                      ? 'La papelera está vacía.'
                      : `Aún no hay ${catalogo.titulo.toLowerCase()}.`}
                </p>
              </div>
            </div>
          ) : enPapelera ? (
            <ListaPapelera catalogo={catalogo} filas={b.datos as FilaPapelera[]} />
          ) : (
            <ul>
              {(b.datos as Fila[]).map((f) => {
                const uso = catalogo.uso?.(f)
                const detalle = catalogo.detalle?.(f)
                return (
                  <li key={f.id} className="border-t first:border-t-0">
                    <button
                      type="button"
                      aria-current={busqueda.id === f.id ? 'true' : undefined}
                      onClick={() => abrir(f.id)}
                      className={cn(
                        'flex w-full items-center gap-3 px-3 py-2.5 text-left transition-colors',
                        busqueda.id === f.id ? 'bg-accent' : 'hover:bg-muted/60',
                      )}
                    >
                      {catalogo.imagen && (
                        <Miniatura imagen={catalogo.imagen} fila={f} nombre={catalogo.nombre(f)} />
                      )}
                      <span className="min-w-0 flex-1">
                        <span
                          className={cn(
                            'block truncate text-sm font-medium',
                            f.estado === false && 'text-muted-foreground',
                          )}
                        >
                          {catalogo.nombre(f)}
                        </span>
                        {detalle && (
                          <span className="block truncate text-xs text-muted-foreground">
                            {detalle}
                          </span>
                        )}
                      </span>
                      {uso && (
                        <span className="hidden shrink-0 text-xs text-muted-foreground tabular-nums sm:block">
                          {uso.texto}
                        </span>
                      )}
                      {f.estado === false && (
                        <span className="shrink-0 rounded-full bg-muted px-2 py-0.5 text-[11px] font-medium text-muted-foreground">
                          Inactiv{genero}
                        </span>
                      )}
                    </button>
                  </li>
                )
              })}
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

      {ancha ? (
        <aside
          aria-label={`${catalogo.singular} abiert${genero}`}
          className="flex min-h-0 flex-col overflow-hidden rounded-xl border bg-card"
        >
          {panel ?? (
            <div className="grid flex-1 place-items-center p-6 text-center">
              <div className="flex flex-col items-center gap-2">
                <span className="grid size-10 place-items-center rounded-full bg-muted text-muted-foreground">
                  <FolderOpen className="size-5" aria-hidden />
                </span>
                <p className="text-sm font-medium">
                  {enPapelera
                    ? 'Papelera'
                    : `Elige un${catalogo.femenino ? 'a' : ''} ${catalogo.singular}`}
                </p>
                <p className="max-w-56 text-xs text-pretty text-muted-foreground">
                  {enPapelera
                    ? 'Lo que se restaura vuelve a la lista con sus datos.'
                    : 'Se abre aquí para corregir sus datos, desactivarl' +
                      genero +
                      ' o eliminarl' +
                      genero +
                      '.'}
                </p>
              </div>
            </div>
          )}
        </aside>
      ) : (
        <Sheet open={!!panel} onOpenChange={(a) => !a && abrir(undefined)}>
          <SheetContent side="bottom" className="h-[88dvh] gap-0 rounded-t-2xl p-0">
            <SheetTitle className="sr-only">{catalogo.singular}</SheetTitle>
            <SheetDescription className="sr-only">Sus datos.</SheetDescription>
            {panel}
          </SheetContent>
        </Sheet>
      )}
    </div>
  )
}

/** Lo que está en la papelera: se restaura o se elimina para siempre */
function ListaPapelera({ catalogo, filas }: { catalogo: Catalogo; filas: FilaPapelera[] }) {
  const queryClient = useQueryClient()
  const { puede } = useSesion()
  const [confirmar, dialogo] = useConfirmar()
  const recargar = () => queryClient.invalidateQueries({ queryKey: ['catalogos', catalogo.clave] })
  const nombre = (f: FilaPapelera) => f.nombre

  const restaurar = async (f: FilaPapelera) => {
    try {
      await api.patch(`${catalogo.api}/${f.id}/restaurar`)
      toast.success(`${nombre(f)} restaurad${catalogo.femenino ? 'a' : 'o'}.`)
      void recargar()
    } catch (e) {
      toast.error(ErrorApi.desde(e).message)
    }
  }
  const eliminar = async (f: FilaPapelera) => {
    const si = await confirmar({
      titulo: `Eliminar ${nombre(f)} para siempre`,
      mensaje: 'Ya no se podrá restaurar.',
      textoConfirmar: 'Eliminar para siempre',
      peligroso: true,
    })
    if (!si) return
    try {
      await api.delete(`${catalogo.api}/${f.id}/definitivo`)
      toast.success(`${nombre(f)} eliminad${catalogo.femenino ? 'a' : 'o'} para siempre.`)
      void recargar()
    } catch (e) {
      toast.error(ErrorApi.desde(e).message)
    }
  }

  return (
    <>
      <ul>
        {filas.map((f) => (
          <li key={f.id} className="flex items-center gap-3 border-t px-3 py-2.5 first:border-t-0">
            <span className="min-w-0 flex-1">
              <span className="block truncate text-sm font-medium">{nombre(f)}</span>
              <span className="block truncate text-xs text-muted-foreground">
                Eliminad{catalogo.femenino ? 'a' : 'o'} {fechaHora(f.eliminadoEn)}
                {f.eliminadoPor && ` por ${f.eliminadoPor}`}
              </span>
            </span>
            {puede(`${catalogo.permisos}.restaurar`) && (
              <Button variant="outline" size="sm" onClick={() => void restaurar(f)}>
                <ArchiveRestore aria-hidden />
                Restaurar
              </Button>
            )}
            {puede(`${catalogo.permisos}.eliminar-definitivo`) && (
              <Button
                variant="ghost"
                size="icon"
                className="size-8 text-destructive"
                aria-label={`Eliminar ${nombre(f)} para siempre`}
                onClick={() => void eliminar(f)}
              >
                <Trash2 aria-hidden />
              </Button>
            )}
          </li>
        ))}
      </ul>
      {dialogo}
    </>
  )
}

/** Crear o editar: los campos del catálogo, guardar, activar o desactivar y eliminar */
export function PanelCatalogo({
  catalogo,
  fila,
  alCerrar,
  alCrear,
  extra,
}: {
  catalogo: Catalogo
  fila: Fila | null
  alCerrar: () => void
  alCrear: (id: number | null) => void
  /** Algo más bajo los campos (el usuario de la persona) */
  extra?: React.ReactNode
}) {
  const cargados = useQuery({
    queryKey: ['catalogos', catalogo.clave, 'valores', fila?.id],
    queryFn: () => api.get<Record<string, unknown>>(`${catalogo.api}/${fila!.id}`),
    enabled: !!fila && !!catalogo.cargarValores,
  })

  if (fila && catalogo.cargarValores) {
    if (cargados.isError) {
      return (
        <p className="p-6 text-sm text-muted-foreground" role="alert">
          {ErrorApi.desde(cargados.error).message}
        </p>
      )
    }
    if (!cargados.data) {
      return (
        <div className="flex flex-col gap-3 p-4">
          <Skeleton className="h-6 w-2/3" />
          <Skeleton className="h-40 w-full" />
        </div>
      )
    }
  }

  return (
    <FormularioCatalogo
      catalogo={catalogo}
      fila={fila}
      iniciales={catalogo.valores(
        fila && catalogo.cargarValores ? { ...fila, ...cargados.data } : fila,
      )}
      alCerrar={alCerrar}
      alCrear={alCrear}
      extra={extra}
    />
  )
}

function FormularioCatalogo({
  catalogo,
  fila,
  iniciales,
  alCerrar,
  alCrear,
  extra,
}: {
  catalogo: Catalogo
  fila: Fila | null
  iniciales: Record<string, unknown>
  alCerrar: () => void
  alCrear: (id: number | null) => void
  extra?: React.ReactNode
}) {
  const queryClient = useQueryClient()
  const { puede } = useSesion()
  const deshacer = useDeshacer()
  const tipoEliminado = tipoDelModulo(catalogo.permisos)
  const [confirmar, dialogo] = useConfirmar()
  const [valores, setValores] = useState(iniciales)
  const [errores, setErrores] = useState<Record<string, string>>({})
  const [guardando, setGuardando] = useState(false)
  const genero = catalogo.femenino ? 'a' : 'o'
  const nombre = fila ? catalogo.nombre(fila) : `Nuev${genero} ${catalogo.singular}`
  const uso = fila ? catalogo.uso?.(fila) : null
  const enUso = !!uso && uso.cantidad > 0
  const puedeGuardar = puede(`${catalogo.permisos}.${fila ? 'editar' : 'crear'}`)

  const recargar = () => queryClient.invalidateQueries({ queryKey: ['catalogos', catalogo.clave] })

  const guardar = async () => {
    setGuardando(true)
    setErrores({})
    const cuerpo = catalogo.datos ? catalogo.datos(valores) : valores
    try {
      if (fila) {
        await api.put(`${catalogo.api}/${fila.id}`, cuerpo)
        toast.success(`${nombre} guardad${genero}.`)
        void recargar()
      } else {
        const r = await api.post<{ id?: number } | undefined>(catalogo.api, cuerpo)
        toast.success(
          `${catalogo.singular[0].toUpperCase()}${catalogo.singular.slice(1)} cread${genero}.`,
        )
        await recargar()
        alCrear(r?.id ?? null)
      }
    } catch (e) {
      const error = ErrorApi.desde(e)
      setErrores(error.errores ?? {})
      toast.error(error.message)
    } finally {
      setGuardando(false)
    }
  }

  const cambiarEstado = async () => {
    if (!fila) return
    try {
      if (catalogo.estadoFijo) {
        await api.put(`${catalogo.api}/${fila.id}/estado`, { activo: fila.estado === false })
      } else {
        await api.patch(`${catalogo.api}/${fila.id}/estado`)
      }
      toast.success(`${nombre} ${fila.estado ? `desactivad${genero}` : `activad${genero}`}.`)
      void recargar()
    } catch (e) {
      toast.error(ErrorApi.desde(e).message)
    }
  }

  const eliminar = async () => {
    if (!fila) return
    const si = await confirmar({
      titulo: `Eliminar ${nombre}`,
      mensaje: tipoEliminado
        ? `Va a la papelera, de donde se puede restaurar. Solo se puede si nada l${genero} usa.`
        : `Se elimina para siempre. Solo se puede si nada l${genero} usa.`,
      textoConfirmar: 'Eliminar',
      peligroso: true,
    })
    if (!si) return
    try {
      await api.delete(`${catalogo.api}/${fila.id}`)
      toast.success(`${nombre} eliminad${genero}.`, deshacer(tipoEliminado, fila.id))
      alCerrar()
      void recargar()
    } catch (e) {
      toast.error(ErrorApi.desde(e).message)
    }
  }

  return (
    <form
      noValidate
      className="flex min-h-0 flex-1 flex-col"
      onSubmit={(evento) => {
        evento.preventDefault()
        void guardar()
      }}
    >
      <header className="flex items-start gap-3 border-b px-4 py-3 pr-14 lg:pr-4">
        {fila && catalogo.imagen && (
          <Miniatura imagen={catalogo.imagen} fila={fila} nombre={nombre} grande />
        )}
        <div className="min-w-0 flex-1">
          <h2 className="text-base font-semibold text-balance">{nombre}</h2>
          {fila && (
            <p className="text-sm text-muted-foreground tabular-nums">
              {[uso && `Lo usan ${uso.texto}`, fila.estado === false && `inactiv${genero}`]
                .filter(Boolean)
                .join(' · ') || (fila.estado === false ? `Inactiv${genero}` : `Activ${genero}`)}
            </p>
          )}
        </div>
        {fila && catalogo.filtroEquipos && (
          <Button variant="outline" size="sm" asChild>
            <Link to="/inventario/equipos" search={{ [catalogo.filtroEquipos]: String(fila.id) }}>
              <ExternalLink aria-hidden />
              Ver equipos
            </Link>
          </Button>
        )}
      </header>

      <div className="grid min-h-0 flex-1 content-start gap-4 overflow-y-auto p-4 sm:grid-cols-2">
        {errores.general && (
          <p className="rounded-lg bg-destructive/10 px-3 py-2 text-sm text-destructive sm:col-span-2">
            {errores.general}
          </p>
        )}
        {fila && catalogo.imagen && (
          <CambiarImagen
            imagen={catalogo.imagen}
            fila={fila}
            puedeCambiar={puede(`${catalogo.permisos}.editar`)}
            alCambiar={() => void recargar()}
          />
        )}
        {catalogo.campos.map((campo) => (
          <CampoGenerico
            key={campo.clave}
            campo={campo}
            valor={valores[campo.clave]}
            error={errores[campo.clave]}
            deshabilitado={!puedeGuardar}
            elegidoAntes={campo.segun && String(valores[campo.segun.campo] ?? '')}
            alCambiar={(v) =>
              setValores((p) => ({
                ...p,
                ...Object.fromEntries(
                  catalogo.campos
                    .filter((c) => c.segun?.campo === campo.clave && p[campo.clave] !== v)
                    .map((c) => [c.clave, '']),
                ),
                [campo.clave]: v,
              }))
            }
          />
        ))}
        {extra && <div className="sm:col-span-2">{extra}</div>}
      </div>

      <footer className="flex flex-wrap items-center gap-2 border-t p-3">
        {puedeGuardar && (
          <Button type="submit" size="sm" disabled={guardando}>
            {guardando ? 'Guardando…' : fila ? 'Guardar' : 'Crear'}
          </Button>
        )}
        <Button type="button" variant="ghost" size="sm" onClick={alCerrar}>
          {fila ? 'Cerrar' : 'Cancelar'}
        </Button>
        <span className="flex-1" />
        {fila && puede(`${catalogo.permisos}.cambiar-estado`) && (
          <Button type="button" variant="outline" size="sm" onClick={() => void cambiarEstado()}>
            <Power aria-hidden />
            {fila.estado === false ? 'Activar' : 'Desactivar'}
          </Button>
        )}
        {fila && !catalogo.sinEliminar && !enUso && puede(`${catalogo.permisos}.eliminar`) && (
          <Button
            type="button"
            variant="ghost"
            size="sm"
            className="text-destructive"
            onClick={() => void eliminar()}
          >
            <Trash2 aria-hidden />
            Eliminar
          </Button>
        )}
      </footer>
      {enUso && !catalogo.sinEliminar && (
        <p className="border-t px-4 py-2 text-xs text-pretty text-muted-foreground">
          Como está en uso no se elimina: desactíval{genero} para que ya no salga al registrar.
        </p>
      )}
      {dialogo}
    </form>
  )
}

/** Un campo del formulario, según su tipo */
function CampoGenerico({
  campo,
  valor,
  error,
  deshabilitado,
  elegidoAntes,
  alCambiar,
}: {
  campo: CampoCatalogo
  valor: unknown
  error?: string
  deshabilitado: boolean
  /** Lo elegido en el campo del que depende (campo.segun) */
  elegidoAntes?: string
  alCambiar: (valor: unknown) => void
}) {
  const id = `campo-${campo.clave}`
  const fuenteApi = campo.fuente && 'api' in campo.fuente ? campo.fuente.api : null
  const respuesta = useQuery({
    queryKey: ['catalogos', 'opciones', fuenteApi],
    queryFn: () => api.get<unknown>(fuenteApi!),
    enabled: !!fuenteApi,
    staleTime: 60_000,
  })
  const opciones = campo.fuente
    ? opcionesDe(
        campo.fuente,
        respuesta.data,
        campo.segun && {
          de: campo.segun.de,
          elegido: elegidoAntes ?? '',
          actual: String(valor ?? ''),
        },
      )
    : []
  const ancho = campo.ancho || campo.tipo === 'area' || campo.tipo === 'varias'

  if (campo.tipo === 'si-no') {
    return (
      <div
        className={cn(
          'flex items-start justify-between gap-3 rounded-lg border p-3',
          ancho && 'sm:col-span-2',
        )}
      >
        <span className="min-w-0">
          <label htmlFor={id} className="block text-sm font-medium">
            {campo.etiqueta}
          </label>
          {(error || campo.ayuda) && (
            <span
              className={cn(
                'block text-xs text-pretty',
                error ? 'text-destructive' : 'text-muted-foreground',
              )}
            >
              {error ?? campo.ayuda}
            </span>
          )}
        </span>
        <Switch
          id={id}
          checked={!!valor}
          disabled={deshabilitado}
          onCheckedChange={(v) => alCambiar(v)}
        />
      </div>
    )
  }

  return (
    <Campo
      etiqueta={campo.etiqueta}
      htmlFor={campo.tipo === 'varias' ? undefined : id}
      error={error}
      ayuda={campo.ayuda}
      className={cn(ancho && 'sm:col-span-2')}
    >
      {campo.tipo === 'area' ? (
        <Textarea
          id={id}
          rows={2}
          value={String(valor ?? '')}
          disabled={deshabilitado}
          aria-invalid={!!error}
          onChange={(e) => alCambiar(e.target.value)}
        />
      ) : campo.tipo === 'opcion' ? (
        <Seleccion
          id={id}
          valor={valor ? String(valor) : ''}
          disabled={deshabilitado || (!!campo.segun && !elegidoAntes)}
          alCambiar={(v) => alCambiar(v)}
          invalido={!!error}
          placeholder={
            campo.segun && !elegidoAntes
              ? campo.segun.falta
              : respuesta.isLoading
                ? 'Cargando…'
                : 'Elige'
          }
          opciones={opciones.map((o) => ({ valor: o.valor, titulo: o.titulo }))}
        />
      ) : campo.tipo === 'varias' ? (
        <div role="group" aria-label={campo.etiqueta} className="flex flex-wrap gap-1.5">
          {opciones.map((o) => {
            const elegidos = (valor as string[]) ?? []
            const elegido = elegidos.includes(o.valor)
            return (
              <button
                key={o.valor}
                type="button"
                aria-pressed={elegido}
                disabled={deshabilitado}
                onClick={() =>
                  alCambiar(
                    elegido ? elegidos.filter((v) => v !== o.valor) : [...elegidos, o.valor],
                  )
                }
                className={cn(
                  'rounded-full border px-3 py-1 text-sm transition-colors',
                  elegido
                    ? 'border-primary bg-primary/10 text-foreground'
                    : 'text-muted-foreground hover:bg-muted',
                )}
              >
                {o.titulo}
              </button>
            )
          })}
        </div>
      ) : (
        <Input
          id={id}
          type={campo.tipo === 'numero' ? 'number' : campo.tipo === 'fecha' ? 'date' : 'text'}
          inputMode={campo.tipo === 'numero' ? 'decimal' : undefined}
          step={campo.tipo === 'numero' ? 'any' : undefined}
          placeholder={campo.placeholder}
          value={String(valor ?? '')}
          disabled={deshabilitado}
          aria-invalid={!!error}
          onChange={(e) => alCambiar(e.target.value)}
        />
      )}
    </Campo>
  )
}

/** El logo o la foto de una fila; sin imagen, la inicial */
function Miniatura({
  imagen,
  fila,
  nombre,
  grande = false,
}: {
  imagen: ImagenCatalogo
  fila: Fila
  nombre: string
  grande?: boolean
}) {
  const url = rutaDeImagen(imagen.url(fila), urlApi)
  const [rota, setRota] = useState<string | null>(null)
  return (
    <span
      className={cn(
        'grid shrink-0 grid-rows-[minmax(0,1fr)] place-items-center overflow-hidden rounded-md border',
        grande ? 'size-14' : 'size-9',
        url && rota !== url ? 'bg-white p-0.5' : 'bg-muted',
      )}
    >
      {url && rota !== url ? (
        <img
          src={url}
          alt=""
          loading="lazy"
          onError={() => setRota(url)}
          className="size-full object-contain"
        />
      ) : (
        <span className="text-xs font-medium text-muted-foreground" aria-hidden>
          {nombre.trim().charAt(0).toUpperCase()}
        </span>
      )}
    </span>
  )
}

/** Poner, cambiar o quitar el logo o la foto (JPG, PNG o WEBP) */
function CambiarImagen({
  imagen,
  fila,
  puedeCambiar,
  alCambiar,
}: {
  imagen: ImagenCatalogo
  fila: Fila
  puedeCambiar: boolean
  alCambiar: () => void
}) {
  const archivo = useRef<HTMLInputElement>(null)
  const [subiendo, setSubiendo] = useState(false)
  const [confirmar, dialogo] = useConfirmar()
  const que = imagen.forma === 'logo' ? 'logo' : 'foto'
  const url = rutaDeImagen(imagen.url(fila), urlApi)
  const propia = imagen.propia(fila)

  const subir = async (f: File | undefined) => {
    if (!f) return
    setSubiendo(true)
    try {
      const datos = new FormData()
      datos.append(imagen.parte, f)
      await api.post(imagen.ruta(fila.id), datos)
      toast.success(imagen.forma === 'logo' ? 'Logo guardado.' : 'Foto guardada.')
      alCambiar()
    } catch (e) {
      toast.error(ErrorApi.desde(e).message)
    } finally {
      setSubiendo(false)
      if (archivo.current) archivo.current.value = ''
    }
  }

  const quitar = async () => {
    const si = await confirmar({
      titulo: imagen.forma === 'logo' ? 'Quitar el logo' : 'Quitar la foto',
      mensaje:
        imagen.forma === 'logo'
          ? `Se borra el logo subido; si ${nombreApp()} trae uno para su abreviatura, se usa ese.`
          : 'Se borra la foto; los equipos de este modelo se quedan sin foto.',
      textoConfirmar: 'Quitar',
      peligroso: true,
    })
    if (!si) return
    try {
      await api.delete(imagen.ruta(fila.id))
      toast.success(imagen.forma === 'logo' ? 'Logo quitado.' : 'Foto quitada.')
      alCambiar()
    } catch (e) {
      toast.error(ErrorApi.desde(e).message)
    }
  }

  return (
    <div className="flex items-center gap-3 rounded-lg border p-3 sm:col-span-2">
      {url ? (
        <FotoAmpliable
          url={url}
          titulo={String(fila.nombre ?? (imagen.forma === 'logo' ? 'Logo' : 'Foto'))}
          className={imagen.forma === 'logo' ? 'h-16 w-28' : 'size-24'}
        />
      ) : (
        <span
          className={cn(
            'grid shrink-0 place-items-center rounded-md border bg-muted',
            imagen.forma === 'logo' ? 'h-16 w-28' : 'size-24',
          )}
        >
          <ImageOff className="size-5 text-muted-foreground" aria-hidden />
        </span>
      )}
      <span className="min-w-0 flex-1">
        <span className="block text-sm font-medium">
          {imagen.forma === 'logo' ? 'Logo' : 'Foto'}
        </span>
        <span className="block text-xs text-pretty text-muted-foreground">
          {imagen.forma === 'logo'
            ? propia
              ? 'Sale en sus etiquetas y actas.'
              : url
                ? `Usa el que trae ${nombreApp()}. Puedes subir otro.`
                : 'Sin logo: sus etiquetas salen sin él.'
            : url
              ? 'La ven los equipos de este modelo que no tienen foto propia.'
              : 'Sin foto: sus equipos salen sin imagen.'}{' '}
          JPG, PNG o WEBP.
        </span>
        {puedeCambiar && (
          <span className="mt-2 flex flex-wrap gap-2">
            <input
              ref={archivo}
              type="file"
              accept="image/png,image/jpeg,image/webp"
              className="sr-only"
              onChange={(e) => void subir(e.target.files?.[0])}
            />
            <Button
              type="button"
              variant="outline"
              size="sm"
              disabled={subiendo}
              onClick={() => archivo.current?.click()}
            >
              <ImageUp aria-hidden />
              {subiendo ? 'Subiendo…' : url ? `Cambiar ${que}` : `Subir ${que}`}
            </Button>
            {propia && (
              <Button
                type="button"
                variant="ghost"
                size="sm"
                className="text-destructive"
                onClick={() => void quitar()}
              >
                Quitar
              </Button>
            )}
          </span>
        )}
      </span>
      {dialogo}
    </div>
  )
}
