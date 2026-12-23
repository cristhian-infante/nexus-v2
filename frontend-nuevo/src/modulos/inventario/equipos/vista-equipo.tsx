import { useState } from 'react'
import { useQuery } from '@tanstack/react-query'
import { Link, useLocation } from '@tanstack/react-router'
import { AlertCircle, ArrowRight, Bookmark, QrCode } from 'lucide-react'
import { FotoAmpliable } from '@/compartido/foto-ampliable'
import { IconoDeEquipo } from '@/compartido/icono-equipo'
import { Button } from '@/components/ui/button'
import { SheetDescription, SheetFooter, SheetHeader, SheetTitle } from '@/components/ui/sheet'
import { Skeleton } from '@/components/ui/skeleton'
import { useAbrirEscaner } from '@/compartido/abrir-escaner'
import { useVistaRapida, type PropsVista } from '@/compartido/vista-rapida'
import { ErrorApi, urlApi } from '@/nucleo/api'
import { useSesion } from '@/nucleo/sesion'
import { fecha } from '@/nucleo/formato'
import { EstadoDeEquipo } from './estado-equipo'
import { ReservarEquipo } from './reservar'
import { consultaEquipo, motivoDelEstado, useLiberarReserva } from './consultas'
import { CuadroDeReserva } from './cuadro-reserva'
import { ESTADOS, PIDEN_MOTIVO, type DetalleEquipo } from './modelo'

/** Vista rápida de un equipo (?ver=equipo:ETIQUETA): lo esencial para decidir sin salir de donde se está */
export function VistaEquipo({ id: etiqueta }: PropsVista) {
  const { puede } = useSesion()
  const permitido = puede('inventario.equipos.ver-detalle')
  const detalle = useQuery({ ...consultaEquipo(etiqueta), enabled: permitido })
  const e = detalle.data
  const [reservando, setReservando] = useState(false)
  const puedeCambiarEstado = puede('inventario.equipos.cambiar-estado') && !!e && !e.enGarantia
  const liberar = useLiberarReserva(etiqueta)
  const { cerrar } = useVistaRapida()
  const abrirEscaner = useAbrirEscaner()
  const escaneado = (useLocation().state as { escaneado?: boolean }).escaneado

  if (reservando) {
    return <ReservarEquipo etiqueta={etiqueta} alTerminar={() => setReservando(false)} />
  }

  return (
    <>
      <SheetHeader className="border-b">
        <SheetTitle>{etiqueta}</SheetTitle>
        <SheetDescription>
          {e
            ? [
                e.tipoActivo?.nombre,
                [e.fabricante?.nombre, e.modelo?.nombre].filter(Boolean).join(' '),
              ]
                .filter(Boolean)
                .join(' · ')
            : ' '}
        </SheetDescription>
      </SheetHeader>

      <div className="flex-1 overflow-y-auto px-4 pb-4">
        {!permitido ? (
          <Aviso texto="No tienes permiso para ver el detalle de los equipos." />
        ) : detalle.isError ? (
          <Aviso
            texto={
              ErrorApi.desde(detalle.error).estado === 404
                ? 'Este equipo ya no existe (pudo eliminarse).'
                : ErrorApi.desde(detalle.error).message
            }
            alReintentar={
              ErrorApi.desde(detalle.error).estado === 404 ? undefined : () => detalle.refetch()
            }
          />
        ) : !e ? (
          <div className="flex flex-col gap-3">
            <Skeleton className="h-36 w-full rounded-lg" />
            <Skeleton className="h-5 w-24" />
            {Array.from({ length: 5 }, (_, i) => (
              <Skeleton key={i} className="h-4 w-full" />
            ))}
          </div>
        ) : (
          <div className="flex flex-col gap-4">
            {e.imagen ? (
              <FotoAmpliable
                url={urlApi(e.imagen.url)}
                titulo={e.etiqueta}
                detalle={[e.fabricante?.nombre, e.modelo?.nombre].filter(Boolean).join(' ')}
                className="h-44 w-full"
              />
            ) : (
              <div className="grid h-36 place-items-center rounded-lg bg-accent">
                <IconoDeEquipo
                  tipo={e.tipoActivo?.nombre}
                  alAbrir
                  className="size-16 text-primary"
                />
              </div>
            )}

            <div className="flex flex-wrap items-center gap-1.5">
              <EstadoDeEquipo estado={e.estado} />
              {e.enGarantia && <Marca>Con el proveedor (garantía)</Marca>}
              {e.alquilado && <Marca>Alquilado</Marca>}
            </div>

            {e.estado === 'RESERVADO' && e.reserva ? null : motivoDelEstado(e) ? (
              <p className="-mt-2 text-sm text-muted-foreground">{motivoDelEstado(e)}</p>
            ) : (
              PIDEN_MOTIVO.includes(e.estado) && (
                <p className="-mt-2 rounded-md border border-amber-500/30 bg-amber-500/10 px-2.5 py-1.5 text-sm text-amber-800 dark:text-amber-300">
                  No se registró por qué está {ESTADOS[e.estado].nombre.toLowerCase()}.
                </p>
              )
            )}

            {!e.asignacionActual && e.reserva ? (
              <CuadroDeReserva reserva={e.reserva} />
            ) : (
              <section aria-label="Asignación actual" className="rounded-lg border p-3">
                <h3 className="text-xs font-medium text-muted-foreground">Asignado a</h3>
                {e.asignacionActual ? (
                  <>
                    <p className="mt-0.5 font-medium">
                      {e.asignacionActual.persona ?? 'Sin nombre'}
                    </p>
                    <p className="text-xs text-muted-foreground tabular-nums">
                      {e.asignacionActual.dni ? `DNI ${e.asignacionActual.dni} · ` : ''}desde{' '}
                      {fecha(e.asignacionActual.desde)}
                    </p>
                  </>
                ) : (
                  <p className="mt-0.5 text-sm text-muted-foreground">Nadie lo tiene ahora</p>
                )}
              </section>
            )}

            <dl className="grid grid-cols-[auto_1fr] gap-x-4 gap-y-2 text-sm">
              <Dato
                titulo={e.categoriaActivo === 'MOVIL' ? 'IMEI' : 'Número de serie'}
                valor={e.numeroSerie}
              />
              <Dato titulo="Empresa" valor={e.empresa?.nombre} />
              <Dato titulo="Sede" valor={e.sede?.nombre} />
              {e.nombrePc && <Dato titulo="Nombre del PC" valor={e.nombrePc} />}
              {e.ip && <Dato titulo="IP" valor={e.ip} />}
              {especificaciones(e) && (
                <Dato titulo="Especificaciones" valor={especificaciones(e)} />
              )}
              <Dato
                titulo="Último mantenimiento"
                valor={e.ultimoMantenimiento ? fecha(e.ultimoMantenimiento) : 'Sin registro'}
              />
            </dl>
          </div>
        )}
      </div>

      <SheetFooter className="border-t">
        {e && puedeCambiarEstado && (
          <div className="flex gap-2">
            {e.estado === 'DISPONIBLE' && e.estadosSiguientes.includes('RESERVADO') && (
              <Button variant="outline" className="flex-1" onClick={() => setReservando(true)}>
                <Bookmark aria-hidden />
                Reservar
              </Button>
            )}
            {e.estado === 'RESERVADO' && e.estadosSiguientes.includes('DISPONIBLE') && (
              <Button
                variant="outline"
                className="flex-1"
                disabled={liberar.isPending}
                onClick={() => liberar.mutate()}
              >
                {liberar.isPending ? 'Liberando…' : 'Liberar reserva'}
              </Button>
            )}
          </div>
        )}
        <Button asChild>
          <Link to="/inventario/equipos/$etiqueta" params={{ etiqueta }}>
            Abrir ficha completa
            <ArrowRight aria-hidden />
          </Link>
        </Button>
        {escaneado && abrirEscaner && (
          <Button
            variant="outline"
            onClick={() => {
              cerrar()
              abrirEscaner()
            }}
          >
            <QrCode aria-hidden />
            Escanear otro
          </Button>
        )}
      </SheetFooter>
    </>
  )
}

