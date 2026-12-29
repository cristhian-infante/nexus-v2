import { useId, useRef, useState } from 'react'
import { useQuery, useQueryClient } from '@tanstack/react-query'
import { ArrowRight, ChevronLeft, RotateCcw } from 'lucide-react'
import { toast } from 'sonner'
import { Button } from '@/components/ui/button'
import { Skeleton } from '@/components/ui/skeleton'
import { Textarea } from '@/components/ui/textarea'
import { Campo, Opciones } from '@/compartido/panel'
import { cn } from '@/lib/utils'
import { api, ErrorApi } from '@/nucleo/api'
import { fechaHora } from '@/nucleo/formato'
import { MovimientosDeshechos } from './deshechos'
import {
  API_AUDITORIA,
  cuantosMovimientos,
  type DatoAnterior,
  type Movimiento,
  type MovimientosADeshacer,
  type VersionAnterior,
} from './modelo'

type Momento = 'antes' | 'despues'

/** El dato de hoy y al que vuelve */
const DeHoyAAntes = ({ d, detras }: { d: DatoAnterior; detras?: string }) => (
  <span className="flex flex-wrap items-center gap-x-2">
    <span className="break-all text-muted-foreground">{d.actual?.trim() || 'vacío'}</span>
    <ArrowRight className="size-3.5 shrink-0 text-muted-foreground" aria-label="vuelve a" />
    <span className="font-medium break-all">
      {d.anterior?.trim() || 'vacío'}
      {detras}
    </span>
  </span>
)

/**
 * Volver un registro a como estaba: se ve cada dato de hoy junto al anterior y se eligen los que vuelven. Un equipo
 * también vuelve a su estado, deshaciendo las devoluciones y bajas que se registraron después.
 */
