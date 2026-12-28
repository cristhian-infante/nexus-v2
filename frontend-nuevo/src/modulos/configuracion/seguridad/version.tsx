import { useState } from 'react'
import { useQuery, useQueryClient } from '@tanstack/react-query'
import { ArrowRight, ChevronLeft, RotateCcw } from 'lucide-react'
import { toast } from 'sonner'
import { Button } from '@/components/ui/button'
import { Skeleton } from '@/components/ui/skeleton'
import { Opciones } from '@/compartido/panel'
import { cn } from '@/lib/utils'
import { api, ErrorApi } from '@/nucleo/api'
import { fechaHora } from '@/nucleo/formato'
import { API_AUDITORIA, type DatoAnterior, type Movimiento, type VersionAnterior } from './modelo'

type Momento = 'antes' | 'despues'

/** Volver un registro a como estaba: se ve cada dato de hoy junto al anterior y se eligen los que vuelven */
export function VolverAVersion({ m, alCerrar }: { m: Movimiento; alCerrar: () => void }) {
  const queryClient = useQueryClient()
  // Al registrarse no había nada antes
  const alta = m.accion === 'CREO'
  const [momento, setMomento] = useState<Momento>(alta ? 'despues' : 'antes')
  const [marcados, setMarcados] = useState<ReadonlySet<string> | null>(null)
  const [guardando, setGuardando] = useState(false)
  const antes = momento === 'antes'
  const consulta = useQuery({
    queryKey: ['seguridad', 'auditoria', 'version', m.id, antes],
    queryFn: () =>
      api.get<VersionAnterior>(`${API_AUDITORIA}/${m.id}/version`, { antes: String(antes) }),
    staleTime: 0,
    gcTime: 0,
  })
  const datos = consulta.data?.datos ?? []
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

  const restaurar = async () => {
    setGuardando(true)
    try {
      const { restaurados } = await api.post<{ restaurados: number }>(
        `${API_AUDITORIA}/${m.id}/restaurar`,
        { antes, campos: [...elegidos] },
      )
      toast.success(
        `${m.registro}: ${restaurados === 1 ? 'un dato restaurado' : `${restaurados} datos restaurados`}. Queda como un cambio más en su historial.`,
      )
      void queryClient.invalidateQueries()
      alCerrar()
    } catch (e) {
      const error = ErrorApi.desde(e)
      toast.error(error.errores.general ?? error.message)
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
        ) : datos.length === 0 ? (
          <p className="text-pretty text-muted-foreground">
            Hoy está igual que entonces: no hay nada que restaurar.
          </p>
        ) : (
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
                        <span className="flex flex-wrap items-center gap-x-2">
                          <span className="break-all text-muted-foreground">
                            {d.actual?.trim() || 'vacío'}
                          </span>
                          <ArrowRight
                            className="size-3.5 shrink-0 text-muted-foreground"
                            aria-label="vuelve a"
                          />
                          <span className="font-medium break-all">
                            {d.anterior?.trim() || 'vacío'}
                          </span>
                        </span>
                      )}
                      {d.motivo ? (
                        <span className="block text-xs text-amber-800 dark:text-amber-300">
                          {d.motivo}
                        </span>
                      ) : (
                        juntos.length > 0 && (
                          <span className="block text-xs text-muted-foreground">
                            Va junto con {juntos.map((x) => x.etiqueta.toLowerCase()).join(', ')}.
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
      </div>
      {vuelven.length > 0 && (
        <footer className="border-t p-3">
          <Button
            className="w-full"
            disabled={guardando || elegidos.size === 0}
            onClick={() => void restaurar()}
          >
            <RotateCcw aria-hidden />
            {guardando ? 'Restaurando…' : 'Restaurar lo marcado'}
          </Button>
        </footer>
      )}
    </div>
  )
}
