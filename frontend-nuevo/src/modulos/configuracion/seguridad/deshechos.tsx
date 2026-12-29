import { useState } from 'react'
import { ChevronDown } from 'lucide-react'
import { VisorDocumento, type DocumentoAbierto } from '@/compartido/visor-documento'
import { cn } from '@/lib/utils'
import { fechaHora } from '@/nucleo/formato'
import {
  API_AUDITORIA,
  cuantosMovimientos,
  type DocumentoDeshecho,
  type MovimientoDeshecho,
  type Restauracion,
} from './modelo'

/** Lo anulado se sigue viendo; lo que fue a la papelera puede haberse borrado ya */
const rutaDe = (d: DocumentoDeshecho): string | null => {
  if (d.destino !== 'ANULADO' || d.id === null) return null
  if (d.tipo === 'acta') return `/api/inventario/actas/${d.id}/pdf`
  if (d.tipo === 'baja') return `/api/inventario/bajas/${d.id}/pdf`
  return d.tipo === 'informe' ? `${API_AUDITORIA}/informes-tecnicos/${d.id}/pdf` : null
}

/** Cada movimiento que se deshace (o se deshizo) y qué pasa con sus documentos */
export function MovimientosDeshechos({
  movimientos,
  alAbrir,
}: {
  movimientos: MovimientoDeshecho[]
  /** Si ya se deshizo: abre los documentos que quedaron anulados */
  alAbrir?: (documento: DocumentoAbierto) => void
}) {
  return (
    <ol className="flex flex-col divide-y">
      {movimientos.map((m, i) => (
        <li key={i} className="py-2.5 first:pt-0 last:pb-0">
          <p className="font-medium text-pretty">{m.titulo}</p>
          <p className="text-xs text-pretty text-muted-foreground tabular-nums">
            {[fechaHora(m.fecha), m.quien, m.detalle].filter(Boolean).join(' · ')}
          </p>
          {m.documentos.length > 0 && (
            <ul className="mt-1.5 flex flex-col gap-1">
              {m.documentos.map((d) => {
                const ruta = alAbrir ? rutaDe(d) : null
                return (
                  <li key={d.nombre} className="flex items-center justify-between gap-2">
                    {ruta ? (
                      <button
                        type="button"
                        className="min-w-0 text-left break-words underline underline-offset-3 hover:text-primary"
                        onClick={() => alAbrir?.({ ruta, titulo: d.nombre })}
                      >
                        {d.nombre}
                      </button>
                    ) : (
                      <span className="min-w-0 break-words">{d.nombre}</span>
                    )}
                    <span
                      className={cn(
                        'shrink-0 rounded-full px-2 py-0.5 text-[11px] font-medium',
                        d.destino === 'ANULADO'
                          ? 'bg-destructive/10 text-destructive'
                          : 'bg-muted text-muted-foreground',
                      )}
                    >
                      {d.destino === 'ANULADO' ? 'Anulado' : 'A la papelera'}
                    </span>
                  </li>
                )
              })}
            </ul>
          )}
        </li>
      ))}
    </ol>
  )
}

/** En el historial: por qué se restauró y, plegado, lo que se deshizo */
export function LoQueSeDeshizo({ restauracion }: { restauracion: Restauracion }) {
  const [documento, setDocumento] = useState<DocumentoAbierto | null>(null)
  const total = restauracion.deshechos.length
  return (
    <div className="mt-2 flex flex-col gap-2 text-sm">
      <p className="text-pretty">
        <span className="text-muted-foreground">Motivo:</span> {restauracion.motivo}
      </p>
      {total > 0 && (
        <details className="group rounded-lg border">
          <summary className="flex cursor-pointer list-none items-center gap-2 rounded-lg px-3 py-2 outline-none focus-visible:ring-2 focus-visible:ring-ring max-md:min-h-11 [&::-webkit-details-marker]:hidden">
            <span className="min-w-0 flex-1">
              {total === 1
                ? 'Ver el movimiento que se deshizo'
                : `Ver los ${cuantosMovimientos(total)} que se deshicieron`}
            </span>
            <ChevronDown
              className="size-4 shrink-0 text-muted-foreground transition-transform group-open:rotate-180"
              aria-hidden
            />
          </summary>
          <div className="border-t p-3">
            <MovimientosDeshechos movimientos={restauracion.deshechos} alAbrir={setDocumento} />
          </div>
        </details>
      )}
      <VisorDocumento documento={documento} alCerrar={() => setDocumento(null)} />
    </div>
  )
}
