import { useState } from 'react'
import { useMutation, useQueryClient } from '@tanstack/react-query'
import { Mail, MessageSquare, Monitor, Moon, Signature, Sun, type LucideIcon } from 'lucide-react'
import { toast } from 'sonner'
import { Skeleton } from '@/components/ui/skeleton'
import { Switch } from '@/components/ui/switch'
import { api, ErrorApi } from '@/nucleo/api'
import { aparienciaGuardada, guardarApariencia, type Apariencia } from '@/nucleo/apariencia'
import { ContenidoDeFila, FILA_DE_CUENTA } from './fila-de-cuenta'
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
      <Tema />
      <MisAvisos />
      <button type="button" onClick={alAbrirFirma} className={FILA_DE_CUENTA}>
        <ContenidoDeFila
          icono={Signature}
          tono="violeta"
          titulo="Mi firma de correo"
          nota="Copiarla a Outlook"
        />
      </button>
    </>
  )
}

function Tema() {
  const [tema, setTema] = useState(aparienciaGuardada)
  return (
    <div
      role="radiogroup"
      aria-label="Apariencia"
      className="mb-2 grid grid-cols-3 gap-1 rounded-full bg-foreground/6 p-1"
    >
      {TEMAS.map(({ valor, titulo, icono: Icono }) => (
        <label
          key={valor}
          className="flex min-h-10 cursor-pointer items-center justify-center gap-2 rounded-full text-sm font-medium has-checked:bg-card has-checked:text-primary has-checked:shadow-xs has-[:focus-visible]:ring-2 has-[:focus-visible]:ring-ring"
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
      <p role="alert" className="px-2.5 py-2 text-sm text-muted-foreground">
        {ErrorApi.desde(consulta.error).message}
      </p>
    )
  if (!perfil) return <Skeleton className="my-1 h-12 rounded-2xl" />
  return (
    <>
      <Interruptor
        icono={Mail}
        titulo="Avisos por correo"
        activo={perfil.avisarCorreo}
        ocupado={avisos.isPending}
        alCambiar={(correo) => avisos.mutate({ correo, teams: perfil.avisarTeams })}
      />
      {perfil.teamsDisponible && (
        <Interruptor
          icono={MessageSquare}
          titulo="Avisos por Teams"
          activo={perfil.avisarTeams}
          ocupado={avisos.isPending}
          alCambiar={(teams) => avisos.mutate({ correo: perfil.avisarCorreo, teams })}
        />
      )}
    </>
  )
}

function Interruptor({
  icono,
  titulo,
  activo,
  ocupado,
  alCambiar,
}: {
  icono: LucideIcon
  titulo: string
  activo: boolean
  ocupado: boolean
  alCambiar: (activo: boolean) => void
}) {
  return (
    <label className={FILA_DE_CUENTA}>
      <ContenidoDeFila icono={icono} tono="verde" titulo={titulo} nota="Además de la campana">
        <Switch
          aria-label={titulo}
          checked={activo}
          disabled={ocupado}
          onCheckedChange={alCambiar}
        />
      </ContenidoDeFila>
    </label>
  )
}