export function VolverAVersion({ m, alCerrar }: { m: Movimiento; alCerrar: () => void }) {
  const queryClient = useQueryClient()
  // Al registrarse no había nada antes
  const alta = m.accion === 'CREO'
  const [momento, setMomento] = useState<Momento>(alta ? 'despues' : 'antes')
  const [marcados, setMarcados] = useState<ReadonlySet<string> | null>(null)
  const [guardando, setGuardando] = useState(false)
  const [sinDeshacer, setSinDeshacer] = useState(false)
  const [motivo, setMotivo] = useState('')
  const [errorDelMotivo, setErrorDelMotivo] = useState<string>()
  const campoDelMotivo = useRef<HTMLTextAreaElement>(null)
  const idMotivo = useId()
  const antes = momento === 'antes'
  const consulta = useQuery({
    queryKey: ['seguridad', 'auditoria', 'version', m.id, antes],
    queryFn: () =>
      api.get<VersionAnterior>(`${API_AUDITORIA}/${m.id}/version`, { antes: String(antes) }),
    staleTime: 0,
    gcTime: 0,
  })
  const movimientos = consulta.data?.movimientos ?? null
  const deshacer = !!movimientos && !movimientos.bloqueo && !sinDeshacer
  // El estado y el motivo de baja se ven arriba, con lo que se deshace para que vuelvan
  const datos = (consulta.data?.datos ?? []).filter(
    (d) => !movimientos?.cambios.some((c) => c.campo === d.campo),
  )
  const vuelven = datos.filter((d) => !d.motivo)
  // Antes de este cambio: se propone lo que este cambio tocó; lo que cambió después se marca aparte
  const deEsteCambio = new Set(m.cambios.map((c) => c.campo))
  const propuestos = new Set(
    vuelven.filter((d) => !antes || deEsteCambio.has(d.campo)).map((d) => d.grupo),
  )
  const elegidos =
    marcados ?? new Set(vuelven.filter((d) => propuestos.has(d.grupo)).map((d) => d.campo))

  /** Los de un mismo grupo dependen uno del otro (la marca y el modelo): se marcan juntos */
  const marcar = (dato: DatoAnterior, si: boolean) => {
    const nuevos = new Set(elegidos)
    for (const d of vuelven.filter((x) => x.grupo === dato.grupo)) {
      if (si) nuevos.add(d.campo)
      else nuevos.delete(d.campo)
    }
    setMarcados(nuevos)
  }

  const conError = (error: string) => {
    setErrorDelMotivo(error)
    campoDelMotivo.current?.focus()
    // El aviso sale debajo del campo: que también se vea
    requestAnimationFrame(() =>
      campoDelMotivo.current?.closest('[data-con-error]')?.scrollIntoView?.({ block: 'nearest' }),
    )
  }

  const restaurar = async () => {
    if (deshacer && motivo.trim().length < 5) {
      conError('Escribe por qué se restaura.')
      return
    }
    setGuardando(true)
    try {
      const { restaurados } = await api.post<{ restaurados: number }>(
        `${API_AUDITORIA}/${m.id}/restaurar`,
        { antes, campos: [...elegidos], ...(deshacer && { deshacer, motivo: motivo.trim() }) },
      )
      toast.success(
        deshacer
          ? `${m.registro} volvió a como estaba. En su historial queda una sola línea con lo que cambió.`
          : `${m.registro}: ${restaurados === 1 ? 'un dato restaurado' : `${restaurados} datos restaurados`}. Queda como un cambio más en su historial.`,
      )
      void queryClient.invalidateQueries()
      alCerrar()
    } catch (e) {
      const error = ErrorApi.desde(e)
      if (error.errores.motivo) conError(error.errores.motivo)
      else toast.error(error.errores.general ?? error.message)
      setGuardando(false)
    }
  }

  return (
    <div className="flex min-h-0 flex-1 flex-col">
      <header className="flex items-start gap-2 border-b p-4 pr-14 lg:pr-4">
        <Button
          variant="ghost"
          size="icon"
          className="-ml-2 size-8"
          aria-label="Volver al movimiento"
          onClick={alCerrar}
        >
          <ChevronLeft aria-hidden />
        </Button>
        <div className="min-w-0 flex-1">
          <h2 className="font-semibold break-words">Restaurar {m.registro}</h2>
          <p className="text-sm text-muted-foreground tabular-nums">
            Como estaba el {fechaHora(m.fecha)}
          </p>
        </div>
      </header>
      <div className="flex min-h-0 flex-1 flex-col gap-4 overflow-y-auto p-4 text-sm">
        {!alta && (
          <Opciones<Momento>
            nombre="momento"
            valor={momento}
            opciones={[
              { valor: 'antes', titulo: 'Antes de este cambio' },
              { valor: 'despues', titulo: 'Después de este cambio' },
            ]}
            alElegir={(valor) => {
              setMomento(valor)
              setMarcados(null)
              setSinDeshacer(false)
            }}
          />
        )}
        {consulta.isError ? (
          <p role="alert" className="text-muted-foreground">
            {ErrorApi.desde(consulta.error).message}
          </p>
        ) : !consulta.data ? (
          <Skeleton className="h-32 w-full" />
        ) : consulta.data.motivo ? (
          <p className="text-pretty text-muted-foreground">{consulta.data.motivo}</p>
        ) : datos.length === 0 && !movimientos ? (
          <p className="text-pretty text-muted-foreground">
            Hoy está igual que entonces: no hay nada que restaurar.
          </p>
        ) : (
          <>
            {movimientos && (
              <Movimientos
                m={movimientos}
                deshacer={deshacer}
                alCambiar={(si) => setSinDeshacer(!si)}
              />
            )}
            {movimientos && datos.length > 0 && (
              <h3 className="-mb-2 font-medium">Datos de la ficha</h3>
            )}
            {datos.length > 0 && (
              <ul className="divide-y rounded-lg border">
                {datos.map((d) => {
                  const juntos = vuelven.filter((x) => x.grupo === d.grupo && x.campo !== d.campo)
                  return (
                    <li key={d.campo}>
                      <label
                        className={cn(
                          'flex items-start gap-3 px-3 py-2.5',
                          !d.motivo && 'cursor-pointer hover:bg-muted/50',
                        )}
                      >
                        <input
                          type="checkbox"
                          className="mt-0.5 size-4 shrink-0 accent-primary"
                          aria-label={d.etiqueta}
                          checked={!d.motivo && elegidos.has(d.campo)}
                          disabled={!!d.motivo}
                          onChange={(e) => marcar(d, e.target.checked)}
                        />
                        <span className="min-w-0 flex-1">
                          <span className="block text-xs text-muted-foreground">{d.etiqueta}</span>
                          {!(d.motivo && d.actual === null && d.anterior === null) && (
                            <DeHoyAAntes d={d} />
                          )}
                          {d.motivo ? (
                            <span className="block text-xs text-amber-800 dark:text-amber-300">
                              {d.motivo}
                            </span>
                          ) : (
                            juntos.length > 0 && (
                              <span className="block text-xs text-muted-foreground">
                                Va junto con{' '}
                                {juntos.map((x) => x.etiqueta.toLowerCase()).join(', ')}.
                              </span>
                            )
                          )}
                        </span>
                      </label>
                    </li>
                  )
                })}
              </ul>
            )}
            {deshacer && (
              <Campo etiqueta="Motivo" htmlFor={idMotivo} error={errorDelMotivo}>
                <Textarea
                  id={idMotivo}
                  ref={campoDelMotivo}
                  rows={2}
                  maxLength={500}
                  aria-invalid={!!errorDelMotivo}
                  placeholder="Por qué se restaura: queda en el historial"
                  value={motivo}
                  onChange={(e) => {
                    setMotivo(e.target.value)
                    setErrorDelMotivo(undefined)
                  }}
                />
              </Campo>
            )}
          </>
        )}
      </div>
      {(vuelven.length > 0 || (movimientos && !movimientos.bloqueo)) && (
        <footer className="border-t p-3">
          <Button
            className="w-full"
            disabled={guardando || (!deshacer && elegidos.size === 0)}
            onClick={() => void restaurar()}
          >
            <RotateCcw aria-hidden />
            {guardando
              ? 'Restaurando…'
              : !deshacer
                ? 'Restaurar lo marcado'
                : movimientos.deshace.length > 0
                  ? `Restaurar y deshacer ${cuantosMovimientos(movimientos.deshace.length)}`
                  : 'Restaurar'}
          </Button>
        </footer>
      )}
    </div>
  )
}

