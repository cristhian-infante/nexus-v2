import { useState } from 'react'
import { useQuery } from '@tanstack/react-query'
import { Link } from '@tanstack/react-router'
import {
  ArrowLeft,
  ChevronRight,
  FileSignature,
  Laptop,
  Mail,
  MapPin,
  UserRound,
} from 'lucide-react'
import { SheetDescription, SheetHeader, SheetTitle } from '@/components/ui/sheet'
import { IconoDeEquipo } from '@/compartido/icono-equipo'
import { useVistaRapida } from '@/compartido/vista-rapida'
import { nombreDeEquipo, type MiEquipo } from '@/paginas/inicio-modelo'
import { api } from '@/nucleo/api'
import { useSesion } from '@/nucleo/sesion'
import { usePendientes } from '@/paginas/pendientes'
import { Cara } from './cara'
import { legible } from './legible'
import { Portada } from './portada'

const FILA = 'flex min-h-13 w-full items-center gap-3 py-2 text-left text-sm hover:text-primary'
const CUADRO = 'grid size-9 shrink-0 place-items-center rounded-lg bg-accent text-primary'
const TARJETA =
  'flex min-w-0 items-center gap-3 rounded-xl border p-3 text-left text-sm transition-colors hover:border-primary/40 hover:bg-accent/50'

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

/** Mi perfil, en un panel al lado: quién soy y lo que tengo a mi cargo */
export function MiPerfil({ alCerrar }: { alCerrar: () => void }) {
  const { usuario } = useSesion()
  const { consulta: inicio } = usePendientes()
  const [vista, setVista] = useState<'resumen' | 'equipos'>('resumen')
  const ficha = usePerfil().data?.ficha
  const equipos = inicio.data?.misEquipos ?? []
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
    <>
      <Portada empresa={ficha?.empresa} />
      <SheetHeader className="-mt-4 flex-row items-start gap-3.5 px-5 pt-0 pb-2">
        <Cara usuario={usuario} className="-mt-5 size-22 text-2xl ring-4 ring-popover" />
        <div className="min-w-0 pt-0.5">
          <SheetTitle className="text-lg leading-tight font-semibold text-balance">
            {usuario.nombre}
          </SheetTitle>
          <SheetDescription>{puesto && legible(puesto)}</SheetDescription>
        </div>
      </SheetHeader>
      <div className="-mt-4 min-h-0 flex-1 overflow-y-auto px-5 pt-1 pb-5">
        {vista === 'resumen' && (
          <>
            <ul className="space-y-2 text-sm">
              {datos.map(({ icono: Icono, titulo, valor }) => (
                <li key={titulo} className="flex items-start gap-3">
                  <Icono role="img" aria-label={titulo} className="size-5 shrink-0 text-primary" />
                  <span className="min-w-0 break-words">{valor}</span>
                </li>
              ))}
            </ul>
            <h2 className="mt-5 font-semibold">Lo que tienes a tu cargo</h2>
            <div className="mt-2 grid grid-cols-2 gap-2.5">
              <button type="button" onClick={() => setVista('equipos')} className={TARJETA}>
                <span className={CUADRO}>
                  <Laptop className="size-5" aria-hidden />
                </span>
                <span className="min-w-0 leading-tight">
                  <span className="block text-xl font-semibold tabular-nums">{equipos.length}</span>
                  <span className="text-muted-foreground">
                    {equipos.length === 1 ? 'Equipo' : 'Equipos'}
                  </span>
                </span>
              </button>
              <Link
                to="/inventario/actas"
                search={{ vista: 'MIAS' } as never}
                onClick={alCerrar}
                className={TARJETA}
              >
                <span className={CUADRO}>
                  <FileSignature className="size-5" aria-hidden />
                </span>
                <span className="min-w-0 leading-tight">
                  <span className="block font-semibold">Actas</span>
                  <span
                    className={porFirmar ? 'font-medium text-primary' : 'text-muted-foreground'}
                  >
                    {porFirmar ? `${porFirmar} por firmar` : 'Ver las tuyas'}
                  </span>
                </span>
              </Link>
            </div>
          </>
        )}
        {vista === 'equipos' && (
          <>
            <Volver titulo="Tus equipos" alVolver={() => setVista('resumen')} />
            <MisEquipos equipos={equipos} alCerrar={alCerrar} />
          </>
        )}
      </div>
    </>
  )
}

function Volver({ titulo, alVolver }: { titulo: string; alVolver: () => void }) {
  return (
    <div className="-ml-2 flex items-center gap-1">
      <button
        type="button"
        autoFocus
        aria-label="Volver a tu perfil"
        onClick={alVolver}
        className="grid size-10 shrink-0 place-items-center rounded-lg hover:bg-muted"
      >
        <ArrowLeft className="size-5" aria-hidden />
      </button>
      <h2 className="font-semibold">{titulo}</h2>
    </div>
  )
}

function MisEquipos({ equipos, alCerrar }: { equipos: MiEquipo[]; alCerrar: () => void }) {
  const { puede } = useSesion()
  const { abrir } = useVistaRapida()
  const veFicha = puede('inventario.equipos.ver-detalle')
  if (equipos.length === 0)
    return <p className="mt-2 text-sm text-muted-foreground">No tienes equipos a tu cargo.</p>
  return (
    <ul className="mt-1 divide-y">
      {equipos.map((e) => {
        const contenido = (
          <>
            <span className={CUADRO}>
              <IconoDeEquipo tipo={e.tipo} />
            </span>
            <span className="min-w-0 flex-1 leading-tight">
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
                className={FILA}
              >
                {contenido}
              </button>
            )}
          </li>
        )
      })}
    </ul>
  )
}
