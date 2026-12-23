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
const A_LA_VISTA = 3

/** Los avisos que ya no piden nada o que cuentan qué cambió: los últimos en Inicio y todos en un panel */
export function LoQuePaso() {
  const { avisos, sinLeer } = useAvisos()
  const [todos, setTodos] = useState(false)
  if (avisos.length === 0) return null
  return (
    <section aria-labelledby="lo-que-paso" className="mt-6">
      <div className="flex items-center gap-3">
        <h2 id="lo-que-paso" className="font-heading text-xl font-bold">
          Lo que pasó
        </h2>
        {sinLeer > 0 && (
          <span className="text-sm text-muted-foreground tabular-nums">{sinLeer} sin leer</span>
        )}
        <Button variant="link" size="sm" className="ml-auto" onClick={() => setTodos(true)}>
          Ver todo
        </Button>
      </div>
      <ul className="mt-1 grid gap-x-6 md:grid-cols-3">
        {avisos.slice(0, A_LA_VISTA).map((a) => (
          <li key={a.id} className="min-w-0">
            <FilaAviso aviso={a} />
          </li>
        ))}
      </ul>
      <PanelLateral abierto={todos} alCerrar={() => setTodos(false)}>
        <TodosLosAvisos alAbrir={() => setTodos(false)} />
      </PanelLateral>
    </section>
  )
}

function TodosLosAvisos({ alAbrir }: { alAbrir: () => void }) {
  const [soloSinLeer, setSoloSinLeer] = useState(false)
  const { avisos, sinLeer, consulta } = useAvisos(soloSinLeer)
  const leerTodos = useLeerTodos()
  return (
    <>
      <SheetHeader className="border-b pr-12">
        <SheetTitle className="font-heading text-xl font-bold">Lo que pasó</SheetTitle>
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
                <FilaAviso aviso={a} completo alAbrir={alAbrir} />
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

function FilaAviso({
  aviso,
  completo = false,
  alAbrir,
}: {
  aviso: Aviso
  completo?: boolean
  alAbrir?: () => void
}) {
  const abrir = useAbrirAviso()
  const Icono = ICONOS[aviso.modulo] ?? Bell
  return (
    <button
      type="button"
      onClick={() => {
        alAbrir?.()
        abrir(aviso)
      }}
      className="-mx-2 flex w-[calc(100%+1rem)] gap-3 rounded-xl px-2 py-2.5 text-left outline-none hover:bg-accent focus-visible:ring-2 focus-visible:ring-ring"
    >
      <Icono className="mt-0.5 size-5 shrink-0 text-primary" aria-hidden />
      <span className="min-w-0 flex-1 text-sm">
        <span className={cn('block', !completo && 'truncate', !aviso.leida && 'font-semibold')}>
          {aviso.titulo}
        </span>
        <span
          className={cn(
            'text-xs text-muted-foreground',
            completo ? 'block text-pretty' : 'line-clamp-2',
          )}
        >
          {aviso.mensaje}
        </span>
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