/** Cómo queda el equipo, qué se deshace para eso y qué sigue igual */
function Movimientos({
  m,
  deshacer,
  alCambiar,
}: {
  m: MovimientosADeshacer
  deshacer: boolean
  alCambiar: (si: boolean) => void
}) {
  return (
    <section aria-label="Movimientos posteriores" className="flex flex-col gap-4">
      {m.cambios.length > 0 && (
        <div className={cn(!deshacer && 'opacity-60')}>
          <h3 className="mb-1.5 font-medium">Así queda el equipo</h3>
          <dl className="flex flex-col gap-1.5">
            {m.cambios.map((d) => (
              <div key={d.campo}>
                <dt className="text-xs text-muted-foreground">{d.etiqueta}</dt>
                <dd>
                  <DeHoyAAntes
                    d={d}
                    detras={
                      d.anterior === 'Asignado' && m.asignadoA ? ` a ${m.asignadoA}` : undefined
                    }
                  />
                </dd>
              </div>
            ))}
          </dl>
        </div>
      )}
      {m.bloqueo ? (
        <p className="rounded-lg bg-amber-500/12 px-3 py-2 text-pretty text-amber-900 dark:text-amber-200">
          No puede volver a ese estado. {m.bloqueo}
        </p>
      ) : (
        <label className="flex cursor-pointer items-start gap-3 rounded-lg border px-3 py-2.5 hover:bg-muted/50">
          <input
            type="checkbox"
            className="mt-0.5 size-4 shrink-0 accent-primary"
            checked={deshacer}
            onChange={(e) => alCambiar(e.target.checked)}
          />
          <span className="min-w-0 flex-1">
            <span className="block font-medium">Deshacer lo que se registró después</span>
            <span className="block text-xs text-pretty text-muted-foreground">
              Lo que nadie firmó va a la papelera. Lo firmado queda anulado y se avisa a quien
              firmó.
            </span>
          </span>
        </label>
      )}
      {(deshacer || m.bloqueo) && m.deshace.length > 0 && (
        <div>
          <h3 className="mb-1.5 font-medium">
            {m.bloqueo ? 'Lo que se registró después' : 'Se deshace, del último al primero'}
          </h3>
          <MovimientosDeshechos movimientos={m.deshace} />
        </div>
      )}
      {deshacer && m.sigue.length > 0 && (
        <div>
          <h3 className="mb-1.5 font-medium">Vuelve o sigue igual</h3>
          <ul className="flex list-disc flex-col gap-1 pl-4 text-pretty text-muted-foreground">
            {m.sigue.map((texto) => (
              <li key={texto}>{texto}</li>
            ))}
          </ul>
        </div>
      )}
    </section>
  )
}
