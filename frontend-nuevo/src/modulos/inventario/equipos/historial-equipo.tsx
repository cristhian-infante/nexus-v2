import { useInfiniteQuery } from '@tanstack/react-query'
import { useState } from 'react'
import { ArrowRight, Clock, FileText, History, TriangleAlert, Wrench } from 'lucide-react'
import { Button } from '@/components/ui/button'
import { Skeleton } from '@/components/ui/skeleton'
import { VisorDocumento, type DocumentoAbierto } from '@/compartido/visor-documento'
import { api } from '@/nucleo/api'
import { fecha } from '@/nucleo/formato'
import { LoQueSeDeshizo } from '@/modulos/configuracion/seguridad/deshechos'
import { PanelDeInforme } from '@/modulos/inventario/informe-tecnico/formulario'
import { EstadoDeActa, PanelDeActa } from './acta-del-historial'
import { Tarjeta } from './tarjeta'
import type { Pagina } from '@/nucleo/pagina'
import { useSesion } from '@/nucleo/sesion'
import { cn } from '@/lib/utils'
import {
  ACCION_DE_AUDITORIA,
  API_EQUIPOS,
  ESTADO_DE_MANTENIMIENTO,
  ESTADOS,
  TIPO_DE_MANTENIMIENTO,
  MOTIVOS_DEVOLUCION,
  tipoDeAsignacion,
  type AsignacionPasada,
  type DetalleEquipo,
  type EstadoEquipo,
  type MovimientoDelEquipo,
} from './modelo'

/** "12/11/2026 14:05" de una fecha y hora ISO */
const fechaHora = (iso: string) => `${fecha(iso)} ${iso.slice(11, 16)}`.trim()

/** En qué va la firma del informe redactado */
const VALIDACION: Record<string, string> = {
  PENDIENTE: 'por firmar',
  VALIDADO: 'firmado',
  RECHAZADO: 'no está de acuerdo',
}

