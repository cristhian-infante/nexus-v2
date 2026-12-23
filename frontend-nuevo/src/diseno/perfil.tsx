import { useState } from 'react'
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { Link } from '@tanstack/react-router'
import { ChevronRight, FileSignature, Laptop, LogOut, Settings, Smartphone } from 'lucide-react'
import { toast } from 'sonner'
import { Button } from '@/components/ui/button'
import { Skeleton } from '@/components/ui/skeleton'
import { Switch } from '@/components/ui/switch'
import { cn } from '@/lib/utils'
import { api, ErrorApi } from '@/nucleo/api'
import { aparienciaGuardada, guardarApariencia, type Apariencia } from '@/nucleo/apariencia'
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

const TEMAS: { valor: Apariencia; titulo: string }[] = [
  { valor: 'light', titulo: 'Claro' },
  { valor: 'dark', titulo: 'Oscuro' },
  { valor: 'system', titulo: 'Sistema' },
]
const EQUIPOS_A_LA_VISTA = 3

/** Cierra la sesión del sistema y la de Microsoft (si no, al volver entraría solo con la misma cuenta). */
async function salir() {
  await api.post('/api/salir').catch(() => undefined)
  const volver = encodeURIComponent(window.location.origin)
  window.location.href = `https://login.microsoftonline.com/common/oauth2/v2.0/logout?post_logout_redirect_uri=${volver}`
}

/** Mi perfil: quién soy, lo que tengo a mi cargo, por dónde me avisan, el tema y salir */
export function MiPerfil({ alCerrar }: { alCerrar: () => void }) {
  const { usuario, puede } = useSesion()
  const cliente = useQueryClient()
  const { consulta: inicio } = usePendientes()
  const consulta = useQuery({
    queryKey: ['perfil'],
    queryFn: () => api.get<Perfil>('/api/yo/perfil'),
    staleTime: 5 * 60_000,
  })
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
  const [tema, setTema] = useState(aparienciaGuardada)
  const equipos = inicio.data?.misEquipos ?? []
  const veFicha = puede('inventario.equipos.ver-detalle')

  return (
    <div className="grid gap-5 md:grid-cols-[15rem_minmax(0,1fr)]">
      <section className="relative flex flex-col overflow-hidden rounded-2xl bg-linear-160 from-[#0E5FD8] to-[#0A3C94] p-5 text-white">
        <span
          className="absolute -top-16 -right-20 size-52 rounded-full border-[2.2rem] border-white/12"
          aria-hidden
        />
        <Cara
          usuario={usuario}
          className="size-20 bg-white from-white to-white text-2xl text-[#0E5FD8]"
        />
        <h2 className="mt-4 font-heading text-xl leading-tight font-bold text-balance md:mt-auto md:pt-8">
          {usuario.nombre}
        </h2>
        <p className="mt-0.5 text-sm text-white/85">
          {perfil?.ficha.cargo ?? usuario.roles.join(', ')}
        </p>
        <p className="mt-3 text-sm break-words text-white/85">
          {perfil
            ? [perfil.ficha.empresa, perfil.ficha.sede, perfil.ficha.area]
                .filter(Boolean)
                .map((dato) => (
                  <span key={dato} className="block">
                    {dato}
                  </span>
                ))
            : usuario.correo}
        </p>
      </section>

      <div className="flex min-w-0 flex-col gap-5">
        <section aria-labelledby="a-cargo">
          <h2 id="a-cargo" className="font-heading text-lg font-bold">
            Lo que tienes a tu cargo
          </h2>
          <ul className="mt-1 divide-y">
            {equipos.slice(0, EQUIPOS_A_LA_VISTA).map((e) => {
              const Icono = e.categoria === 'MOVIL' ? Smartphone : Laptop
              const contenido = (
                <>
                  <Icono className="size-5 shrink-0 text-primary" aria-hidden />
                  <span className="min-w-0 flex-1 truncate">
                    {[e.tipo, e.etiqueta].filter(Boolean).join(' ')}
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
                    <div className={clase}>{contenido}</div>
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
          {equipos.length > EQUIPOS_A_LA_VISTA && (
            <p className="mt-1 text-xs text-muted-foreground">
              Tienes {equipos.length} equipos; están todos en Inicio.
            </p>
          )}
        </section>

        <section aria-labelledby="avisame">
          <h2 id="avisame" className="font-heading text-lg font-bold">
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
              {perfil.teamsDisponible && (
                <Interruptor
                  titulo="Teams"
                  activo={perfil.avisarTeams}
                  ocupado={avisos.isPending}
                  alCambiar={(teams) => avisos.mutate({ correo: perfil.avisarCorreo, teams })}
                />
              )}
            </>
          )}
        </section>

        <div role="radiogroup" aria-label="Tema" className="flex items-center gap-1 text-sm">
          <span className="mr-auto font-heading text-lg font-bold">Tema</span>
          {TEMAS.map(({ valor, titulo }) => (
            <button
              key={valor}
              type="button"
              role="radio"
              aria-checked={tema === valor}
              onClick={() => {
                setTema(valor)
                guardarApariencia(valor)
              }}
              className={cn(
                'min-h-10 rounded-full px-3.5 outline-none focus-visible:ring-2 focus-visible:ring-ring',
                tema === valor
                  ? 'bg-primary font-medium text-primary-foreground'
                  : 'text-muted-foreground hover:bg-accent',
              )}
            >
              {titulo}
            </button>
          ))}
        </div>

        <div className="mt-auto flex flex-wrap items-center gap-2 border-t pt-4">
          <Button asChild variant="outline">
            <Link to="/configuracion" onClick={alCerrar}>
              <Settings aria-hidden />
              Configuración
            </Link>
          </Button>
          <Button variant="outline" onClick={salir}>
            <LogOut aria-hidden />
            Cerrar sesión
          </Button>
          {perfil?.ultimoIngreso && (
            <span className="text-xs text-muted-foreground sm:ml-auto">
              Último ingreso: {fechaHora(perfil.ultimoIngreso)}
            </span>
          )}
        </div>
      </div>
    </div>
  )
}

function Interruptor({
  titulo,
  activo,
  ocupado,
  alCambiar,
}: {
  titulo: string
  activo: boolean
  ocupado: boolean
  alCambiar: (activo: boolean) => void
}) {
  return (
    <label className="flex min-h-10 cursor-pointer items-center justify-between text-sm">
      {titulo}
      <Switch checked={activo} disabled={ocupado} onCheckedChange={alCambiar} />
    </label>
  )
}
