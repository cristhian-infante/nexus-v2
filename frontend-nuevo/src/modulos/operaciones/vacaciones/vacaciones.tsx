import { useRef, useState } from 'react'
import { useQuery } from '@tanstack/react-query'
import { getRouteApi } from '@tanstack/react-router'
import {
  CalendarPlus,
  ChevronLeft,
  ChevronRight,
  Eye,
  MessageSquareWarning,
  Signature,
  UserCheck,
} from 'lucide-react'
import { BotonDeFiltros, FiltrosPuestos } from '@/compartido/filtros-movil'
import { Encabezado } from '@/diseno/encabezado'
import { Button } from '@/components/ui/button'
import { Skeleton } from '@/components/ui/skeleton'
import { Buscador } from '@/compartido/bandeja'
import { PanelLateral } from '@/compartido/panel'
import { Seleccion } from '@/compartido/seleccion'
import { VisorDocumento, type DocumentoAbierto } from '@/compartido/visor-documento'
import { cn } from '@/lib/utils'
import { api, ErrorApi } from '@/nucleo/api'
import { useTituloDePantalla } from '@/nucleo/camino'
import { fecha } from '@/nucleo/formato'
import type { Pagina } from '@/nucleo/pagina'
import { useSesion } from '@/nucleo/sesion'
import { SinPermiso } from '@/paginas/sin-permiso'
import { CalendarioDelEquipo } from './calendario'
import {
  consultaVacacion,
  DetalleDeVacaciones,
  formatoDe,
  type AccionDeVacaciones,
} from './detalle'
import {
  API_VACACIONES,
  enDias,
  ESTADOS,
  ESTADOS_DEL_FILTRO,
  PERMISO_COLABORADOR,
  PERMISO_VER,
  type BusquedaVacaciones,
  type EstadoVacacion,
  type FilaVacacion,
  type VistaVacaciones,
} from './modelo'
import { AvisoDeCruce, EstadoDeVacaciones } from './piezas'
import { QuienAprueba } from './quien-aprueba'
import { SolicitarVacaciones } from './solicitar'

const ruta = getRouteApi('/con-sesion/operaciones/vacaciones')

const TITULOS: Record<VistaVacaciones, string> = {
  por_aprobar: 'Por aprobar',
  mias: 'Las mías',
  todas: 'Todas',
}

