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
} from 'lucide-react'
import { PanelLateral } from '@/compartido/panel'
import { Button } from '@/components/ui/button'
import { SheetDescription, SheetHeader, SheetTitle } from '@/components/ui/sheet'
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
  mantenimiento: Wrench,
  vacacion: TreePalm,
  licencia: AppWindow,
}

/** Los avisos, del más nuevo al más antiguo: se abre desde la campana de la barra */
export function PanelDeAvisos({ abierto, alCerrar }: { abierto: boolean; alCerrar: () => void }) {
  return (
    <PanelLateral abierto={abierto} alCerrar={alCerrar}>
      <TodosLosAvisos alAbrir={alCerrar} />
    </PanelLateral>
  )
}

function TodosLosAvisos({ alAbrir }: { alAbrir: () => void }) {
  const [soloSinLeer, setSoloSinLeer] = useState(false)
  const { avisos, sinLeer, consulta } = useAvisos(soloSinLeer)
  const leerTodos = useLeerTodos()
  return (
    <>
      <SheetHeader className="border-b pr-12">
        <SheetTitle className="font-heading text-xl font-semibold">Avisos</SheetTitle>
        <SheetDescription>{sinLeer ? `${sinLeer} sin leer` : 'Ya leíste todo.'}</SheetDescription>
        <div className="flex flex-wrap items-center gap-1">
          {[false, true].map((valor) => (
            <Button
              key={String(valor)}
              size="sm"
              variant={soloSinLeer === valor ? 'secondary' : 'ghost'}
              aria-pressed={soloSinLeer === valor}
              onClick={() => setSoloSinLeer(valor)}
            >
              {valor ? 'Sin leer' : 'Todo'}
            </Button>
          ))}
          {sinLeer > 0 && (
            <Button
              size="sm"
              variant="link"
              className="ml-auto"
              disabled={leerTodos.isPending}
              onClick={() => leerTodos.mutate()}
            >
              Marcar como leído
            </Button>
          )}
        </div>
      </SheetHeader>
      <div className="min-h-0 flex-1 overflow-y-auto px-4 pb-4">
        {consulta.isError ? (
          <p role="alert" className="py-6 text-sm text-muted-foreground">
            {ErrorApi.desde(consulta.error).message}
          </p>
        ) : (
          <ul className="divide-y">
            {avisos.map((a) => (
              <li key={a.id}>
                <FilaAviso aviso={a} alAbrir={alAbrir} />
              </li>
            ))}
          </ul>
        )}
        {consulta.data && avisos.length === 0 && (
          <p className="py-6 text-sm text-muted-foreground">No te falta leer ninguno.</p>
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
      className="-mx-2 flex w-[calc(100%+1rem)] gap-3 rounded-xl px-2 py-2.5 text-left outline-none hover:bg-accent focus-visible:ring-2 focus-visible:ring-ring"
    >
      <Icono className="mt-0.5 size-5 shrink-0 text-primary" aria-hidden />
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
