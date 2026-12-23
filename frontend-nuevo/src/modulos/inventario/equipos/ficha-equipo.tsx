import { useCallback, useState } from 'react'
import { useQuery } from '@tanstack/react-query'
import { Link, getRouteApi, useNavigate, useRouter } from '@tanstack/react-router'
import {
  AlertCircle,
  Building2,
  Camera,
  Hash,
  History,
  Layers,
  LayoutGrid,
  MapPin,
  Receipt,
  Ticket,
  UserRound,
  Wrench,
} from 'lucide-react'
import { FotoAmpliable } from '@/compartido/foto-ampliable'
import { IconoDeEquipo } from '@/compartido/icono-equipo'
import { Button } from '@/components/ui/button'
import { Skeleton } from '@/components/ui/skeleton'
import { Volver } from '@/compartido/volver'
import { api, ErrorApi, urlApi } from '@/nucleo/api'
import { useTituloDePantalla } from '@/nucleo/camino'
import { useSesion } from '@/nucleo/sesion'
import { fecha } from '@/nucleo/formato'
import { cn } from '@/lib/utils'
import { useAccionesDelEquipo } from './acciones-ficha'
import {
  consultaEquipo,
  consultaGarantias,
  consultaTicketsAbiertos,
  motivoDelEstado,
} from './consultas'
import { EstadoDeEquipo } from './estado-equipo'
import { AvisoDeGarantia } from './garantia-en-curso'
import { HistorialEquipo } from './historial-equipo'
import { API_EQUIPOS, type DetalleEquipo, type UbicacionDelEquipo } from './modelo'
import { PESTANAS_FICHA, type PestanaFicha } from './busqueda'
import { ResumenEquipo } from './resumen-equipo'
import { SoftwareEquipo } from './software-equipo'
import { CompraEquipo } from './compra-equipo'
import { EvidenciasEquipo } from './evidencias-equipo'
import { SoporteEquipo } from './soporte-equipo'

const ruta = getRouteApi('/con-sesion/inventario/equipos/$etiqueta')

const ICONOS: Record<PestanaFicha, React.ComponentType<{ className?: string }>> = {
  resumen: LayoutGrid,
  software: Layers,
  evidencias: Camera,
  compra: Receipt,
  soporte: Wrench,
  historial: History,
}

/** La ficha completa del equipo (docs/guia-nueva-version.md § 7): cabecera, datos clave y pestañas */
export function FichaEquipo() {
  const { etiqueta } = ruta.useParams()
  const { pestana = 'resumen' } = ruta.useSearch()
  const detalle = useQuery(consultaEquipo(etiqueta))
  const ubicacion = useQuery({
    queryKey: ['equipos', 'ubicacion', etiqueta],
    queryFn: () =>
      api
        .get<UbicacionDelEquipo>(`${API_EQUIPOS}/${encodeURIComponent(etiqueta)}/ubicacion`)
        .catch(() => null),
  })
  const e = detalle.data
  useTituloDePantalla(e?.etiqueta ?? etiqueta)

  if (detalle.isError) {
    const error = ErrorApi.desde(detalle.error)
    return (
      <div data-suelta-movil className="mx-auto flex w-full max-w-[120rem] flex-col gap-4">
        <Volver respaldo="/inventario/equipos" tituloRespaldo="Equipos" />
        <div className="grid place-items-center gap-2 py-16 text-center" role="alert">
          <AlertCircle className="size-6 text-muted-foreground" aria-hidden />
          <p className="text-sm text-pretty">
            {error.estado === 404
              ? `El equipo ${etiqueta} no existe o fue eliminado.`
              : error.message}
          </p>
          {error.estado !== 404 && (
            <Button variant="outline" size="sm" onClick={() => detalle.refetch()}>
              Reintentar
            </Button>
          )}
        </div>
      </div>
    )
  }

  return (
    <div data-suelta-movil className="mx-auto flex w-full max-w-[120rem] flex-col gap-4">
      <Volver respaldo="/inventario/equipos" tituloRespaldo="Equipos" />

      {!e ? (
        <Cargando />
      ) : (
        <FichaCargada e={e} ubicacion={ubicacion.data ?? null} pestana={pestana} />
      )}
    </div>
  )
}