/** Operaciones › Vacaciones: el equipo en el mes y, debajo, lo que espera aprobación */
export function Vacaciones() {
  useTituloDePantalla('Vacaciones')
  const busqueda = ruta.useSearch() as BusquedaVacaciones
  const navigate = ruta.useNavigate()
  const { puede } = useSesion()
  const [panel, setPanel] = useState<'solicitar' | 'aprueba' | null>(null)
  const [accion, setAccion] = useState<AccionDeVacaciones | null>(null)
  const gestiona = puede(PERMISO_VER)
  const colaborador = puede(PERMISO_COLABORADOR)
  const porAprobar = useQuery({ ...consultaLista({ e: 'por_revisar' }, 1), enabled: gestiona })

  const vistas: VistaVacaciones[] = [
    ...(gestiona ? (['por_aprobar'] as const) : []),
    ...(colaborador ? (['mias'] as const) : []),
    ...(gestiona ? (['todas'] as const) : []),
  ]
  const vista = busqueda.vista && vistas.includes(busqueda.vista) ? busqueda.vista : vistas[0]

  const cambiar = (cambios: Partial<BusquedaVacaciones>, reemplazar = false) =>
    void navigate({
      search: (p) => ({ ...p, ...cambios }),
      replace: reemplazar,
      resetScroll: false,
    })
  const abrir = (id: number, conAccion: AccionDeVacaciones | null = null) => {
    setAccion(conAccion)
    cambiar({ v: id })
  }

  // Quien aprueba puede llegar por el aviso sin ver el módulo: abre solo esa solicitud
  if (!vista && !busqueda.v) return <SinPermiso titulo="Vacaciones" />

  return (
    <div data-suelta className="flex flex-col gap-4">
      <Encabezado titulo="Vacaciones">
        {gestiona && (
          <Button variant="outline" onClick={() => setPanel('aprueba')}>
            <UserCheck aria-hidden />
            Quién aprueba
          </Button>
        )}
        {colaborador && (
          <Button onClick={() => setPanel('solicitar')}>
            <CalendarPlus aria-hidden />
            Solicitar las mías
          </Button>
        )}
      </Encabezado>

      {vista && (
        <>
          <CalendarioDelEquipo alAbrir={(id) => abrir(id)} />
          <section aria-label="Solicitudes" className="rounded-xl border bg-card">
            <nav aria-label="Vistas" className="flex flex-wrap gap-1 border-b p-3">
              {vistas.map((v) => (
                <button
                  key={v}
                  type="button"
                  aria-current={v === vista ? 'page' : undefined}
                  onClick={() => cambiar({ vista: v, q: undefined, e: undefined })}
                  className={cn(
                    'inline-flex items-center gap-1.5 rounded-md px-3 py-1 text-sm transition-colors',
                    v === vista
                      ? 'bg-accent font-medium text-accent-foreground'
                      : 'text-muted-foreground hover:bg-muted hover:text-foreground',
                  )}
                >
                  {TITULOS[v]}
                  {v === 'por_aprobar' && porAprobar.data && (
                    <span className="tabular-nums opacity-80">{porAprobar.data.total}</span>
                  )}
                </button>
              ))}
            </nav>
            {vista === 'por_aprobar' && <PorAprobar alAbrir={abrir} />}
            {vista === 'mias' && <Mias alAbrir={abrir} />}
            {vista === 'todas' && (
              <Todas busqueda={busqueda} alCambiar={(c) => cambiar(c, true)} alAbrir={abrir} />
            )}
          </section>
        </>
      )}

      <PanelLateral abierto={!!busqueda.v} alCerrar={() => cambiar({ v: undefined })} ancho="lg">
        {busqueda.v && (
          <DetalleDeVacaciones
            key={busqueda.v}
            id={busqueda.v}
            accion={accion}
            alCerrar={() => cambiar({ v: undefined })}
          />
        )}
      </PanelLateral>
      <PanelLateral abierto={!!panel} alCerrar={() => setPanel(null)}>
        {panel === 'aprueba' && <QuienAprueba alTerminar={() => setPanel(null)} />}
        {panel === 'solicitar' && (
          <SolicitarVacaciones
            alTerminar={(id) => {
              setPanel(null)
              if (id) abrir(id)
            }}
          />
        )}
      </PanelLateral>
    </div>
  )
}

const consultaLista = (filtro: { q?: string; e?: EstadoVacacion }, pagina: number) => ({
  queryKey: ['vacaciones', 'lista', filtro.q ?? '', filtro.e ?? '', pagina],
  queryFn: () =>
    api.get<Pagina<FilaVacacion>>(API_VACACIONES, {
      busqueda: filtro.q,
      estado: filtro.e,
      pagina,
    }),
})

type Abrir = (id: number, accion?: AccionDeVacaciones | null) => void

const Vacio = ({ children }: { children: React.ReactNode }) => (
  <p className="p-6 text-center text-sm text-muted-foreground">{children}</p>
)

function Cargando({ error }: { error: unknown }) {
  if (error) return <Vacio>{ErrorApi.desde(error).message}</Vacio>
  return (
    <div className="flex flex-col gap-2 p-3">
      <Skeleton className="h-12" />
      <Skeleton className="h-12" />
    </div>
  )
}

