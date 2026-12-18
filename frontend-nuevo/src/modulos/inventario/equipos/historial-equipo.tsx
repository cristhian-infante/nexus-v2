import { useInfiniteQuery } from '@tanstack/react-query'
import { ArrowRight, FileText, History, Wrench } from 'lucide-react'
import { Button } from '@/components/ui/button'
import { Skeleton } from '@/components/ui/skeleton'
import { api, urlApi } from '@/nucleo/api'
import { fecha } from '@/nucleo/formato'
import type { Pagina } from '@/nucleo/pagina'
import { useSesion } from '@/nucleo/sesion'
import { cn } from '@/lib/utils'
import {
  ACCION_DE_AUDITORIA,
  API_EQUIPOS,
  ESTADO_DE_ACTA,
  ESTADO_DE_MANTENIMIENTO,
  ESTADOS,
  TIPO_DE_ACTA,
  TIPO_DE_MANTENIMIENTO,
  type DetalleEquipo,
  type EstadoEquipo,
  type MovimientoDelEquipo,
} from './modelo'

/** "12/11/2026 14:05" de una fecha y hora ISO */
const fechaHora = (iso: string) => `${fecha(iso)} ${iso.slice(11, 16)}`.trim()

/** Pestaña Historial de la ficha: asignaciones, estados, mantenimientos y cambios en los datos */
export function HistorialEquipo({ e }: { e: DetalleEquipo }) {
  const { puede } = useSesion()
  const verPdfActa = puede('inventario.actas.descargar-pdf')
  const verInforme = puede('inventario.asignaciones.ver')

  return (
    <div className="grid gap-4 lg:grid-cols-2">
      <Tarjeta titulo="Asignaciones">
        <LineaDeTiempo vacio="Nunca fue asignado.">
          {e.historialDeAsignaciones.map((a) => (
            <Hito key={a.id} punto={a.hasta ? 'bg-muted-foreground/40' : 'bg-primary'}>
              <p className="font-medium">{a.persona ?? '—'}</p>
              <p className="text-xs text-muted-foreground tabular-nums">
                {fecha(a.desde)} – {a.hasta ? fecha(a.hasta) : 'vigente'}
                {a.tipo ? ` · ${a.tipo}` : ''}
              </p>
              {a.motivoDevolucion && (
                <p className="mt-1 text-sm text-muted-foreground">“{a.motivoDevolucion}”</p>
              )}
              {(a.actas.length > 0 || a.informeOrigen) && (
                <div className="mt-2 flex flex-wrap gap-2">
                  {a.informeOrigen && (
                    <Documento
                      titulo="Informe técnico"
                      detalle={a.informeOrigen === 'SUBIDO' ? 'PDF subido' : 'Redactado'}
                      pdf={
                        verInforme
                          ? `/api/inventario/asignaciones/${a.id}/informe-tecnico/pdf`
                          : null
                      }
                    />
                  )}
                  {a.actas.map((acta) => (
                    <Documento
                      key={acta.id}
                      titulo={acta.codigo}
                      detalle={`${TIPO_DE_ACTA[acta.tipo]} · ${ESTADO_DE_ACTA[acta.estado] ?? acta.estado}`}
                      pdf={verPdfActa ? `/api/inventario/actas/${acta.id}/pdf` : null}
                    />
                  ))}
                </div>
              )}
            </Hito>
          ))}
        </LineaDeTiempo>
      </Tarjeta>

      <Tarjeta titulo="Cambios de estado">
        <LineaDeTiempo vacio="Sin cambios de estado.">
          {e.historialDeEstados.map((c, i) => {
            const nuevo = ESTADOS[c.estadoNuevo as EstadoEquipo]
            const anterior = c.estadoAnterior ? ESTADOS[c.estadoAnterior as EstadoEquipo] : null
            return (
              <Hito key={i} punto={nuevo?.punto ?? 'bg-muted-foreground/40'}>
                <p className="flex flex-wrap items-center gap-1.5 text-sm">
                  {c.estadoAnterior && (
                    <>
                      <span className="text-muted-foreground">
                        {anterior?.nombre ?? c.estadoAnterior}
                      </span>
                      <ArrowRight className="size-3 text-muted-foreground" aria-label="a" />
                    </>
                  )}
                  <span className="font-medium">{nuevo?.nombre ?? c.estadoNuevo}</span>
                </p>
                <p className="mt-0.5 text-xs text-muted-foreground tabular-nums">
                  {fechaHora(c.fecha)}
                  {c.usuario ? ` · ${c.usuario}` : ''}
                </p>
                {c.motivo && <p className="mt-1 text-sm text-muted-foreground">“{c.motivo}”</p>}
              </Hito>
            )
          })}
        </LineaDeTiempo>
      </Tarjeta>

      <Tarjeta titulo="Mantenimientos" icono={Wrench} className="lg:col-span-2">
        {e.historialDeMantenimientos.length === 0 ? (
          <p className="text-sm text-muted-foreground">Sin mantenimientos registrados.</p>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-sm">
              <thead className="text-left text-xs text-muted-foreground">
                <tr className="border-b">
                  <th className="py-2 pr-3 font-medium">Informe</th>
                  <th className="py-2 pr-3 font-medium">Tipo</th>
                  <th className="py-2 pr-3 font-medium">Fecha</th>
                  <th className="py-2 pr-3 font-medium">Técnico</th>
                  <th className="py-2 pr-3 font-medium">Estado</th>
                  <th className="py-2 font-medium">Programación</th>
                </tr>
              </thead>
              <tbody>
                {e.historialDeMantenimientos.map((m) => (
                  <tr key={m.id} className="border-b last:border-0">
                    <td className="py-2 pr-3 font-mono font-medium">{m.codigo ?? 'Sin enviar'}</td>
                    <td className="py-2 pr-3">{TIPO_DE_MANTENIMIENTO[m.tipo] ?? m.tipo}</td>
                    <td className="py-2 pr-3 whitespace-nowrap tabular-nums">{fecha(m.fecha)}</td>
                    <td className="py-2 pr-3">{m.tecnico ?? '—'}</td>
                    <td className="py-2 pr-3 whitespace-nowrap">
                      {ESTADO_DE_MANTENIMIENTO[m.estado] ?? m.estado}
                    </td>
                    <td className="py-2 text-muted-foreground">{m.programacion}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </Tarjeta>

      <CambiosEnLosDatos etiqueta={e.etiqueta} />
    </div>
  )
}

/** La auditoría del equipo (y de lo que cuelga de él), de 20 en 20 */
function CambiosEnLosDatos({ etiqueta }: { etiqueta: string }) {
  const cambios = useInfiniteQuery({
    queryKey: ['equipos', 'cambios', etiqueta],
    queryFn: ({ pageParam }) =>
      api.get<Pagina<MovimientoDelEquipo>>(
        `${API_EQUIPOS}/${encodeURIComponent(etiqueta)}/cambios`,
        {
          pagina: String(pageParam),
        },
      ),
    initialPageParam: 1,
    getNextPageParam: (ultima) =>
      ultima.pagina < ultima.ultimaPagina ? ultima.pagina + 1 : undefined,
  })
  const movimientos = cambios.data?.pages.flatMap((p) => p.datos)

  return (
    <Tarjeta titulo="Cambios en los datos" icono={History} className="lg:col-span-2">
      {!movimientos ? (
        cambios.isError ? (
          <p className="text-sm text-muted-foreground">No se pudieron cargar los cambios.</p>
        ) : (
          <div className="flex flex-col gap-3">
            <Skeleton className="h-12 w-full" />
            <Skeleton className="h-12 w-full" />
          </div>
        )
      ) : (
        <>
          <LineaDeTiempo vacio="Aún no hay cambios registrados.">
            {movimientos.map((m) => (
              <Hito
                key={m.id}
                punto={ACCION_DE_AUDITORIA[m.accion]?.punto ?? 'bg-muted-foreground/40'}
              >
                <p className="text-sm">
                  <span className="font-medium">
                    {ACCION_DE_AUDITORIA[m.accion]?.nombre ?? m.accion}
                  </span>{' '}
                  {m.tabla === 'equipos'
                    ? 'el equipo'
                    : `${m.tablaNombre.toLowerCase()}: ${m.registro}`}
                </p>
                <p className="mt-0.5 text-xs text-muted-foreground tabular-nums">
                  {fechaHora(m.fecha)} · {m.usuario}
                </p>
                {m.descripcion && (
                  <p className="mt-1 text-sm text-muted-foreground">{m.descripcion}</p>
                )}
                {m.cambios.length > 0 && (
                  <ul className="mt-2 flex flex-col gap-1 rounded-lg bg-muted/40 p-3 text-sm">
                    {m.cambios.map((c) => (
                      <li key={c.campo} className="flex flex-wrap items-baseline gap-x-1.5">
                        <span className="font-medium">{c.etiqueta}:</span>
                        {c.oculto ? (
                          <span className="text-muted-foreground italic">
                            cambió (valor protegido)
                          </span>
                        ) : (
                          <>
                            <span className="break-all text-muted-foreground line-through decoration-muted-foreground/40">
                              {c.antes?.trim() || '—'}
                            </span>
                            <ArrowRight
                              className="size-3 self-center text-muted-foreground"
                              aria-label="a"
                            />
                            <span className="break-all">{c.despues?.trim() || '—'}</span>
                          </>
                        )}
                      </li>
                    ))}
                  </ul>
                )}
              </Hito>
            ))}
          </LineaDeTiempo>
          {cambios.hasNextPage && (
            <div className="mt-4 text-center">
              <Button
                variant="outline"
                size="sm"
                disabled={cambios.isFetchingNextPage}
                onClick={() => cambios.fetchNextPage()}
              >
                {cambios.isFetchingNextPage ? 'Cargando…' : 'Ver más'}
              </Button>
            </div>
          )}
        </>
      )}
    </Tarjeta>
  )
}

/** Un acta o informe: su código, en qué quedó y el PDF (en otra pestaña) si hay permiso */
function Documento({
  titulo,
  detalle,
  pdf,
}: {
  titulo: string
  detalle: string
  pdf: string | null
}) {
  return (
    <span className="inline-flex items-center gap-1.5 rounded-md border px-2 py-1 text-xs">
      <FileText className="size-3.5 text-muted-foreground" aria-hidden />
      <span className="font-medium">{titulo}</span>
      <span className="text-muted-foreground">· {detalle}</span>
      {pdf && (
        <a
          href={urlApi(pdf)}
          target="_blank"
          rel="noreferrer"
          className="ml-1 font-medium text-primary hover:underline"
          title={`Abrir el PDF de ${titulo}`}
        >
          PDF
        </a>
      )}
    </span>
  )
}

function LineaDeTiempo({ vacio, children }: { vacio: string; children: React.ReactNode[] }) {
  return children.length === 0 ? (
    <p className="text-sm text-muted-foreground">{vacio}</p>
  ) : (
    <ol className="relative ml-2 border-l">{children}</ol>
  )
}

function Hito({ punto, children }: { punto: string; children: React.ReactNode }) {
  return (
    <li className="relative mb-5 ml-5 last:mb-0">
      <span
        className={cn(
          'absolute top-1.5 -left-[25.5px] size-2.5 rounded-full ring-4 ring-card',
          punto,
        )}
        aria-hidden
      />
      {children}
    </li>
  )
}

function Tarjeta({
  titulo,
  icono: Icono,
  className,
  children,
}: {
  titulo: string
  icono?: React.ComponentType<{ className?: string }>
  className?: string
  children: React.ReactNode
}) {
  return (
    <section className={cn('rounded-xl border bg-card p-4 shadow-xs sm:p-5', className)}>
      <h2 className="mb-4 flex items-center gap-2 font-semibold">
        {Icono && <Icono className="size-4 text-muted-foreground" aria-hidden />}
        {titulo}
      </h2>
      {children}
    </section>
  )
}
