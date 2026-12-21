import { useState } from 'react'
import { useQuery } from '@tanstack/react-query'
import { Ban, ChevronRight, MoreHorizontal, Pencil } from 'lucide-react'
import { toast } from 'sonner'
import { Button } from '@/components/ui/button'
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog'
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
} from '@/components/ui/dropdown-menu'
import { Skeleton } from '@/components/ui/skeleton'
import { Textarea } from '@/components/ui/textarea'
import { Campo } from '@/compartido/panel'
import { api, ErrorApi } from '@/nucleo/api'
import { fecha } from '@/nucleo/formato'
import { cn } from '@/lib/utils'
import {
  API_MANTENIMIENTOS,
  ESTADOS_INFORME,
  ESTADOS_PROGRAMACION,
  TIPOS,
  TONOS,
  type DetalleProgramacion,
  type ItemProgramacion,
} from './modelo'
import { Avance } from './avance'
import { ProgramarMantenimiento } from './programar'

const claveProgramacion = (id: number) => ['mantenimientos', 'programacion', id]

/** La programación abierta: sus datos, su avance y sus equipos por día, con el informe de cada uno */
export function DetalleDeProgramacion({
  id,
  alAbrirInforme,
  alCambiar,
}: {
  id: number
  alAbrirInforme: (informe: number) => void
  alCambiar: () => void
}) {
  const consulta = useQuery({
    queryKey: claveProgramacion(id),
    queryFn: () => api.get<DetalleProgramacion>(`${API_MANTENIMIENTOS}/${id}`),
  })
  const [editando, setEditando] = useState(false)
  const [cancelando, setCancelando] = useState(false)
  const d = consulta.data

  if (consulta.isError) {
    return (
      <p className="p-6 text-sm text-muted-foreground" role="alert">
        {ErrorApi.desde(consulta.error).message}
      </p>
    )
  }
  if (!d) {
    return (
      <div className="flex flex-col gap-3 p-4">
        <Skeleton className="h-10 w-2/3" />
        <Skeleton className="h-6 w-full" />
        <Skeleton className="h-40 w-full" />
      </div>
    )
  }

  const estado = ESTADOS_PROGRAMACION[d.estado]
  const activos = d.equipos.filter((e) => e.estado !== 'CANCELADO')
  const dias = [...new Set(d.equipos.map((e) => e.fecha))].sort()
  const cerrada = d.estado === 'CANCELADA' || d.estado === 'COMPLETADA'

  return (
    <div className="flex min-h-0 flex-1 flex-col">
      <header className="flex flex-col gap-2 border-b px-4 py-3 pr-12 lg:pr-4">
        <div className="flex items-start gap-2">
          <div className="min-w-0 flex-1">
            <p className="font-mono text-xs text-muted-foreground">{d.codigo}</p>
            <h2 className="text-base font-semibold text-balance">{d.nombre}</h2>
          </div>
          <span
            className={cn(
              'mt-0.5 shrink-0 rounded-full px-2 py-0.5 text-xs font-medium',
              TONOS[estado.tono],
            )}
          >
            {estado.nombre}
          </span>
          {d.puedeEditar && !cerrada && (
            <DropdownMenu>
              <DropdownMenuTrigger asChild>
                <Button variant="ghost" size="icon" className="-mr-2 size-8">
                  <MoreHorizontal aria-hidden />
                  <span className="sr-only">Más acciones</span>
                </Button>
              </DropdownMenuTrigger>
              <DropdownMenuContent align="end">
                <DropdownMenuItem onSelect={() => setEditando(true)}>
                  <Pencil aria-hidden />
                  Editar
                </DropdownMenuItem>
                <DropdownMenuItem variant="destructive" onSelect={() => setCancelando(true)}>
                  <Ban aria-hidden />
                  Cancelar programación
                </DropdownMenuItem>
              </DropdownMenuContent>
            </DropdownMenu>
          )}
        </div>
        <p className="text-sm text-muted-foreground">
          {TIPOS[d.tipo] ?? d.tipo} · {fecha(d.fechaInicio)} al {fecha(d.fechaFin)} · {d.tecnico}
        </p>
        <Avance estados={activos.map((e) => e.estado)} />
      </header>

      <div className="min-h-0 flex-1 overflow-y-auto">
        {d.motivoCancelacion && (
          <p className="mx-4 mt-3 rounded-lg bg-muted px-3 py-2 text-sm">
            Cancelada: “{d.motivoCancelacion}”
          </p>
        )}
        {d.mensaje && (
          <p className="mx-4 mt-3 rounded-lg border-l-2 bg-muted/50 px-3 py-2 text-sm text-pretty whitespace-pre-line text-muted-foreground">
            {d.mensaje}
          </p>
        )}
        {dias.map((dia) => (
          <section key={dia} className="mt-3">
            <h3 className="px-4 pb-1 text-xs font-medium tracking-wide text-muted-foreground uppercase">
              {fecha(dia)}
            </h3>
            <ul>
              {d.equipos
                .filter((e) => e.fecha === dia)
                .map((e) => (
                  <FilaEquipo
                    key={e.mantenimientoId}
                    e={e}
                    atiende={d.puedeAtender}
                    alAbrir={() => alAbrirInforme(e.mantenimientoId)}
                  />
                ))}
            </ul>
          </section>
        ))}
        <p className="px-4 py-4 text-xs text-muted-foreground">
          Programada {d.creadoPor ? `por ${d.creadoPor} ` : ''}el {fecha(d.creadoEn)}.
        </p>
      </div>

      {editando && (
        <ProgramarMantenimiento
          editar={d}
          alCerrar={() => setEditando(false)}
          alGuardar={() => {
            setEditando(false)
            void consulta.refetch()
            alCambiar()
          }}
        />
      )}
      {cancelando && (
        <Cancelar
          d={d}
          alCerrar={() => setCancelando(false)}
          alTerminar={() => {
            void consulta.refetch()
            alCambiar()
          }}
        />
      )}
    </div>
  )
}