function PorAprobar({ alAbrir }: { alAbrir: Abrir }) {
  const [pagina, setPagina] = useState(1)
  const { data, error } = useQuery(consultaLista({ e: 'por_revisar' }, pagina))
  const [documento, setDocumento] = useState<DocumentoAbierto | null>(null)
  if (!data) return <Cargando error={error} />
  if (!data.total) return <Vacio>No hay solicitudes por aprobar.</Vacio>
  return (
    <>
      <ul className="divide-y">
        {data.datos.map((v) => (
          <Solicitud
            key={v.id}
            vacacion={v}
            alAbrir={alAbrir}
            alVer={() => setDocumento(formatoDe(v))}
          />
        ))}
      </ul>
      <Paginas pagina={data} alIr={setPagina} />
      <VisorDocumento documento={documento} alCerrar={() => setDocumento(null)} />
    </>
  )
}

function Solicitud({
  vacacion: v,
  alAbrir,
  alVer,
}: {
  vacacion: FilaVacacion
  alAbrir: Abrir
  alVer: () => void
}) {
  const { puede } = useSesion()
  // Si le toca aprobarla a quien mira lo dice su detalle
  const { data } = useQuery(consultaVacacion(v.id))
  const apruebo = !!data?.puedoAprobar && puede('operaciones.vacaciones.editar')
  return (
    <li className="flex flex-col gap-2 p-3">
      <div className="flex flex-wrap items-center gap-x-4 gap-y-2">
        <button
          type="button"
          className="min-w-0 flex-1 basis-56 text-left"
          onClick={() => alAbrir(v.id)}
        >
          <span className="block text-sm font-medium hover:underline">{v.colaborador}</span>
          <span className="block text-xs text-muted-foreground tabular-nums">
            {fecha(v.fechaInicio)} al {fecha(v.fechaFin)} · {enDias(v.dias)}
            {data && !apruebo && data.aprueba && ` · la aprueba ${data.aprueba}`}
          </span>
        </button>
        <div className="flex flex-wrap gap-2">
          {v.tieneFormato && (
            <Button variant="outline" size="sm" onClick={alVer}>
              <Eye aria-hidden />
              Ver formato
            </Button>
          )}
          {apruebo && (
            <>
              <Button variant="outline" size="sm" onClick={() => alAbrir(v.id, 'observar')}>
                <MessageSquareWarning aria-hidden />
                Observar
              </Button>
              <Button size="sm" onClick={() => alAbrir(v.id, 'aprobar')}>
                <Signature aria-hidden />
                Aprobar y firmar
              </Button>
            </>
          )}
        </div>
      </div>
      <AvisoDeCruce
        inicio={v.fechaInicio}
        fin={v.fechaFin}
        userId={v.userId}
        nota="Puedes aprobarlas igual."
      />
    </li>
  )
}

function Mias({ alAbrir }: { alAbrir: Abrir }) {
  const { data, error } = useQuery({
    queryKey: ['vacaciones', 'mias'],
    queryFn: () => api.get<FilaVacacion[]>(`${API_VACACIONES}/mias`),
  })
  if (!data) return <Cargando error={error} />
  if (!data.length) return <Vacio>Aún no has pedido vacaciones.</Vacio>
  // Las observadas esperan su corrección: primero
  const filas = [...data].sort(
    (a, b) => Number(b.estado === 'creado') - Number(a.estado === 'creado'),
  )
  return <Lista filas={filas} propias alAbrir={alAbrir} />
}

