import { useQuery } from '@tanstack/react-query'
import { KeyRound, Receipt } from 'lucide-react'
import { Skeleton } from '@/components/ui/skeleton'
import { api } from '@/nucleo/api'
import { fecha } from '@/nucleo/formato'
import { cn } from '@/lib/utils'
import { API_EQUIPOS, type AdquisicionDelEquipo } from './modelo'
import { Tarjeta } from './tarjeta'

const SIN_DATOS: AdquisicionDelEquipo = { compra: null, ultimoMantenimiento: null, licencias: [] }

const precio = (moneda: string, valor: number) =>
  `${moneda === 'USD' ? 'US$' : 'S/'} ${valor.toLocaleString('es-PE', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`

/** Pestaña Compra y licencias: de qué compra o alquiler salió, su garantía y las licencias que usa */
export function CompraEquipo({ etiqueta }: { etiqueta: string }) {
  const datos = useQuery({
    queryKey: ['equipos', 'adquisicion', etiqueta],
    queryFn: () =>
      api
        .get<AdquisicionDelEquipo>(`${API_EQUIPOS}/${encodeURIComponent(etiqueta)}/adquisicion`)
        .catch(() => SIN_DATOS),
  })
  const d = datos.data

  if (!d) {
    return (
      <div className="grid gap-4 lg:grid-cols-2">
        <Skeleton className="h-48" />
        <Skeleton className="h-48" />
      </div>
    )
  }

  const c = d.compra
  const alquiler = c?.tipo === 'ALQUILER'
  return (
    <div className="grid gap-4 lg:grid-cols-2">
      <Tarjeta titulo={alquiler ? 'Alquiler' : 'Compra'} icono={Receipt}>
        {c ? (
          <dl className="grid grid-cols-2 gap-x-6 gap-y-4 text-sm">
            <Dato titulo="Modalidad" valor={alquiler ? 'Alquiler' : 'Compra'} />
            <Dato titulo="N° de documento" valor={c.numeroDocumento} />
            <Dato
              titulo={alquiler ? 'Fecha de alquiler' : 'Fecha de compra'}
              valor={fecha(c.fecha)}
            />
            <Dato titulo="Proveedor" valor={c.proveedor} />
            <Dato titulo="Precio" valor={c.precio === null ? null : precio(c.moneda, c.precio)} />
            <div className="min-w-0">
              <dt className="text-xs text-muted-foreground">Garantía</dt>
              <dd className="mt-0.5">
                {c.garantiaHasta ? (
                  <>
                    Hasta el {fecha(c.garantiaHasta)}{' '}
                    <span
                      className={cn(
                        'ml-1 rounded-full px-1.5 text-xs font-medium',
                        c.garantiaVigente
                          ? 'bg-emerald-500/15 text-emerald-700 dark:text-emerald-400'
                          : 'bg-red-500/15 text-red-700 dark:text-red-400',
                      )}
                    >
                      {c.garantiaVigente ? 'Vigente' : 'Vencida'}
                    </span>
                  </>
                ) : (
                  '—'
                )}
              </dd>
            </div>
            {c.observaciones && (
              <div className="col-span-2">
                <Dato titulo="Observaciones" valor={c.observaciones} />
              </div>
            )}
          </dl>
        ) : (
          <p className="text-sm text-muted-foreground">
            Este equipo no está vinculado a ninguna compra ni alquiler.
          </p>
        )}
        <p className="mt-4 border-t pt-3 text-sm">
          <span className="text-muted-foreground">Último mantenimiento:</span>{' '}
          {d.ultimoMantenimiento ? fecha(d.ultimoMantenimiento) : 'Sin registro'}
        </p>
      </Tarjeta>

      <Tarjeta titulo="Licencias" icono={KeyRound}>
        {d.licencias.length === 0 ? (
          <p className="text-sm text-muted-foreground">No usa software con licencia registrada.</p>
        ) : (
          <ul className="text-sm">
            {d.licencias.map((l, i) => (
              <li key={i} className="flex justify-between gap-3 border-b py-2 last:border-0">
                <span>{l.software}</span>
                {l.licenciaId ? (
                  <span
                    className={cn(
                      'text-right text-xs',
                      l.vigencia === 'vencida' ? 'text-destructive' : 'text-muted-foreground',
                    )}
                  >
                    {l.tipo ?? 'Licencia'}
                    {l.fechaVencimiento ? ` · vence el ${fecha(l.fechaVencimiento)}` : ''}
                  </span>
                ) : (
                  <span className="text-xs text-amber-700 dark:text-amber-400">
                    Sin licencia asignada
                  </span>
                )}
              </li>
            ))}
          </ul>
        )}
      </Tarjeta>
    </div>
  )
}

function Dato({ titulo, valor }: { titulo: string; valor: string | null | undefined }) {
  return (
    <div className="min-w-0">
      <dt className="text-xs text-muted-foreground">{titulo}</dt>
      <dd className="mt-0.5 break-words">{valor || '—'}</dd>
    </div>
  )
}
