import { Fragment } from 'react'
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { Link } from '@tanstack/react-router'
import { ChevronRight, FileSignature } from 'lucide-react'
import { toast } from 'sonner'
import { SheetDescription, SheetHeader, SheetTitle } from '@/components/ui/sheet'
import { Skeleton } from '@/components/ui/skeleton'
import { Switch } from '@/components/ui/switch'
import { IconoDeEquipo } from '@/compartido/icono-equipo'
import { useVistaRapida } from '@/compartido/vista-rapida'
import { nombreDeEquipo } from '@/paginas/inicio-modelo'
import { cn } from '@/lib/utils'
import { api, ErrorApi } from '@/nucleo/api'
import { fechaHora } from '@/nucleo/formato'
import { useSesion } from '@/nucleo/sesion'
import { usePendientes } from '@/paginas/pendientes'
import { Cara } from './cara'

/** GET /api/yo/perfil: su ficha (de RR. HH. y Microsoft) y por dónde le llegan los avisos */
interface Perfil {
  ficha: {
    correo: string | null
    cargo: string | null
    area: string | null
    empresa: string | null
    sede: string | null
    jefe: string | null
  }
  ultimoIngreso: string | null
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

/** Mi perfil, en un panel al lado: quién soy, lo que tengo a mi cargo y por dónde me avisan */
export function MiPerfil({ alCerrar }: { alCerrar: () => void }) {
  const { usuario, puede } = useSesion()
  const cliente = useQueryClient()
  const { abrir } = useVistaRapida()
  const { consulta: inicio } = usePendientes()
  const consulta = usePerfil()
  const perfil = consulta.data
  const avisos = useMutation({
    mutationFn: (valor: { correo: boolean; teams: boolean }) => api.put('/api/yo/avisos', valor),
    onSuccess: (_, valor) =>
      cliente.setQueryData<Perfil>(
        ['perfil'],
        (p) => p && { ...p, avisarCorreo: valor.correo, avisarTeams: valor.teams },
      ),
    onError: (error) => toast.error(ErrorApi.desde(error).message),
  })
  const equipos = inicio.data?.misEquipos ?? []
  const datos = [
    ['Empresa', perfil?.ficha.empresa],
    ['Sede', perfil?.ficha.sede],
    ['Área', perfil?.ficha.area],
    ['Jefe', perfil?.ficha.jefe],
    ['Correo', perfil?.ficha.correo ?? usuario.correo],
    ['Ingresó', perfil?.ultimoIngreso && fechaHora(perfil.ultimoIngreso)],
  ].filter(([, valor]) => valor)
  const veFicha = puede('inventario.equipos.ver-detalle')

  return (
    <>
      <SheetHeader className="border-b pr-12">
        <div className="flex items-center gap-4">
          <Cara usuario={usuario} className="size-16 text-xl" />
          <div className="min-w-0">
            <SheetTitle className="text-lg leading-tight font-semibold">
              {usuario.nombre}
            </SheetTitle>
            <SheetDescription>{perfil?.ficha.cargo ?? perfil?.ficha.area}</SheetDescription>
          </div>
        </div>
      </SheetHeader>
      <div className="flex min-h-0 flex-1 flex-col gap-6 overflow-y-auto p-4">
        {datos.length > 0 && (
          <dl className="grid grid-cols-[6rem_minmax(0,1fr)] gap-y-2 text-sm">
            {datos.map(([titulo, valor]) => (
              <Fragment key={titulo}>
                <dt className="text-muted-foreground">{titulo}</dt>
                <dd className="break-words">{valor}</dd>
              </Fragment>
            ))}
          </dl>
        )}

        <section aria-labelledby="a-cargo">
          <h2 id="a-cargo" className="font-semibold">
            Lo que tienes a tu cargo
          </h2>
          <ul className="mt-1 divide-y">
            {equipos.map((e) => {
              const contenido = (
                <>
                  <IconoDeEquipo tipo={e.tipo} className="text-primary" />
                  <span className="min-w-0 flex-1 truncate">
                    {veFicha ? [e.tipo, e.etiqueta].filter(Boolean).join(' ') : nombreDeEquipo(e)}
                    {e.lineaNumero && (
                      <span className="text-muted-foreground">, línea {e.lineaNumero}</span>
                    )}
                  </span>
                </>
              )
              const clase = 'flex min-h-11 items-center gap-3 text-sm'
              return (
                <li key={e.asignacionId}>
                  {veFicha ? (
                    <Link
                      to="/inventario/equipos/$etiqueta"
                      params={{ etiqueta: e.etiqueta }}
                      onClick={alCerrar}
                      className={cn(clase, 'hover:text-primary')}
                    >
                      {contenido}
                      <ChevronRight className="size-4 text-muted-foreground" aria-hidden />
                    </Link>
                  ) : (
                    <button
                      type="button"
                      onClick={() => {
                        alCerrar()
                        void abrir('mi-equipo', e.etiqueta)
                      }}
                      className={cn(clase, 'w-full text-left hover:text-primary')}
                    >
                      {contenido}
                      <ChevronRight className="size-4 text-muted-foreground" aria-hidden />
                    </button>
                  )}
                </li>
              )
            })}
            <li>
              <Link
                to="/inventario/actas"
                search={{ vista: 'MIAS' } as never}
                onClick={alCerrar}
                className="flex min-h-11 items-center gap-3 text-sm hover:text-primary"
              >
                <FileSignature className="size-5 shrink-0 text-primary" aria-hidden />
                <span className="flex-1">Tus actas</span>
                <ChevronRight className="size-4 text-muted-foreground" aria-hidden />
              </Link>
            </li>
          </ul>
        </section>

        <section aria-labelledby="avisame">
          <h2 id="avisame" className="font-semibold">
            Avísame también por
          </h2>
          {consulta.isError ? (
            <p role="alert" className="mt-1 text-sm text-muted-foreground">
              {ErrorApi.desde(consulta.error).message}
            </p>
          ) : !perfil ? (
            <Skeleton className="mt-2 h-20" />
          ) : (
            <>
              <Interruptor
                titulo="Correo"
                activo={perfil.avisarCorreo}
                ocupado={avisos.isPending}
                alCambiar={(correo) => avisos.mutate({ correo, teams: perfil.avisarTeams })}
              />
              <Interruptor
                titulo="Teams"
                nota={perfil.teamsDisponible ? undefined : 'No está configurado en este servidor'}
                activo={perfil.teamsDisponible && perfil.avisarTeams}
                ocupado={avisos.isPending || !perfil.teamsDisponible}
                alCambiar={(teams) => avisos.mutate({ correo: perfil.avisarCorreo, teams })}
              />
            </>
          )}
        </section>
      </div>
    </>
  )
}

function Interruptor({
  titulo,
  nota,
  activo,
  ocupado,
  alCambiar,
}: {
  titulo: string
  /** Por qué no se puede usar */
  nota?: string
  activo: boolean
  ocupado: boolean
  alCambiar: (activo: boolean) => void
}) {
  return (
    <label className="flex min-h-10 cursor-pointer items-center justify-between text-sm">
      <span>
        {titulo}
        {nota && <span className="block text-xs text-muted-foreground">{nota}</span>}
      </span>
      <Switch checked={activo} disabled={ocupado} onCheckedChange={alCambiar} />
    </label>
  )
}