/** Pestaña Historial de la ficha: asignaciones, estados, mantenimientos y cambios en los datos */
export function HistorialEquipo({ e }: { e: DetalleEquipo }) {
  const { puede } = useSesion()
  const verInforme = puede('inventario.asignaciones.ver')
  const [actaAbierta, setActaAbierta] = useState<{ id: number; persona: string | null } | null>(
    null,
  )
  const [documento, setDocumento] = useState<DocumentoAbierto | null>(null)
  /** La asignación cuyo informe técnico se está haciendo */
  const [haciendo, setHaciendo] = useState<number | null>(null)

  return (
    <div className="grid gap-4 lg:grid-cols-2">
      <Tarjeta
        titulo="Asignaciones"
        subtitulo={
          e.historialDeAsignaciones.length > 0 && (
            <span className="text-xs text-muted-foreground tabular-nums">
              {resumenDeAsignaciones(e.historialDeAsignaciones)}
            </span>
          )
        }
      >
        <LineaDeTiempo vacio="Nunca fue asignado.">
          {e.historialDeAsignaciones.map((a) => {
            const entrega = actaDe(a, ['ENTREGA'])
            const cierre = actaDe(a, ['DEVOLUCION', 'VENTA'])
            return (
              <Hito key={a.id} punto={a.hasta ? 'bg-muted-foreground/40' : 'bg-primary'}>
                <p className="font-medium">{a.persona ?? '—'}</p>
                <p className="text-xs text-muted-foreground tabular-nums">
                  {a.dni ? `DNI ${a.dni} · ` : ''}
                  {fecha(a.desde)} – {a.hasta ? fecha(a.hasta) : 'vigente'}
                  {a.tipo ? ` · ${tipoDeAsignacion(a.tipo)}` : ''}
                </p>
                {a.motivoDevolucion && (
                  <p className="mt-1 text-sm text-muted-foreground">
                    {/* El motivo de la lista; uno escrito a mano va entre comillas */}
                    {MOTIVOS_DEVOLUCION[a.motivoDevolucion]
                      ? `Motivo: ${MOTIVOS_DEVOLUCION[a.motivoDevolucion]}`
                      : `“${a.motivoDevolucion}”`}
                  </p>
                )}
                <div className="mt-2 grid grid-cols-2 gap-2">
                  <CasillaDeActa
                    titulo="Entrega"
                    acta={entrega}
                    vacio="Sin acta"
                    abierta={entrega?.id === actaAbierta?.id}
                    alAbrir={() =>
                      entrega && setActaAbierta({ id: entrega.id, persona: a.persona })
                    }
                  />
                  <CasillaDeActa
                    titulo={cierre?.tipo === 'VENTA' ? 'Venta' : 'Devolución'}
                    acta={cierre}
                    vacio={a.hasta ? 'Sin acta' : null}
                    abierta={cierre?.id === actaAbierta?.id}
                    alAbrir={() => cierre && setActaAbierta({ id: cierre.id, persona: a.persona })}
                  />
                </div>
                {a.informeOrigen && (
                  <button
                    type="button"
                    disabled={!verInforme}
                    className="mt-2 inline-flex items-center gap-1.5 rounded-md border px-2 py-1 text-xs enabled:hover:bg-muted"
                    onClick={() =>
                      setDocumento({
                        ruta: `/api/inventario/asignaciones/${a.id}/informe-tecnico/pdf`,
                        titulo: `Informe técnico · ${a.persona ?? ''}`,
                      })
                    }
                  >
                    <FileText className="size-3.5 text-muted-foreground" aria-hidden />
                    <span className="font-medium">Informe técnico</span>
                    <span className="text-muted-foreground">
                      ·{' '}
                      {a.informeOrigen === 'SUBIDO'
                        ? 'PDF subido'
                        : (VALIDACION[a.informeValidacion ?? ''] ?? 'Redactado')}
                    </span>
                  </button>
                )}
                {a.hasta &&
                  a.motivoDevolucion === 'AVERIA' &&
                  !a.informeOrigen &&
                  !a.sinInformeTecnico && (
                    <div className="mt-2 flex flex-wrap items-center gap-2 text-xs text-amber-700 dark:text-amber-400">
                      <span className="inline-flex items-center gap-1.5">
                        <FileText className="size-3.5" aria-hidden />
                        Falta el informe técnico
                      </span>
                      {verInforme && puede('inventario.asignaciones.devolver') && (
                        <Button size="sm" variant="outline" onClick={() => setHaciendo(a.id)}>
                          Hacer el informe
                        </Button>
                      )}
                    </div>
                  )}
              </Hito>
            )
          })}
        </LineaDeTiempo>
        <PanelDeActa actaId={actaAbierta?.id ?? null} alCerrar={() => setActaAbierta(null)} />
        <VisorDocumento documento={documento} alCerrar={() => setDocumento(null)} />
        <PanelDeInforme
          abierto={haciendo !== null}
          alCerrar={() => setHaciendo(null)}
          asignacionId={haciendo ?? 0}
          etiqueta={e.etiqueta}
        />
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
                {m.restauracion && <LoQueSeDeshizo restauracion={m.restauracion} />}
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

type ActaDeAsignacion = AsignacionPasada['actas'][number]

/** El acta vigente de ese tipo en la asignación: la última que no se anuló (si todas se anularon, la última) */
function actaDe(a: AsignacionPasada, tipos: ActaDeAsignacion['tipo'][]) {
  const delTipo = a.actas.filter((acta) => tipos.includes(acta.tipo))
  return delTipo.findLast((acta) => acta.estado !== 'ANULADO') ?? delTipo.at(-1) ?? null
}

/** "3 personas · 1 acta por firmar" */
function resumenDeAsignaciones(asignaciones: AsignacionPasada[]) {
  const personas = new Set(asignaciones.map((a) => a.persona)).size
  const pendientes = asignaciones
    .flatMap((a) => [actaDe(a, ['ENTREGA']), actaDe(a, ['DEVOLUCION', 'VENTA'])])
    .filter((acta) => acta?.estado === 'PENDIENTE').length
  return [
    `${personas} ${personas === 1 ? 'persona' : 'personas'}`,
    pendientes > 0 && `${pendientes} ${pendientes === 1 ? 'acta por firmar' : 'actas por firmar'}`,
  ]
    .filter(Boolean)
    .join(' · ')
}

/**
 * La casilla de un acta en la asignación (entrega o devolución): su código y en qué quedó; al tocarla se abre al
 * costado. Sin acta: "Aún lo tiene" si sigue con la persona, o "Sin acta" en un registro antiguo.
 */
function CasillaDeActa({
  titulo,
  acta,
  vacio,
  abierta,
  alAbrir,
}: {
  titulo: string
  acta: ActaDeAsignacion | null
  /** Qué decir sin acta; null = la persona aún lo tiene */
  vacio: string | null
  abierta: boolean
  alAbrir: () => void
}) {
  if (!acta) {
    return (
      <div
        className={cn(
          'flex min-w-0 flex-col rounded-lg border border-dashed px-2.5 py-1.5 text-xs',
          vacio ? 'text-amber-700 dark:text-amber-400' : 'text-muted-foreground',
        )}
      >
        <span className="flex items-center gap-1">
          {vacio ? (
            <TriangleAlert className="size-3" aria-hidden />
          ) : (
            <Clock className="size-3" aria-hidden />
          )}
          {titulo}
        </span>
        <span>{vacio ?? 'Aún lo tiene'}</span>
      </div>
    )
  }
  return (
    <button
      type="button"
      onClick={alAbrir}
      aria-label={`Ver el acta de ${titulo.toLowerCase()} ${acta.codigo}`}
      className={cn(
        'flex min-w-0 flex-col items-start gap-0.5 rounded-lg border px-2.5 py-1.5 text-left transition-colors hover:bg-muted/60',
        abierta && 'border-primary ring-1 ring-primary',
      )}
    >
      <span className="text-xs text-muted-foreground">{titulo}</span>
      <span className="max-w-full truncate font-mono text-xs font-medium">{acta.codigo}</span>
      <EstadoDeActa
        estado={acta.estado}
        className="mt-0.5 h-auto max-w-full truncate px-1.5 py-0 text-[10px]"
      />
    </button>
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
