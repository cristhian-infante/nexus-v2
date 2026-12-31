import { useQuery } from '@tanstack/react-query'
import { Link } from '@tanstack/react-router'
import { CardSim, ChevronRight, FileSignature, Laptop, Mail, MapPin, UserRound } from 'lucide-react'
import { Skeleton } from '@/components/ui/skeleton'
import { IconoDeEquipo } from '@/compartido/icono-equipo'
import { useVistaRapida } from '@/compartido/vista-rapida'
import { cn } from '@/lib/utils'
import { API_ACTAS, ESTADOS, type BandejaActas } from '@/modulos/inventario/actas/modelo'
import { TIPO_DE_ACTA } from '@/modulos/inventario/equipos/modelo'
import { api, ErrorApi } from '@/nucleo/api'
import { fecha } from '@/nucleo/formato'
import { useSesion } from '@/nucleo/sesion'
import { nombreDeEquipo, numeroLegible } from '@/paginas/inicio-modelo'
import { usePendientes } from '@/paginas/pendientes'
import { Cara } from './cara'
import { BotonVolver, ContenidoDeFila, FILA_DE_CUENTA } from './fila-de-cuenta'
import { legible } from './legible'
import { Portada } from './portada'

/** GET /api/yo/perfil: su ficha (de RR. HH. y Microsoft) y por dónde le llegan los avisos */
export interface Perfil {
  ficha: {
    correo: string | null
    cargo: string | null
    area: string | null
    empresa: string | null
    sede: string | null
    jefe: string | null
  }
  avisarCorreo: boolean
  avisarTeams: boolean
  teamsDisponible: boolean
}

/** Cierra la sesión del sistema y la de Microsoft (si no, al volver entraría solo con la misma cuenta). */
export async function salir() {
  await api.post('/api/salir').catch(() => undefined)
  const volver = encodeURIComponent(window.location.origin)
  window.location.href = `https://login.microsoftonline.com/common/oauth2/v2.0/logout?post_logout_redirect_uri=${volver}`
}

/** La ficha de quien ingresó; la misma para el menú de la barra y para Mi perfil */
export const usePerfil = () =>
  useQuery({
    queryKey: ['perfil'],
    queryFn: () => api.get<Perfil>('/api/yo/perfil'),
    staleTime: 5 * 60_000,
  })

/** Las actas de quien ingresó; la misma consulta que la vista "Mías" de Actas */
const useMisActas = () => {
  const parametros = { estado: 'TODAS', pagina: undefined }
  return useQuery({
    queryKey: ['actas', 'bandeja', 'mias', parametros],
    queryFn: () => api.get<BandejaActas>(API_ACTAS, parametros),
  })
}

/** Mi perfil: quién soy y lo que tengo a mi cargo */
export function MiPerfil({
  alVolver,
  alVer,
}: {
  alVolver: () => void
  alVer: (vista: 'equipos' | 'actas') => void
}) {
  const { usuario } = useSesion()
  const { consulta: inicio } = usePendientes()
  const actas = useMisActas().data?.total
  const ficha = usePerfil().data?.ficha
  const lineas = inicio.data?.misLineas?.length ?? 0
  const porFirmar = inicio.data?.mios.actasPorFirmar ?? 0
  const puesto = ficha?.cargo ?? ficha?.area
  const lugar = [ficha?.sede, ficha?.area]
    .filter((v) => v != null && v !== '')
    .map((v) => legible(v!))
    .join(', ')
  const datos = [
    { icono: MapPin, titulo: 'Sede y área', valor: lugar },
    { icono: UserRound, titulo: 'Jefe', valor: ficha?.jefe && `Jefe: ${legible(ficha.jefe)}` },
    { icono: Mail, titulo: 'Correo', valor: ficha?.correo ?? usuario.correo },
  ].filter(({ valor }) => valor)

  return (
    <div className="min-h-0 overflow-y-auto overscroll-contain">
      <div className="relative">
        <Portada empresa={ficha?.empresa} />
        <BotonVolver
          alVolver={alVolver}
          className="absolute top-2.5 left-2.5 bg-black/35 text-white hover:bg-black/55 focus-visible:ring-white"
        />
      </div>
      <div className="flex items-start gap-3.5 px-4">
        <Cara usuario={usuario} className="-mt-5 size-22 text-2xl ring-4 ring-popover" />
        <div className="min-w-0 pt-2">
          <h2 className="text-lg leading-tight font-semibold text-balance">{usuario.nombre}</h2>
          {puesto && <p className="text-sm text-muted-foreground">{legible(puesto)}</p>}
        </div>
      </div>
      <ul className="space-y-1.5 px-5 pt-3 pb-2 text-sm">
        {datos.map(({ icono: Icono, titulo, valor }) => (
          <li key={titulo} className="flex items-start gap-3">
            <Icono
              role="img"
              aria-label={titulo}
              className="mt-px size-4.5 shrink-0 text-muted-foreground"
            />
            <span className="min-w-0 break-words">{valor}</span>
          </li>
        ))}
      </ul>
      <div className="px-2.5 pb-2.5">
        <button type="button" onClick={() => alVer('equipos')} className={FILA_DE_CUENTA}>
          <ContenidoDeFila icono={Laptop} titulo={lineas ? 'Mis equipos y líneas' : 'Mis equipos'}>
            <Cuenta valor={inicio.data && inicio.data.misEquipos.length + lineas} />
          </ContenidoDeFila>
        </button>
        <button type="button" onClick={() => alVer('actas')} className={FILA_DE_CUENTA}>
          <ContenidoDeFila
            icono={FileSignature}
            tono="naranja"
            titulo="Mis actas"
            nota={porFirmar ? `${porFirmar} por firmar` : null}
          >
            <Cuenta valor={actas} />
          </ContenidoDeFila>
        </button>
      </div>
    </div>
  )
}

