import { useState } from 'react'
import { useMutation, useQueryClient } from '@tanstack/react-query'
import {
  ChevronRight,
  Mail,
  MessageSquare,
  Monitor,
  Moon,
  Signature,
  Sun,
  type LucideIcon,
} from 'lucide-react'
import { toast } from 'sonner'
import { SheetHeader, SheetTitle } from '@/components/ui/sheet'
import { Skeleton } from '@/components/ui/skeleton'
import { Switch } from '@/components/ui/switch'
import { api, ErrorApi } from '@/nucleo/api'
import { aparienciaGuardada, guardarApariencia, type Apariencia } from '@/nucleo/apariencia'
import { useSesion } from '@/nucleo/sesion'
import { usePerfil, type Perfil } from './perfil'

const TEMAS: { valor: Apariencia; titulo: string; icono: LucideIcon }[] = [
  { valor: 'light', titulo: 'Claro', icono: Sun },
  { valor: 'dark', titulo: 'Oscuro', icono: Moon },
  { valor: 'system', titulo: 'Sistema', icono: Monitor },
]

/** Todo lo que cada quien puede cambiar: el tema, por dónde le avisan y su firma de correo */
export function Configuracion({ alAbrirFirma }: { alAbrirFirma: () => void }) {
  return (
    <>
      <SheetHeader className="border-b px-5 pr-12">
        <SheetTitle className="text-lg font-semibold">Configuración</SheetTitle>
      </SheetHeader>
      <div className="min-h-0 flex-1 space-y-5 overflow-y-auto px-5 pb-5">
        <section aria-labelledby="apariencia">
          <h2 id="apariencia" className="font-semibold">
            Apariencia
          </h2>
          <Tema />
        </section>
        <section aria-labelledby="mis-avisos">
          <h2 id="mis-avisos" className="font-semibold">
            Avisos
          </h2>
          <MisAvisos />
        </section>
        <section aria-labelledby="mi-firma">
          <h2 id="mi-firma" className="font-semibold">
            Firma de correo
          </h2>
          <button
            type="button"
            onClick={alAbrirFirma}
            className="mt-2 flex min-h-14 w-full items-center gap-3 rounded-xl border px-3 py-2 text-left text-sm transition-colors hover:border-primary/40 hover:bg-accent/50"
          >
            <Signature className="size-5 shrink-0 text-primary" aria-hidden />
            <span className="min-w-0 flex-1 leading-tight">
              <span className="block font-medium">Mi firma de correo</span>
              <span className="text-xs text-muted-foreground">Verla y copiarla a Outlook</span>
            </span>
            <ChevronRight className="size-4 text-muted-foreground" aria-hidden />
          </button>
        </section>
      </div>
    </>
  )
}

function Tema() {
  const [tema, setTema] = useState(aparienciaGuardada)
  return (
    <div
      role="radiogroup"
      aria-labelledby="apariencia"
      className="mt-2 grid grid-cols-3 gap-1 rounded-xl bg-muted p-1"
    >
      {TEMAS.map(({ valor, titulo, icono: Icono }) => (
        <label
          key={valor}
          className="flex min-h-10 cursor-pointer items-center justify-center gap-2 rounded-lg text-sm font-medium has-checked:bg-card has-checked:text-primary has-checked:shadow-xs has-focus-visible:ring-2 has-focus-visible:ring-ring"
        >
          <input
            type="radio"
            name="tema"
            checked={tema === valor}
            onChange={() => {
              guardarApariencia(valor)
              setTema(valor)
            }}
            className="sr-only"
          />
          <Icono className="size-4.5" aria-hidden />
          {titulo}
        </label>
      ))}
    </div>
  )
}

/** Por dónde llegan los avisos, además de la campana. Teams solo sale si está configurado en el servidor */
function MisAvisos() {
  const { usuario } = useSesion()
  const cliente = useQueryClient()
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
  if (consulta.isError)
    return (
      <p role="alert" className="mt-1 text-sm text-muted-foreground">
        {ErrorApi.desde(consulta.error).message}
      </p>
    )
  if (!perfil) return <Skeleton className="mt-2 h-24" />
  return (
    <>
      <p className="mt-0.5 text-sm text-pretty text-muted-foreground">
        Siempre los ves en la campana. También te los podemos enviar por:
      </p>
      <div className="mt-2 divide-y rounded-xl border px-3">
        <Interruptor
          icono={Mail}
          titulo="Correo"
          nota={perfil.ficha.correo ?? usuario.correo ?? undefined}
          activo={perfil.avisarCorreo}
          ocupado={avisos.isPending}
          alCambiar={(correo) => avisos.mutate({ correo, teams: perfil.avisarTeams })}
        />
        {perfil.teamsDisponible && (
          <Interruptor
            icono={MessageSquare}
            titulo="Teams"
            nota="Un mensaje en tu chat"
            activo={perfil.avisarTeams}
            ocupado={avisos.isPending}
            alCambiar={(teams) => avisos.mutate({ correo: perfil.avisarCorreo, teams })}
          />
        )}
      </div>
    </>
  )
}

function Interruptor({
  icono: Icono,
  titulo,
  nota,
  activo,
  ocupado,
  alCambiar,
}: {
  icono: LucideIcon
  titulo: string
  nota?: string
  activo: boolean
  ocupado: boolean
  alCambiar: (activo: boolean) => void
}) {
  return (
    <label className="flex min-h-14 cursor-pointer items-center gap-3 py-2 text-sm">
      <Icono className="size-5 shrink-0 text-primary" aria-hidden />
      <span className="min-w-0 flex-1 leading-tight">
        <span className="block font-medium">{titulo}</span>
        {nota && <span className="block truncate text-xs text-muted-foreground">{nota}</span>}
      </span>
      <Switch aria-label={titulo} checked={activo} disabled={ocupado} onCheckedChange={alCambiar} />
    </label>
  )
}