function Todas({
  busqueda,
  alCambiar,
  alAbrir,
}: {
  busqueda: BusquedaVacaciones
  alCambiar: (cambios: Partial<BusquedaVacaciones>) => void
  alAbrir: Abrir
}) {
  const buscador = useRef<HTMLInputElement>(null)
  const [pagina, setPagina] = useState(1)
  const { data, error } = useQuery({
    ...consultaLista(busqueda, pagina),
    placeholderData: (previo) => previo,
  })
  const filtrarPor = (cambios: Partial<BusquedaVacaciones>) => {
    setPagina(1)
    alCambiar(cambios)
  }
  const grupos = [
    {
      clave: 'e',
      titulo: 'Estado',
      opciones: ESTADOS_DEL_FILTRO.map((e) => ({ valor: e, etiqueta: ESTADOS[e].titulo })),
      elegidos: busqueda.e ? [busqueda.e] : [],
    },
  ]
  const alFiltrar = (_: string, valores: string[]) =>
    filtrarPor({ e: valores.at(-1) as EstadoVacacion | undefined })
  return (
    <>
      <div className="flex flex-wrap gap-2 border-b p-3">
        <Buscador
          ref={buscador}
          etiqueta="Buscar vacaciones"
          ejemplo="Persona, DNI o código"
          valor={busqueda.q ?? ''}
          alCambiar={(q) => filtrarPor({ q: q || undefined })}
          className="min-w-0 max-md:flex-1"
        />
        <BotonDeFiltros
          grupos={grupos}
          alCambiar={alFiltrar}
          alLimpiar={() => alFiltrar('e', [])}
          resultados={{ total: data?.total, uno: 'solicitud', varios: 'solicitudes' }}
        />
        <FiltrosPuestos grupos={grupos} alCambiar={alFiltrar} />
        <div className="max-md:hidden">
          <Seleccion
            aria-label="Estado"
            tamano="sm"
            className="w-44"
            valor={busqueda.e ?? ''}
            alCambiar={(e) => filtrarPor({ e: (e || undefined) as EstadoVacacion | undefined })}
            opciones={[
              { valor: '', titulo: 'Todos los estados' },
              ...ESTADOS_DEL_FILTRO.map((e) => ({ valor: e, titulo: ESTADOS[e].titulo })),
            ]}
          />
        </div>
      </div>
      {!data ? (
        <Cargando error={error} />
      ) : !data.total ? (
        <Vacio>{busqueda.q || busqueda.e ? 'Nada coincide.' : 'Todavía no hay vacaciones.'}</Vacio>
      ) : (
        <>
          <Lista filas={data.datos} alAbrir={alAbrir} />
          <Paginas pagina={data} alIr={setPagina} />
        </>
      )}
    </>
  )
}

function Lista({
  filas,
  propias,
  alAbrir,
}: {
  filas: FilaVacacion[]
  propias?: boolean
  alAbrir: Abrir
}) {
  return (
    <ul className="divide-y">
      {filas.map((v) => (
        <li key={v.id}>
          <button
            type="button"
            onClick={() => alAbrir(v.id)}
            className="flex w-full items-center gap-3 px-3 py-2.5 text-left transition-colors hover:bg-muted/60"
          >
            <span className="min-w-0 flex-1">
              <span className="block truncate text-sm font-medium tabular-nums">
                {propias ? `${fecha(v.fechaInicio)} al ${fecha(v.fechaFin)}` : v.colaborador}
              </span>
              <span className="block text-xs text-muted-foreground tabular-nums">
                {!propias && `${fecha(v.fechaInicio)} al ${fecha(v.fechaFin)} · `}
                {enDias(v.dias)} · {v.codigo}
                {v.firmado ? ' · firmado' : !v.tieneFormato && ' · sin formato'}
              </span>
            </span>
            <EstadoDeVacaciones estado={v.estado} />
          </button>
        </li>
      ))}
    </ul>
  )
}

function Paginas({
  pagina: p,
  alIr,
}: {
  pagina: Pagina<FilaVacacion>
  alIr: (pagina: number) => void
}) {
  if (p.ultimaPagina <= 1) return null
  return (
    <div className="flex items-center justify-end gap-2 border-t p-2 text-xs text-muted-foreground tabular-nums">
      {p.total} en total · {p.pagina} de {p.ultimaPagina}
      <Button
        variant="ghost"
        size="icon"
        className="size-8"
        aria-label="Página anterior"
        disabled={p.pagina <= 1}
        onClick={() => alIr(p.pagina - 1)}
      >
        <ChevronLeft aria-hidden />
      </Button>
      <Button
        variant="ghost"
        size="icon"
        className="size-8"
        aria-label="Página siguiente"
        disabled={p.pagina >= p.ultimaPagina}
        onClick={() => alIr(p.pagina + 1)}
      >
        <ChevronRight aria-hidden />
      </Button>
    </div>
  )
}