function Cuenta({ valor }: { valor: number | undefined }) {
  return (
    <>
      <span className="font-semibold text-primary tabular-nums">{valor}</span>
      <ChevronRight className="size-4 shrink-0 text-muted-foreground" aria-hidden />
    </>
  )
}

/** Los equipos a mi cargo: cada uno se ve al lado, sin salir de la pantalla */
export function MisEquipos({ alCerrar }: { alCerrar: () => void }) {
  const { puede } = useSesion()
  const { abrir } = useVistaRapida()
  const { consulta: inicio } = usePendientes()
  const vista = puede('inventario.equipos.ver-detalle') ? 'equipo' : 'mi-equipo'
  if (inicio.isError) return <Falla error={inicio.error} />
  if (!inicio.data) return <Skeleton className="h-24" />
  const lineas = inicio.data.misLineas ?? []
  if (inicio.data.misEquipos.length + lineas.length === 0)
    return (
      <p className="px-2.5 pb-2 text-sm text-muted-foreground">No tienes equipos a tu cargo.</p>
    )
  return (
    <ul>
      {inicio.data.misEquipos.map((e) => (
        <li key={e.asignacionId}>
          <button
            type="button"
            onClick={() => {
              alCerrar()
              void abrir(vista, e.etiqueta)
            }}
            className={FILA_DE_CUENTA}
          >
            <ContenidoDeFila
              dibujo={<IconoDeEquipo tipo={e.tipo} />}
              titulo={nombreDeEquipo(e)}
              nota={e.lineaNumero ? `Línea ${e.lineaNumero}` : e.tipo}
            />
          </button>
        </li>
      ))}
      {lineas.map((l) => (
        <li key={l.numero} className="flex items-center gap-3 px-2.5 py-2 text-sm">
          <ContenidoDeFila
            icono={CardSim}
            titulo={numeroLegible(l.numero)}
            nota={`${l.plan}, ${l.operador}`}
          />
        </li>
      ))}
    </ul>
  )
}

/** Mis actas, las últimas primero: al tocar una se abre al lado para verla o firmarla */
export function MisActas({
  alAbrir,
  alCerrar,
}: {
  alAbrir: (id: number) => void
  alCerrar: () => void
}) {
  const { data, error } = useMisActas()
  if (error) return <Falla error={error} />
  if (!data) return <Skeleton className="h-24" />
  if (data.datos.length === 0)
    return (
      <p className="px-2.5 pb-2 text-sm text-pretty text-muted-foreground">
        Cuando TI te entregue un equipo, aquí verás su acta para firmarla.
      </p>
    )
  return (
    <>
      <ul>
        {data.datos.map((a) => (
          <li key={a.id}>
            <button type="button" onClick={() => alAbrir(a.id)} className={FILA_DE_CUENTA}>
              <ContenidoDeFila
                icono={FileSignature}
                tono={a.estado === 'PENDIENTE' ? 'naranja' : 'gris'}
                titulo={`${TIPO_DE_ACTA[a.tipo]} de ${a.equipo ?? a.etiqueta ?? a.codigo}`}
                nota={fecha(a.creadaEn)}
              >
                <span
                  className={cn(
                    'shrink-0 rounded-full px-2.5 py-0.5 text-xs font-medium',
                    ESTADOS[a.estado].tono,
                  )}
                >
                  {ESTADOS[a.estado].titulo}
                </span>
              </ContenidoDeFila>
            </button>
          </li>
        ))}
      </ul>
      {data.ultimaPagina > 1 && (
        <Link
          to="/inventario/actas"
          search={{ vista: 'MIAS' } as never}
          onClick={alCerrar}
          className="mt-1 block rounded-2xl px-2.5 py-2.5 text-sm font-medium text-primary hover:underline"
        >
          Ver las {data.total}
        </Link>
      )}
    </>
  )
}

function Falla({ error }: { error: unknown }) {
  return (
    <p role="alert" className="px-2.5 pb-2 text-sm text-muted-foreground">
      {ErrorApi.desde(error).message}
    </p>
  )
}
