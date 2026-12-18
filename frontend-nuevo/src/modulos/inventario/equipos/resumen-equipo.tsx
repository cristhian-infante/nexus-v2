import { useQuery } from '@tanstack/react-query'
import { toast } from 'sonner'
import {
  CircuitBoard,
  Copy,
  Cpu,
  HardDrive,
  MemoryStick,
  Monitor,
  ScreenShare,
  Smartphone,
} from 'lucide-react'
import { Button } from '@/components/ui/button'
import { api, urlApi } from '@/nucleo/api'
import { fecha } from '@/nucleo/formato'
import { useLiberarReserva } from './consultas'
import { CuadroDeReserva } from './cuadro-reserva'
import {
  API_EQUIPOS,
  celular,
  enlaceRemoto,
  nombreDelPrograma,
  type DetalleEquipo,
  type LineaDelEquipo,
  type ProgramasRemotos,
} from './modelo'

/** Pestaña Resumen de la ficha: datos generales, quién lo tiene, líneas, acceso remoto y especificaciones */
export function ResumenEquipo({ e, puedeLiberar }: { e: DetalleEquipo; puedeLiberar: boolean }) {
  const lineas = useQuery({
    queryKey: ['equipos', 'lineas', e.etiqueta],
    queryFn: () =>
      api
        .get<LineaDelEquipo[]>(`${API_EQUIPOS}/${encodeURIComponent(e.etiqueta)}/lineas`)
        .catch(() => []),
  })
  const liberar = useLiberarReserva(e.etiqueta)

  return (
    <div className="grid gap-4 lg:grid-cols-3">
      <Tarjeta titulo="Información general" className="lg:col-span-2">
        <dl className="grid grid-cols-2 gap-x-6 gap-y-4 text-sm md:grid-cols-3">
          <Dato titulo="Color" valor={e.color} />
          <Dato titulo="IP" valor={e.ip} mono />
          <Dato titulo="Nombre del PC" valor={e.nombrePc} />
          <Dato titulo="MAC WiFi" valor={e.macWifi} mono />
          <Dato titulo="MAC Ethernet" valor={e.macEthernet} mono />
          <Dato titulo="Usuario del PC" valor={e.nombreUsuarioPc} />
          <Dato titulo="Dominio" valor={e.dominio} />
          <Dato titulo="VPN" valor={e.vpn} />
          <Dato
            titulo="Último mantenimiento"
            valor={e.ultimoMantenimiento && fecha(e.ultimoMantenimiento)}
          />
        </dl>
        {e.notasCondicion && (
          <p className="mt-4 rounded-lg border-l-4 border-amber-400 bg-amber-500/10 p-3 text-sm whitespace-pre-line text-amber-900 dark:text-amber-200">
            {e.notasCondicion}
          </p>
        )}
      </Tarjeta>

      <div className="flex flex-col gap-4">
        {!e.asignacionActual && e.reserva ? (
          <CuadroDeReserva reserva={e.reserva} className="rounded-xl p-4">
            {puedeLiberar && (
              <Button
                variant="outline"
                size="sm"
                disabled={liberar.isPending}
                onClick={() => liberar.mutate()}
              >
                {liberar.isPending ? 'Liberando…' : 'Liberar reserva'}
              </Button>
            )}
          </CuadroDeReserva>
        ) : (
          <Tarjeta titulo="Asignación actual">
            {e.asignacionActual ? (
              <div className="flex items-center gap-3">
                <span className="grid size-10 shrink-0 place-items-center rounded-full bg-primary/10 text-sm font-semibold text-primary">
                  {iniciales(e.asignacionActual.persona)}
                </span>
                <span className="min-w-0">
                  <span className="block truncate font-medium">
                    {e.asignacionActual.persona ?? '—'}
                  </span>
                  <span className="block text-xs text-muted-foreground tabular-nums">
                    {e.asignacionActual.dni ? `DNI ${e.asignacionActual.dni} · ` : ''}desde{' '}
                    {fecha(e.asignacionActual.desde)}
                  </span>
                </span>
              </div>
            ) : (
              <p className="text-sm text-muted-foreground">Este equipo no está asignado.</p>
            )}
          </Tarjeta>
        )}

        {!!lineas.data?.length && (
          <Tarjeta titulo={lineas.data.length === 1 ? 'Línea' : 'Líneas'}>
            <ul className="flex flex-col gap-2">
              {lineas.data.map((l) => (
                <li key={l.id} className="flex items-center gap-3">
                  {l.operadorLogoUrl ? (
                    <img
                      src={urlApi(l.operadorLogoUrl)}
                      alt={`Logo de ${l.operador}`}
                      className="h-8 w-16 shrink-0 object-contain object-left"
                    />
                  ) : (
                    <span className="grid h-8 w-16 shrink-0 place-items-center rounded border bg-muted">
                      <Smartphone className="size-4 text-muted-foreground" aria-hidden />
                    </span>
                  )}
                  <span className="min-w-0">
                    <span className="block font-medium tabular-nums">{celular(l.numero)}</span>
                    <span className="block truncate text-xs text-muted-foreground">
                      {l.operador ?? 'Sin operador'}
                      {l.plan ? ` · ${l.plan}` : ''}
                    </span>
                  </span>
                </li>
              ))}
            </ul>
          </Tarjeta>
        )}

        <AccesoRemoto accesos={e.accesosRemotos} />
      </div>

      <Tarjeta titulo="Especificaciones técnicas" className="lg:col-span-3">
        {e.especificaciones ? (
          <dl className="grid grid-cols-2 gap-3 text-sm md:grid-cols-3 xl:grid-cols-6">
            {especificaciones(e.especificaciones).map(({ titulo, valor, icono: Icono }) => (
              <div key={titulo} className="rounded-lg bg-muted/50 p-3">
                <dt className="flex items-center gap-1.5 text-xs text-muted-foreground">
                  <Icono className="size-3.5" aria-hidden />
                  {titulo}
                </dt>
                <dd className="mt-1 font-medium">{valor ?? '—'}</dd>
              </div>
            ))}
          </dl>
        ) : (
          <p className="text-sm text-muted-foreground">Sin modelo asignado.</p>
        )}
      </Tarjeta>
    </div>
  )
}