/** La ficha con el equipo ya cargado: cabecera con sus acciones, datos clave y pestañas */
function FichaCargada({
  e,
  ubicacion,
  pestana,
}: {
  e: DetalleEquipo
  ubicacion: UbicacionDelEquipo | null
  pestana: PestanaFicha
}) {
  const { puede } = useSesion()
  const navigate = useNavigate()
  const garantias = useQuery(consultaGarantias(e.etiqueta))
  const abiertos = useQuery(consultaTicketsAbiertos(e.etiqueta)).data ?? []
  // Cada vez que se toca el aviso de tickets abiertos, la pestaña Soporte se abre de nuevo filtrada en "En curso"
  const [vecesEnCurso, setVecesEnCurso] = useState(0)
  const caso = e.enGarantia ? (garantias.data?.find((g) => g.etapa !== 'CERRADO') ?? null) : null
  // Desde la lista se puede pedir "Registrar soporte": llega con la pestaña Soporte y el formulario abierto
  const router = useRouter()
  const [pedirRegistro, setPedirRegistro] = useState(
    () => !!(router.history.location.state as { registrarSoporte?: boolean }).registrarSoporte,
  )
  const atenderPedido = useCallback(() => setPedirRegistro(false), [])
  const acciones = useAccionesDelEquipo({
    e,
    caso,
    alRegistrarSoporte: () => {
      void navigate({
        to: '/inventario/equipos/$etiqueta',
        params: { etiqueta: e.etiqueta },
        search: (previa) => ({ ...previa, pestana: 'soporte' }),
        replace: true,
        resetScroll: false,
      })
      setPedirRegistro(true)
    },
  })
  const puedeCambiarEstado = puede('inventario.equipos.cambiar-estado') && !e.enGarantia

  return (
    <>
      <div className="flex flex-col gap-2.5 md:-mx-5 md:-mt-5 md:block md:border-b">
        <div data-heroe className="flex flex-wrap items-start gap-4 p-4 sm:p-5">
          {e.imagen ? (
            <FotoAmpliable
              url={urlApi(e.imagen.url)}
              titulo={e.etiqueta}
              detalle={[e.fabricante?.nombre, e.modelo?.nombre].filter(Boolean).join(' ')}
              className="size-24 rounded-xl max-md:rounded-2xl"
            />
          ) : (
            <div className="grid size-20 shrink-0 place-items-center overflow-hidden rounded-xl bg-accent max-md:rounded-2xl max-md:bg-white">
              <IconoDeEquipo
                tipo={e.tipoActivo?.nombre}
                alAbrir
                className="size-12 text-primary max-md:text-[#0b55c4]"
              />
            </div>
          )}
          <div className="min-w-0 flex-1">
            <h1 className="font-mono text-2xl font-semibold tracking-tight">{e.etiqueta}</h1>
            <p className="text-sm text-muted-foreground">
              {[
                e.tipoActivo?.nombre,
                [e.fabricante?.nombre, e.modelo?.nombre].filter(Boolean).join(' '),
              ]
                .filter(Boolean)
                .join(' · ') || '—'}
            </p>
            <div className="mt-2 flex flex-wrap items-center gap-1.5">
              <EstadoDeEquipo estado={e.estado} motivo={motivoDelEstado(e)} />
              {e.enGarantia && <Marca>Con el proveedor (garantía)</Marca>}
              {e.alquilado && <Marca>Alquilado</Marca>}
              {abiertos.length > 0 && (
                <Link
                  to="/inventario/equipos/$etiqueta"
                  params={{ etiqueta: e.etiqueta }}
                  search={(previa) => ({ ...previa, pestana: 'soporte' })}
                  replace
                  resetScroll={false}
                  onClick={() => setVecesEnCurso((n) => n + 1)}
                  className="inline-flex items-center gap-1 rounded-full bg-amber-500/15 px-2 py-0.5 text-xs font-medium text-amber-800 hover:bg-amber-500/25 max-md:bg-[#ffd98a] max-md:text-[#5e3b00] md:dark:text-amber-300"
                >
                  <Ticket className="size-3.5" aria-hidden />
                  {abiertos.length === 1
                    ? '1 ticket abierto'
                    : `${abiertos.length} tickets abiertos`}
                </Link>
              )}
            </div>
          </div>
          {acciones.botones}
        </div>
        {caso && (
          <AvisoDeGarantia
            caso={caso}
            puedeGestionar={puede('inventario.equipos.cambiar-estado')}
            alElegir={acciones.abrirGarantia}
          />
        )}
        <DatosClave e={e} ubicacion={ubicacion} />
      </div>

      <div
        role="tablist"
        aria-label="Secciones del equipo"
        className="-mb-2 flex gap-1 overflow-x-auto border-b [scrollbar-width:none]"
      >
        {PESTANAS_FICHA.map(({ id, titulo }) => {
          const Icono = ICONOS[id]
          return (
            <Link
              key={id}
              role="tab"
              aria-selected={pestana === id}
              from="/inventario/equipos/$etiqueta"
              search={(previa) => ({ ...previa, pestana: id === 'resumen' ? undefined : id })}
              replace
              resetScroll={false}
              className={cn(
                '-mb-px flex shrink-0 items-center gap-2 border-b-2 px-3 py-2.5 text-sm font-medium transition-colors focus-visible:outline-2 focus-visible:outline-ring',
                pestana === id
                  ? 'border-primary text-foreground'
                  : 'border-transparent text-muted-foreground hover:text-foreground',
              )}
            >
              <Icono className="size-4" aria-hidden />
              {titulo}
            </Link>
          )
        })}
      </div>

      <div role="tabpanel" className="pt-2">
        {pestana === 'resumen' && (
          <ResumenEquipo
            e={e}
            puedeLiberar={puedeCambiarEstado && e.estadosSiguientes.includes('DISPONIBLE')}
          />
        )}
        {pestana === 'software' && <SoftwareEquipo e={e} />}
        {pestana === 'compra' && <CompraEquipo etiqueta={e.etiqueta} />}
        {pestana === 'historial' && <HistorialEquipo e={e} />}
        {pestana === 'evidencias' && <EvidenciasEquipo etiqueta={e.etiqueta} />}
        {pestana === 'soporte' && (
          <SoporteEquipo
            key={vecesEnCurso}
            origenInicial={vecesEnCurso ? 'curso' : 'todo'}
            etiqueta={e.etiqueta}
            pedirRegistro={pedirRegistro}
            alAtenderPedido={atenderPedido}
          />
        )}
      </div>

      {acciones.paneles}
      {acciones.barraMovil}
    </>
  )
}

