import { useState } from 'react'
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
import { legible } from './legible'
import { Portada } from './portada'

/** Cuántos equipos se ven sin tocar «Ver los N» */
const A_LA_VISTA = 3
const CAJA = 'mt-2.5 rounded-xl border px-3'
const FILA = 'flex min-h-14 items-center gap-3 py-2 text-sm hover:text-primary'
const CUADRO = 'grid size-9 shrink-0 place-items-center rounded-lg bg-accent'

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
    ['Empresa', perfil?.ficha.empresa && legible(perfil.ficha.empresa)],
    ['Sede', perfil?.ficha.sede && legible(perfil.ficha.sede)],
    ['Área', perfil?.ficha.area && legible(perfil.ficha.area)],
    ['Jefe', perfil?.ficha.jefe && legible(perfil.ficha.jefe)],
    ['Correo', perfil?.ficha.correo ?? usuario.correo],
  ].filter(([, valor]) => valor)
  const puesto = perfil?.ficha.cargo ?? perfil?.ficha.area
  const [todos, setTodos] = useState(false)
  const visibles = todos ? equipos : equipos.slice(0, A_LA_VISTA)
  const veFicha = puede('inventario.equipos.ver-detalle')

  return (
    <>
      <Portada empresa={perfil?.ficha.empresa} />
      <SheetHeader className="-mt-4 flex-row items-start gap-3.5 px-5 pt-0 pb-3">
        <Cara usuario={usuario} className="-mt-8 size-20 text-2xl ring-4 ring-popover" />
        <div className="min-w-0 pt-2">
          <SheetTitle className="text-lg leading-tight font-semibold text-balance">
            {usuario.nombre}
          </SheetTitle>
          <SheetDescription>{puesto && legible(puesto)}</SheetDescription>
        </div>
      </SheetHeader>
      <div className="-mt-4 flex min-h-0 flex-1 flex-col gap-5 overflow-y-auto px-5 pb-5">
        {datos.length > 0 && (
          <dl className="grid shrink-0 grid-cols-2 gap-x-4 gap-y-3 rounded-xl bg-muted px-4 py-3.5 text-sm">
            {datos.map(([titulo, valor]) => (
              <div key={titulo} className={cn('min-w-0', titulo === 'Correo' && 'col-span-2')}>
                <dt className="text-xs text-muted-foreground">{titulo}</dt>
                <dd className="font-medium break-words">{valor}</dd>
              </div>
            ))}
          </dl>
        )}

        <section aria-labelledby="a-cargo">
          <h2 id="a-cargo" className="flex items-center gap-2 font-semibold">
            Lo que tienes a tu cargo
            {equipos.length > 0 && (
              <span className="rounded-full bg-accent px-2 text-xs leading-5 text-primary tabular-nums">
                {equipos.length}
              </span>
            )}
          </h2>
          {equipos.length > 0 && (
            <div className={CAJA}>
              <ul className="divide-y">
                {visibles.map((e) => {
                  const contenido = (
                    <>
                      <span className={CUADRO}>
                        <IconoDeEquipo tipo={e.tipo} className="text-primary" />
                      </span>
                      <span className="min-w-0 flex-1">
                        <span className="block truncate font-medium">{nombreDeEquipo(e)}</span>
                        <span className="block truncate text-xs text-muted-foreground">
                          {e.lineaNumero ? `Línea ${e.lineaNumero}` : e.tipo}
                        </span>
                      </span>
                      <ChevronRight className="size-4 text-muted-foreground" aria-hidden />
                    </>
                  )
                  return (
                    <li key={e.asignacionId}>
                      {veFicha ? (
                        <Link
                          to="/inventario/equipos/$etiqueta"
                          params={{ etiqueta: e.etiqueta }}
                          onClick={alCerrar}
                          className={FILA}
                        >
                          {contenido}
                        </Link>
                      ) : (
                        <button
                          type="button"
                          onClick={() => {
                            alCerrar()
                            void abrir('mi-equipo', e.etiqueta)
                          }}
                          className={cn(FILA, 'w-full text-left')}
                        >
                          {contenido}
                        </button>
                      )}
                    </li>
                  )
                })}
              </ul>
              {equipos.length > A_LA_VISTA && (
                <button
                  type="button"
                  aria-expanded={todos}
                  onClick={() => setTodos(!todos)}
                  className="min-h-11 w-full border-t text-sm font-medium text-primary hover:underline"
                >
                  {todos ? 'Ver menos' : `Ver los ${equipos.length}`}
                </button>
              )}
            </div>
          )}
          <div className={CAJA}>
            <Link
              to="/inventario/actas"
              search={{ vista: 'MIAS' } as never}
              onClick={alCerrar}
              className={FILA}
            >
              <span className={CUADRO}>
                <FileSignature className="size-5 text-primary" aria-hidden />
              </span>
              <span className="flex-1 font-medium">Tus actas</span>
              <ChevronRight className="size-4 text-muted-foreground" aria-hidden />
            </Link>
          </div>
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
            <div className="mt-2 grid grid-cols-2 gap-2.5">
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
            </div>
          )}
        </section>
      </div>
      {perfil?.ultimoIngreso && (
        <p className="-mt-4 shrink-0 border-t px-5 py-3 text-xs text-muted-foreground">
          Ingresaste el {fechaHora(perfil.ultimoIngreso)}
        </p>
      )}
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
    <label className="flex min-h-12 cursor-pointer items-center justify-between gap-2 rounded-xl border px-3 py-2 text-sm font-medium">
      <span>
        {titulo}
        {nota && <span className="block text-xs font-normal text-muted-foreground">{nota}</span>}
      </span>
      <Switch checked={activo} disabled={ocupado} onCheckedChange={alCambiar} />
    </label>
  )
}