/** Los programas de acceso remoto con su ícono; el código abre el programa conectándose al equipo */
function AccesoRemoto({ accesos }: { accesos: DetalleEquipo['accesosRemotos'] }) {
  const programas = useQuery({
    queryKey: ['equipos', 'herramientas-remotas'],
    queryFn: () => api.get<ProgramasRemotos>(`${API_EQUIPOS}/herramientas-remotas`),
    enabled: accesos.length > 0,
    staleTime: Infinity,
  })

  const copiar = async (codigo: string) => {
    try {
      await navigator.clipboard.writeText(codigo)
      toast.success('Código copiado.')
    } catch {
      toast.error('No se pudo copiar el código.')
    }
  }

  return (
    <Tarjeta titulo="Acceso remoto" icono={ScreenShare}>
      {accesos.length === 0 ? (
        <p className="text-sm text-muted-foreground">Sin herramientas registradas.</p>
      ) : (
        <ul>
          {accesos.map((a) => {
            const nombre = nombreDelPrograma(a.herramienta, programas.data)
            const icono = programas.data?.iconos[a.herramienta]
            const enlace = enlaceRemoto(a.herramienta, a.codigo)
            return (
              <li
                key={a.herramienta}
                className="flex items-center justify-between gap-2 border-b py-2 text-sm last:border-0"
              >
                <span className="flex min-w-0 items-center gap-2 text-muted-foreground">
                  {icono ? (
                    <img src={urlApi(icono)} alt="" className="size-5 shrink-0 object-contain" />
                  ) : (
                    <ScreenShare className="size-4 shrink-0" aria-hidden />
                  )}
                  {nombre}
                </span>
                <span className="flex shrink-0 items-center gap-1">
                  {enlace ? (
                    <a
                      href={enlace}
                      className="font-mono font-medium text-primary hover:underline"
                      title={`Abrir ${nombre} y conectarse a este equipo`}
                    >
                      {a.codigo}
                    </a>
                  ) : (
                    <span className="font-mono font-medium select-all">{a.codigo}</span>
                  )}
                  <Button
                    variant="ghost"
                    size="icon"
                    className="size-8 text-muted-foreground"
                    aria-label={`Copiar el código de ${nombre}`}
                    title="Copiar código"
                    onClick={() => copiar(a.codigo)}
                  >
                    <Copy aria-hidden />
                  </Button>
                </span>
              </li>
            )
          })}
        </ul>
      )}
    </Tarjeta>
  )
}

function especificaciones(s: NonNullable<DetalleEquipo['especificaciones']>) {
  return [
    { titulo: 'Procesador', valor: s.cpu, icono: Cpu },
    { titulo: 'Memoria RAM', valor: s.ramGb ? `${s.ramGb} GB` : null, icono: MemoryStick },
    { titulo: 'SSD', valor: s.ssdGb ? `${s.ssdGb} GB` : null, icono: HardDrive },
    {
      titulo: 'Disco duro',
      valor: s.discoDuroGb ? `${s.discoDuroGb} GB ${s.tipoDiscoDuro ?? ''}`.trim() : null,
      icono: HardDrive,
    },
    { titulo: 'Tarjeta de video', valor: s.gpu, icono: Monitor },
    { titulo: 'Placa madre', valor: s.motherboard, icono: CircuitBoard },
  ]
}

const iniciales = (nombre: string | null) =>
  (nombre ?? '?')
    .split(/\s+/)
    .filter(Boolean)
    .slice(0, 2)
    .map((p) => p[0].toUpperCase())
    .join('')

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
    <section className={`rounded-xl border bg-card p-4 shadow-xs sm:p-5 ${className ?? ''}`}>
      <h2 className="mb-4 flex items-center gap-2 font-semibold">
        {Icono && <Icono className="size-4 text-muted-foreground" aria-hidden />}
        {titulo}
      </h2>
      {children}
    </section>
  )
}

function Dato({
  titulo,
  valor,
  mono,
}: {
  titulo: string
  valor: string | null | undefined
  mono?: boolean
}) {
  return (
    <div className="min-w-0">
      <dt className="text-xs text-muted-foreground">{titulo}</dt>
      <dd className={`mt-0.5 break-words ${mono ? 'font-mono' : ''}`}>{valor || '—'}</dd>
    </div>
  )
}
