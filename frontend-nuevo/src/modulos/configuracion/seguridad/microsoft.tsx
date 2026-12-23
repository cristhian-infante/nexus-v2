import { useState } from 'react'
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { CircleCheck, RefreshCw, TriangleAlert } from 'lucide-react'
import { Button } from '@/components/ui/button'
import { Skeleton } from '@/components/ui/skeleton'
import { cn } from '@/lib/utils'
import { api, ErrorApi } from '@/nucleo/api'
import { useSesion } from '@/nucleo/sesion'
import {
  ACCIONES_MICROSOFT,
  API_MICROSOFT,
  cuantosCambios,
  type AccionMicrosoft,
  type EstadoMicrosoft,
  type ResultadoMicrosoft,
} from './modelo'

const CONSULTA = ['seguridad', 'microsoft'] as const

const cuando = (fecha: string) =>
  new Date(fecha).toLocaleString('es-PE', {
    dateStyle: 'short',
    timeStyle: 'short',
    timeZone: 'America/Lima',
  })

/** Traer los usuarios de Microsoft: primero se revisa qué pasaría y recién después se aplica */
export function UsuariosDeMicrosoft() {
  const { puede } = useSesion()
  const queryClient = useQueryClient()
  const [filtro, setFiltro] = useState<AccionMicrosoft | null>(null)
  const [forzar, setForzar] = useState(false)
  const estado = useQuery({
    queryKey: CONSULTA,
    queryFn: () => api.get<EstadoMicrosoft>(API_MICROSOFT),
  })
  const pedido = useMutation({
    mutationFn: (datos: { simular: boolean; forzar: boolean }) =>
      api.post<ResultadoMicrosoft>(API_MICROSOFT, datos),
    onSuccess: (r) => {
      setFiltro(null)
      setForzar(false)
      // Al aplicar cambian usuarios, personas y roles: se vuelve a pedir todo lo que se vea
      if (!r.simulado) void queryClient.invalidateQueries()
    },
  })

  if (estado.isError) {
    return (
      <p role="alert" className="rounded-xl border bg-card p-6 text-sm text-muted-foreground">
        {ErrorApi.desde(estado.error).message}
      </p>
    )
  }
  if (!estado.data) return <Skeleton className="h-40 w-full" />

  const { configurada, sincronizaRoles, ultima } = estado.data
  const error = pedido.error ? ErrorApi.desde(pedido.error) : null
  // Se desactivaría a demasiados: el servidor se detiene y pide confirmarlo
  const forzable = error?.cuerpo.forzable === true
  const r = pedido.data
  const cambios = (r?.cambios ?? []).filter((c) => !filtro || c.accion === filtro)
  const total = r ? cuantosCambios(r.totales) : 0
  const personas = Object.entries(r?.personas ?? {})

  return (
    <section
      aria-label="Usuarios desde Microsoft"
      className="flex min-h-0 flex-col overflow-hidden rounded-xl border bg-card"
    >
      <header className="flex flex-wrap items-center gap-3 border-b p-4">
        <div className="min-w-0 flex-1 basis-64">
          <h2 className="font-semibold">Usuarios desde Microsoft</h2>
          <p className="text-sm text-pretty text-muted-foreground">
            Crea a los nuevos, actualiza sus datos{sincronizaRoles ? ' y roles' : ''} y desactiva a
            quienes ya no están. Primero lo revisas; nada se guarda hasta que lo apliques.
          </p>
          <p className="mt-1 text-xs text-muted-foreground">
            {ultima
              ? `Última vez: ${cuando(ultima.fecha)} · ${ultima.totales.creados} nuevos · ${ultima.totales.desactivados} desactivados`
              : 'Todavía no se aplicó ninguna vez.'}
          </p>
        </div>
        {puede('seguridad.usuarios.crear') && configurada && (
          <Button
            variant={r?.simulado ? 'outline' : 'default'}
            disabled={pedido.isPending}
            onClick={() => pedido.mutate({ simular: true, forzar: false })}
          >
            <RefreshCw className={cn(pedido.isPending && 'animate-spin')} aria-hidden />
            {pedido.isPending
              ? pedido.variables.simular
                ? 'Consultando…'
                : 'Aplicando…'
              : r
                ? 'Revisar de nuevo'
                : 'Revisar cambios'}
          </Button>
        )}
      </header>

      {!configurada && (
        <p className="p-4 text-sm text-muted-foreground">
          La conexión con Microsoft no está configurada en el servidor.
        </p>
      )}

      {error && (
        <div
          role="alert"
          className="m-4 flex flex-col gap-3 rounded-lg bg-destructive/10 p-3 text-sm text-destructive"
        >
          <p className="flex gap-2 text-pretty">
            <TriangleAlert className="mt-0.5 size-4 shrink-0" aria-hidden />
            {error.message}
          </p>
          {forzable && (
            <>
              <label className="flex items-center gap-2 font-medium">
                <input
                  type="checkbox"
                  className="size-4 accent-primary"
                  checked={forzar}
                  onChange={(e) => setForzar(e.target.checked)}
                />
                Entiendo: desactivarlos de todas formas
              </label>
              <Button
                size="sm"
                variant="outline"
                className="self-start"
                disabled={!forzar || pedido.isPending}
                onClick={() => pedido.mutate({ simular: true, forzar: true })}
              >
                Revisar incluyéndolos
              </Button>
            </>
          )}
        </div>
      )}

      {r && !error && (
        <>
          <div className="flex flex-col gap-2 border-b p-3">
            <p
              className={cn(
                'flex items-center gap-2 text-sm font-medium',
                r.simulado
                  ? 'text-amber-800 dark:text-amber-300'
                  : 'text-emerald-700 dark:text-emerald-400',
              )}
            >
              {!r.simulado && <CircleCheck className="size-4" aria-hidden />}
              {r.simulado
                ? total
                  ? 'Esto es lo que pasaría. Todavía no se guardó nada.'
                  : 'Todo está al día: no hay nada que aplicar.'
                : 'Listo: los cambios se guardaron.'}
            </p>
            <nav aria-label="Tipo de cambio" className="flex flex-wrap gap-1">
              {[null, ...ACCIONES_MICROSOFT.filter((a) => r.totales[a.total] > 0)].map((a) => {
                const elegido = filtro === (a?.accion ?? null)
                return (
                  <button
                    key={a?.accion ?? 'todos'}
                    type="button"
                    aria-current={elegido ? 'page' : undefined}
                    onClick={() => setFiltro(a?.accion ?? null)}
                    className={cn(
                      'inline-flex items-center gap-1.5 rounded-md px-3 py-1 text-sm transition-colors',
                      elegido
                        ? 'bg-accent font-medium text-accent-foreground'
                        : 'text-muted-foreground hover:bg-muted hover:text-foreground',
                    )}
                  >
                    {a?.plural ?? 'Todos'}
                    <span className="text-xs tabular-nums opacity-80">
                      {a ? r.totales[a.total] : r.cambios.length}
                    </span>
                  </button>
                )
              })}
              <span className="px-2 py-1 text-sm text-muted-foreground tabular-nums">
                {r.totales.sinCambios} sin cambios
              </span>
            </nav>
          </div>
          <div className="min-h-0 flex-1 overflow-y-auto">
            <ul className="divide-y">
              {cambios.map((c, i) => {
                const accion = ACCIONES_MICROSOFT.find((a) => a.accion === c.accion)
                return (
                  <li
                    key={`${c.accion}-${c.correo}-${i}`}
                    className="flex items-start gap-3 px-4 py-2.5"
                  >
                    <span
                      className={cn(
                        'mt-0.5 w-24 shrink-0 rounded-full px-2 py-0.5 text-center text-[11px] font-medium',
                        accion?.tono,
                      )}
                    >
                      {accion?.nombre ?? c.accion}
                    </span>
                    <span className="min-w-0 flex-1 text-sm">
                      <span className="block font-medium">{c.nombre}</span>
                      <span className="block text-xs break-words text-muted-foreground">
                        {[c.correo, c.detalle].filter(Boolean).join(' · ')}
                      </span>
                    </span>
                  </li>
                )
              })}
            </ul>
            {personas.length > 0 && (
              <div className="border-t p-4 text-sm">
                <h3 className="mb-1 font-medium">Datos de RR. HH.</h3>
                <ul className="text-muted-foreground">
                  {personas.map(([texto, cuantas]) => (
                    <li key={texto} className="flex justify-between gap-4">
                      <span>{texto}</span>
                      <span className="tabular-nums">{cuantas}</span>
                    </li>
                  ))}
                </ul>
              </div>
            )}
          </div>
          {r.simulado && total > 0 && (
            <footer className="flex flex-wrap items-center justify-end gap-3 border-t p-3">
              {r.totales.desactivados > 0 && (
                <p className="flex-1 text-sm text-pretty text-muted-foreground">
                  {r.totales.desactivados === 1
                    ? '1 usuario ya no podrá ingresar.'
                    : `${r.totales.desactivados} usuarios ya no podrán ingresar.`}
                </p>
              )}
              <Button
                disabled={pedido.isPending}
                // Se aplica lo mismo que se revisó, también si se confirmó desactivar a muchos
                onClick={() =>
                  pedido.mutate({ simular: false, forzar: pedido.variables?.forzar ?? false })
                }
              >
                Aplicar {total} {total === 1 ? 'cambio' : 'cambios'}
              </Button>
            </footer>
          )}
        </>
      )}
    </section>
  )
}