function FilaEquipo({
  e,
  atiende,
  alAbrir,
}: {
  e: ItemProgramacion
  atiende: boolean
  alAbrir: () => void
}) {
  const estado = ESTADOS_INFORME[e.estado]
  const porHacer = atiende && (e.estado === 'PENDIENTE' || e.estado === 'RECHAZADO')
  return (
    <li className="border-t first:border-t-0">
      <button
        type="button"
        onClick={alAbrir}
        disabled={e.estado === 'CANCELADO'}
        className="flex w-full items-center gap-3 px-4 py-2 text-left transition-colors hover:bg-muted/60 disabled:opacity-60"
      >
        <span className="min-w-0 flex-1">
          <span className="block truncate text-sm">
            <span className="font-mono text-xs">{e.etiqueta}</span>{' '}
            <span className="text-muted-foreground">{e.descripcion}</span>
          </span>
          <span className="block truncate text-xs text-muted-foreground">
            {[e.persona ?? 'Sin usuario', e.sede].filter(Boolean).join(' · ')}
          </span>
        </span>
        {porHacer ? (
          <span className="shrink-0 rounded-md bg-primary px-2 py-1 text-xs font-medium text-primary-foreground">
            {e.estado === 'RECHAZADO' ? 'Corregir' : 'Llenar informe'}
          </span>
        ) : (
          <span
            className={cn(
              'shrink-0 rounded-full px-2 py-0.5 text-[11px] font-medium',
              TONOS[estado.tono],
            )}
          >
            {estado.nombre}
          </span>
        )}
        <ChevronRight className="size-4 shrink-0 text-muted-foreground" aria-hidden />
      </button>
    </li>
  )
}

function Cancelar({
  d,
  alCerrar,
  alTerminar,
}: {
  d: DetalleProgramacion
  alCerrar: () => void
  alTerminar: () => void
}) {
  const [motivo, setMotivo] = useState('')
  const [error, setError] = useState<string | null>(null)
  const [enviando, setEnviando] = useState(false)
  const pendientes = d.equipos.filter(
    (e) => e.estado === 'PENDIENTE' || e.estado === 'RECHAZADO',
  ).length

  const cancelar = async () => {
    setEnviando(true)
    try {
      await api.post(`${API_MANTENIMIENTOS}/${d.id}/cancelar`, { motivo: motivo.trim() })
      toast.success('Programación cancelada.')
      alTerminar()
      alCerrar()
    } catch (e) {
      const err = ErrorApi.desde(e)
      setError(err.errores.motivo ?? err.message)
    } finally {
      setEnviando(false)
    }
  }

  return (
    <Dialog open onOpenChange={(a) => !a && alCerrar()}>
      <DialogContent>
        <DialogHeader>
          <DialogTitle>Cancelar {d.codigo}</DialogTitle>
          <DialogDescription className="text-pretty">
            {pendientes > 0
              ? `Se cancelan ${pendientes === 1 ? 'el informe' : `los ${pendientes} informes`} sin llenar o rechazados. Los enviados o firmados se quedan como están.`
              : 'Los informes que ya se enviaron se quedan como están.'}
          </DialogDescription>
        </DialogHeader>
        <Campo etiqueta="Motivo" htmlFor="cancelar-motivo" error={error ?? undefined}>
          <Textarea
            id="cancelar-motivo"
            rows={3}
            maxLength={500}
            value={motivo}
            aria-invalid={!!error || undefined}
            onChange={(e) => {
              setMotivo(e.target.value)
              setError(null)
            }}
          />
        </Campo>
        <DialogFooter>
          <Button variant="outline" onClick={alCerrar}>
            Volver
          </Button>
          <Button variant="destructive" disabled={enviando} onClick={() => void cancelar()}>
            {enviando ? 'Cancelando…' : 'Cancelar programación'}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  )
}
