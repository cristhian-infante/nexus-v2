import { useState } from 'react'
import {
  AppWindow,
  Bell,
  FileCheck2,
  FileSignature,
  PackageX,
  Ticket,
  TreePalm,
  Wrench,
  type LucideIcon,
  CardSim,
} from 'lucide-react'
import { Button } from '@/components/ui/button'
import { cn } from '@/lib/utils'
import { ErrorApi } from '@/nucleo/api'
import { useAbrirAviso, useAvisos, useLeerTodos, type Aviso } from '@/nucleo/avisos'
import { haceCuanto } from './hace-cuanto'

/** El mismo ícono de su módulo en la barra */
const ICONOS: Record<string, LucideIcon> = {
  ticket: Ticket,
  solicitud: FileCheck2,
  acta: FileSignature,
  baja: PackageX,
  linea: CardSim,
  mantenimiento: Wrench,
  vacacion: TreePalm,
  licencia: AppWindow,
}

/** Los avisos, del más nuevo al más antiguo: salen de la campana de la barra */
export function MenuDeAvisos({ alAbrir }: { alAbrir: () => void }) {
  const [soloSinLeer, setSoloSinLeer] = useState(false)
  const { avisos, sinLeer, consulta } = useAvisos(soloSinLeer)
  const leerTodos = useLeerTodos()
  return (
    <>
      <div className="flex items-center gap-1 px-2.5 pt-1.5 pb-2">
        <h2 className="mr-auto text-base font-semibold">Avisos</h2>
        <Button
          size="sm"
          variant={soloSinLeer ? 'secondary' : 'ghost'}
          aria-pressed={soloSinLeer}
          onClick={() => setSoloSinLeer(!soloSinLeer)}
        >
          Sin leer
        </Button>
        {sinLeer > 0 && (
          <Button
            size="sm"
            variant="ghost"
            className="text-primary"
            disabled={leerTodos.isPending}
            onClick={() => leerTodos.mutate()}
          >
            Marcar como leídos
          </Button>
        )}
      </div>
      <div className="max-h-[min(30rem,65dvh)] overflow-y-auto">
        {consulta.isError ? (
          <p role="alert" className="px-2.5 py-6 text-sm text-muted-foreground">
            {ErrorApi.desde(consulta.error).message}
          </p>
        ) : (
          <ul>
            {avisos.map((a) => (
              <li key={a.id}>
                <FilaAviso aviso={a} alAbrir={alAbrir} />
              </li>
            ))}
          </ul>
        )}
        {consulta.data && avisos.length === 0 && (
          <p className="px-2.5 py-6 text-sm text-muted-foreground">
            {soloSinLeer ? 'No te falta leer ninguno.' : 'Aquí llegarán tus avisos.'}
          </p>
        )}
        {consulta.hasNextPage && (
          <Button
            variant="outline"
            className="mt-3 w-full"
            disabled={consulta.isFetchingNextPage}
            onClick={() => consulta.fetchNextPage()}
          >
            {consulta.isFetchingNextPage ? 'Buscando…' : 'Ver anteriores'}
          </Button>
        )}
      </div>
    </>
  )
}

function FilaAviso({ aviso, alAbrir }: { aviso: Aviso; alAbrir: () => void }) {
  const abrir = useAbrirAviso()
  const Icono = ICONOS[aviso.modulo] ?? Bell
  return (
    <button
      type="button"
      onClick={() => {
        alAbrir()
        abrir(aviso)
      }}
      className="flex w-full gap-3 rounded-[0.625rem] p-2.5 text-left outline-none hover:bg-accent focus-visible:ring-2 focus-visible:ring-ring"
    >
      <span className="grid size-8 shrink-0 place-items-center rounded-lg bg-accent text-primary">
        <Icono className="size-4.5" aria-hidden />
      </span>
      <span className="min-w-0 flex-1 text-sm">
        <span className={cn('block', !aviso.leida && 'font-semibold')}>{aviso.titulo}</span>
        <span className="block text-xs text-pretty text-muted-foreground">{aviso.mensaje}</span>
        <span className="block text-xs text-muted-foreground">{haceCuanto(aviso.creadaEn)}</span>
      </span>
      {!aviso.leida && (
        <span className="mt-1.5 size-2 shrink-0 rounded-full bg-primary">
          <span className="sr-only">Sin leer</span>
        </span>
      )}
    </button>
  )
}