/** Serie, quién lo tiene, dónde está y de qué empresa es: lo primero que se busca */
function DatosClave({ e, ubicacion }: { e: DetalleEquipo; ubicacion: UbicacionDelEquipo | null }) {
  const movil = e.categoriaActivo === 'MOVIL'
  return (
    <dl className="grid grid-cols-2 text-sm max-md:rounded-[1.25rem] max-md:border max-md:bg-card md:grid-cols-4 md:border-t md:bg-muted/30">
      <Celda icono={Hash} titulo={movil ? (e.imei2 ? 'IMEI 1 / IMEI 2' : 'IMEI') : 'N° de serie'}>
        <dd className="mt-1 truncate font-mono font-medium">{e.numeroSerie ?? '—'}</dd>
        {e.imei2 && <dd className="truncate font-mono font-medium">{e.imei2}</dd>}
      </Celda>
      <Celda icono={UserRound} titulo="Asignado a">
        {e.asignacionActual ? (
          <>
            <dd className="mt-1 truncate font-medium">{e.asignacionActual.persona ?? '—'}</dd>
            <dd className="text-xs text-muted-foreground tabular-nums">
              desde {fecha(e.asignacionActual.desde)}
            </dd>
          </>
        ) : e.reserva ? (
          <>
            <dd className="mt-1 truncate font-medium text-violet-700 dark:text-violet-300">
              Para {e.reserva.persona.nombre ?? '—'}
            </dd>
            <dd className="text-xs text-muted-foreground">
              {e.reserva.paraQueTexto}
              {e.reserva.hasta ? ` · hasta ${fecha(e.reserva.hasta)}` : ''}
            </dd>
          </>
        ) : (
          <dd className="mt-1 truncate text-muted-foreground">
            {ubicacion?.enUso && ubicacion.nombre ? `En uso en ${ubicacion.nombre}` : 'Sin asignar'}
          </dd>
        )}
      </Celda>
      <Celda icono={MapPin} titulo="Sede">
        <dd className="mt-1 truncate font-medium">{e.sede?.nombre ?? '—'}</dd>
        {e.sede && (
          <dd className={cn('truncate text-xs', !ubicacion?.nombre && 'text-muted-foreground')}>
            › {ubicacion?.nombre ?? 'Sin ubicación'}
          </dd>
        )}
      </Celda>
      <Celda icono={Building2} titulo="Empresa">
        <dd className="mt-1 truncate font-medium">{e.empresa?.nombre ?? '—'}</dd>
        {e.alquilado && (
          <dd className="text-xs text-amber-700 dark:text-amber-400">
            Alquilado · empresa externa
          </dd>
        )}
      </Celda>
    </dl>
  )
}

/** Una celda de los datos clave: bordes entre celdas en 2 columnas (móvil) y en 4 (escritorio) */
function Celda({
  icono: Icono,
  titulo,
  children,
}: {
  icono: React.ComponentType<{ className?: string }>
  titulo: string
  children: React.ReactNode
}) {
  return (
    <div className="min-w-0 border-b p-4 odd:border-r md:border-b-0 md:border-r md:last:border-r-0 [&:nth-child(n+3)]:border-b-0">
      <dt className="flex items-center gap-1.5 text-xs text-muted-foreground">
        <Icono className="size-3" aria-hidden />
        {titulo}
      </dt>
      {children}
    </div>
  )
}

const Marca = ({ children }: { children: React.ReactNode }) => (
  <span className="rounded-full border px-2 py-0.5 text-xs text-muted-foreground">{children}</span>
)

function Cargando() {
  return (
    <div className="flex flex-col gap-4">
      <div className="flex gap-4 rounded-xl border p-5">
        <Skeleton className="size-20 rounded-lg" />
        <div className="flex flex-1 flex-col gap-2">
          <Skeleton className="h-7 w-40" />
          <Skeleton className="h-4 w-64" />
          <Skeleton className="h-5 w-24" />
        </div>
      </div>
      <Skeleton className="h-10 w-full" />
      <div className="grid grid-cols-1 gap-4 lg:grid-cols-3">
        <Skeleton className="h-56 lg:col-span-2" />
        <Skeleton className="h-56" />
      </div>
    </div>
  )
}