/** "Core i5 · 16 GB RAM · SSD 512 GB" */
function especificaciones(e: DetalleEquipo): string | null {
  const s = e.especificaciones
  if (!s) {
    return null
  }
  const partes = [
    s.cpu,
    s.ramGb && `${s.ramGb} GB RAM`,
    s.ssdGb && `SSD ${s.ssdGb} GB`,
    s.discoDuroGb && `${s.tipoDiscoDuro ?? 'Disco'} ${s.discoDuroGb} GB`,
  ].filter(Boolean)
  return partes.length ? partes.join(' · ') : null
}

function Dato({ titulo, valor }: { titulo: string; valor: string | null | undefined }) {
  return (
    <>
      <dt className="text-muted-foreground">{titulo}</dt>
      <dd className="min-w-0 text-right break-words">{valor || '—'}</dd>
    </>
  )
}

const Marca = ({ children }: { children: React.ReactNode }) => (
  <span className="rounded-full border px-2 py-0.5 text-xs text-muted-foreground">{children}</span>
)

function Aviso({ texto, alReintentar }: { texto: string; alReintentar?: () => void }) {
  return (
    <div className="mt-6 grid place-items-center gap-2 text-center" role="alert">
      <AlertCircle className="size-6 text-muted-foreground" aria-hidden />
      <p className="text-sm text-pretty">{texto}</p>
      {alReintentar && (
        <Button variant="outline" size="sm" onClick={alReintentar}>
          Reintentar
        </Button>
      )}
    </div>
  )
}
