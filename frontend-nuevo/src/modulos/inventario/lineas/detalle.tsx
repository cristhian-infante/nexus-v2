import { useState } from 'react'
import { useQuery, useQueryClient } from '@tanstack/react-query'
import {
  Bookmark,
  BookmarkX,
  ChevronDown,
  Pencil,
  Trash2,
  TriangleAlert,
  Undo2,
  UserCheck,
} from 'lucide-react'
import { toast, type ExternalToast } from 'sonner'
import { Button } from '@/components/ui/button'
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
} from '@/components/ui/dropdown-menu'
import { Skeleton } from '@/components/ui/skeleton'
import { useConfirmar } from '@/compartido/confirmar'
import { useDeshacer } from '@/compartido/deshacer'
import { hoyLocal } from '@/compartido/formulario'
import { PanelLateral } from '@/compartido/panel'
import { useVistaRapida } from '@/compartido/vista-rapida'
import { cn } from '@/lib/utils'
import { api, ErrorApi, urlApi } from '@/nucleo/api'
import { fecha, fechaHora } from '@/nucleo/formato'
import { useSesion } from '@/nucleo/sesion'
import { AsignarLinea, DevolverLinea, EditarLinea, ReservarLinea } from './acciones'
import {
  API_LINEAS,
  dinero,
  ESTADOS_LINEA,
  ESTADOS_MANUALES,
  estadoDelContrato,
  motivoDevolucion,
  numeroLegible,
  type DetalleLinea,
  type EstadoLinea,
  type Linea,
} from './modelo'

/** El logo del operador, o su inicial */
export function LogoOperador({ linea, grande }: { linea: Linea; grande?: boolean }) {
  const [rota, setRota] = useState<string | null>(null)
  const url = linea.operadorLogoUrl?.startsWith('/api/')
    ? urlApi(linea.operadorLogoUrl)
    : linea.operadorLogoUrl
  return (
    <span
      className={cn(
        'grid shrink-0 place-items-center overflow-hidden rounded-md border bg-white p-1',
        grande ? 'size-11' : 'size-9',
      )}
    >
      {url && rota !== url ? (
        <img
          src={url}
          alt=""
          loading="lazy"
          className="size-full object-contain"
          onError={() => setRota(url)}
        />
      ) : (
        <span className="text-xs font-medium text-neutral-500" aria-hidden>
          {linea.operador.charAt(0)}
        </span>
      )}
    </span>
  )
}

export function InsigniaLinea({ linea }: { linea: Linea }) {
  const vencida = linea.reserva?.vencida
  return (
    <span
      className={cn(
        'shrink-0 rounded-full px-2 py-0.5 text-[11px] font-medium',
        ESTADOS_LINEA[vencida ? 'POR_TRASLADAR' : linea.estado].tono,
      )}
    >
      {vencida ? 'Reserva vencida' : ESTADOS_LINEA[linea.estado].nombre}
    </span>
  )
}

type Accion = 'asignar' | 'reservar' | 'devolver' | 'editar'

/** La línea abierta: para quién es, su contrato, su historial y lo que se puede hacer con ella */
export function DetalleDeLinea({ id, alCerrar }: { id: number; alCerrar: () => void }) {
  const { puede } = useSesion()
  const { abrir } = useVistaRapida()
  const queryClient = useQueryClient()
  const [confirmar, dialogo] = useConfirmar()
  const deshacer = useDeshacer()
  const [accion, setAccion] = useState<Accion | null>(null)
  const detalle = useQuery({
    queryKey: ['lineas', 'detalle', id],
    queryFn: () => api.get<DetalleLinea>(`${API_LINEAS}/${id}`),
  })

  if (detalle.isError) {
    return (
      <p role="alert" className="p-6 text-sm text-muted-foreground">
        {ErrorApi.desde(detalle.error).message}
      </p>
    )
  }
  if (!detalle.data) {
    return (
      <div className="flex flex-col gap-3 p-4">
        <Skeleton className="h-12 w-full" />
        <Skeleton className="h-40 w-full" />
      </div>
    )
  }

  const { linea: l, historial } = detalle.data
  const r = l.reserva
  const contrato = estadoDelContrato(l, hoyLocal())
  const permiso = (que: string) => puede(`inventario.lineas.${que}`)
  const suelta = l.estado !== 'ASIGNADA' && l.estado !== 'RESERVADA'

  const hacer = async (pedido: () => Promise<unknown>, aviso: string, opciones?: ExternalToast) => {
    try {
      await pedido()
      toast.success(aviso, opciones)
      void queryClient.invalidateQueries({ queryKey: ['lineas'] })
      return true
    } catch (e) {
      toast.error(ErrorApi.desde(e).message)
      return false
    }
  }
  const liberar = async () => {
    const si = await confirmar({
      titulo: 'Liberar la línea',
      mensaje: `Deja de estar reservada para ${r?.persona} y vuelve a estar disponible para cualquiera.`,
      textoConfirmar: 'Liberar',
    })
    if (si) await hacer(() => api.delete(`${API_LINEAS}/${id}/reserva`), 'Línea liberada.')
  }
  const cambiarEstado = async (estado: EstadoLinea) => {
    const { nombre } = ESTADOS_LINEA[estado]
    if (estado === 'BAJA') {
      const si = await confirmar({
        titulo: 'Dar de baja la línea',
        mensaje: 'Sale de su equipo y del gasto mensual, y ya no se puede asignar.',
        textoConfirmar: 'Dar de baja',
        peligroso: true,
      })
      if (!si) return
    }
    await hacer(
      () => api.patch(`${API_LINEAS}/${id}/estado`, { estado }),
      `La línea quedó ${estado === 'BAJA' ? 'de baja' : nombre.toLowerCase()}.`,
    )
  }
  const eliminar = async () => {
    const si = await confirmar({
      titulo: `Eliminar ${numeroLegible(l.numero)}`,
      mensaje:
        'Va a la papelera. Es para una línea registrada por error: si dejó de usarse, dala de baja.',
      textoConfirmar: 'Eliminar',
      peligroso: true,
    })
    if (!si) return
    const listo = await hacer(
      () => api.delete(`${API_LINEAS}/${id}`),
      'Línea eliminada.',
      deshacer('lineas', id),
    )
    if (listo) alCerrar()
  }
  const equipo = (etiqueta: string) =>
    puede('inventario.equipos.ver-detalle') ? (
      <button
        type="button"
        className="font-medium text-primary hover:underline"
        onClick={() => void abrir('equipo', etiqueta)}
      >
        {etiqueta}
      </button>
    ) : (
      etiqueta
    )

  return (
    <div className="flex min-h-0 flex-1 flex-col">
      <header className="flex items-center gap-3 border-b px-4 py-3 pr-12 lg:pr-4">
        <LogoOperador linea={l} grande />
        <div className="min-w-0 flex-1">
          <h2 className="text-lg font-semibold tabular-nums">{numeroLegible(l.numero)}</h2>
          <p className="truncate text-sm text-muted-foreground">
            {l.operador} · {l.plan}
          </p>
        </div>
        <InsigniaLinea linea={l} />
      </header>

      <div className="flex min-h-0 flex-1 flex-col gap-4 overflow-y-auto p-4 text-sm">
        {r && (
          <section
            aria-label="Reserva"
            className={cn(
              'rounded-lg px-3 py-2.5',
              r.vencida ? 'bg-amber-500/10' : 'bg-violet-500/10',
            )}
          >
            <p className="flex items-center gap-1.5 font-medium">
              <Bookmark className="size-4 shrink-0" aria-hidden />
              Reservada para {r.persona}
            </p>
            <Datos
              className="mt-2"
              datos={[
                ['Para qué', [r.paraQueTexto, r.detalle].filter(Boolean).join(': ')],
                [
                  'Hasta',
                  r.hasta
                    ? `${fecha(r.hasta)}${r.vencida ? ' (ya pasó)' : ''}`
                    : 'Sin fecha límite',
                ],
                ['Equipo', r.equipo ? equipo(r.equipo) : 'Solo la línea'],
                ['Reservó', [r.reservadoPor, fechaHora(r.reservadoEn)].filter(Boolean).join(' · ')],
              ]}
            />
          </section>
        )}
        {l.estado !== 'BAJA' && contrato !== 'al-dia' && (
          <p className="flex items-start gap-2 rounded-lg bg-amber-500/10 px-3 py-2 text-pretty text-amber-900 dark:text-amber-200">
            <TriangleAlert className="mt-0.5 size-4 shrink-0" aria-hidden />
            {contrato === 'sin'
              ? 'No tiene contrato registrado.'
              : contrato === 'vencido'
                ? `Su contrato venció el ${fecha(l.venceContrato)}.`
                : `Su contrato vence el ${fecha(l.venceContrato)}.`}
          </p>
        )}
        <Datos
          datos={[
            ['Persona', l.persona ?? '—'],
            ['Equipo', l.equipo ? equipo(l.equipo) : '—'],
            [
              'Paga al mes',
              `${dinero(l.cargo, l.moneda)}${l.aplicaDescuento ? ' (con descuento)' : ''}`,
            ],
            ['Empresa', l.empresa ?? '—'],
            [
              'Contrato',
              l.contrato
                ? `${l.contrato}${l.venceContrato ? ` · vence ${fecha(l.venceContrato)}` : ''}`
                : '—',
            ],
            ['ICCID', l.iccid ? <span className="font-mono text-xs">{l.iccid}</span> : '—'],
            ['Activación', fecha(l.fechaActivacion)],
            ...(l.observaciones ? [['Notas', l.observaciones] as [string, string]] : []),
          ]}
        />
        <section>
          <h3 className="mb-1 font-medium">Historial</h3>
          {historial.length === 0 ? (
            <p className="text-muted-foreground">Todavía no se asignó a nadie.</p>
          ) : (
            <ol className="divide-y">
              {historial.map((h) => (
                <li key={h.id} className="py-2">
                  <p className="flex flex-wrap justify-between gap-x-3">
                    <span>{h.persona}</span>
                    <span className="text-xs text-muted-foreground tabular-nums">
                      {fecha(h.fechaAsignacion)} –{' '}
                      {h.fechaDevolucion ? fecha(h.fechaDevolucion) : 'hoy'}
                    </span>
                  </p>
                  <p className="text-xs text-pretty text-muted-foreground">
                    {[
                      h.equipo ?? 'Solo la línea',
                      motivoDevolucion(h.motivoDevolucion),
                      h.motivoForzada,
                      h.observaciones,
                    ]
                      .filter(Boolean)
                      .join(' · ')}
                  </p>
                </li>
              ))}
            </ol>
          )}
        </section>
      </div>

      <footer className="flex flex-wrap items-center gap-2 border-t p-3 empty:hidden">
        {permiso('asignar') && (l.estado === 'DISPONIBLE' || r) && (
          <Button size="sm" onClick={() => setAccion('asignar')}>
            <UserCheck aria-hidden />
            {r ? 'Entregar a esta persona' : 'Asignar'}
          </Button>
        )}
        {permiso('asignar') && (l.estado === 'DISPONIBLE' || r) && (
          <Button size="sm" variant="outline" onClick={() => setAccion('reservar')}>
            <Bookmark aria-hidden />
            {r ? 'Cambiar reserva' : 'Reservar'}
          </Button>
        )}
        {permiso('asignar') && r && (
          <Button size="sm" variant="outline" onClick={() => void liberar()}>
            <BookmarkX aria-hidden />
            Liberar
          </Button>
        )}
        {permiso('devolver') && l.estado === 'ASIGNADA' && (
          <Button size="sm" onClick={() => setAccion('devolver')}>
            <Undo2 aria-hidden />
            Devolver
          </Button>
        )}
        {permiso('asignar') && permiso('forzar') && l.estado === 'ASIGNADA' && (
          <Button size="sm" variant="outline" onClick={() => setAccion('asignar')}>
            Dar a otra persona
          </Button>
        )}
        {permiso('editar') && (
          <Button size="sm" variant="outline" onClick={() => setAccion('editar')}>
            <Pencil aria-hidden />
            Editar
          </Button>
        )}
        {permiso('cambiar-estado') && suelta && (
          <DropdownMenu>
            <DropdownMenuTrigger asChild>
              <Button size="sm" variant="outline">
                Cambiar estado
                <ChevronDown aria-hidden />
              </Button>
            </DropdownMenuTrigger>
            <DropdownMenuContent align="start">
              {ESTADOS_MANUALES.filter((e) => e !== l.estado).map((e) => (
                <DropdownMenuItem key={e} onSelect={() => void cambiarEstado(e)}>
                  {ESTADOS_LINEA[e].nombre}
                </DropdownMenuItem>
              ))}
            </DropdownMenuContent>
          </DropdownMenu>
        )}
        {permiso('eliminar') && suelta && (
          <Button
            size="icon"
            variant="ghost"
            className="ml-auto size-8 text-destructive"
            aria-label="Eliminar la línea"
            onClick={() => void eliminar()}
          >
            <Trash2 aria-hidden />
          </Button>
        )}
      </footer>

      <PanelLateral abierto={!!accion} alCerrar={() => setAccion(null)}>
        {accion === 'asignar' && <AsignarLinea linea={l} alTerminar={() => setAccion(null)} />}
        {accion === 'reservar' && <ReservarLinea linea={l} alTerminar={() => setAccion(null)} />}
        {accion === 'devolver' && <DevolverLinea linea={l} alTerminar={() => setAccion(null)} />}
        {accion === 'editar' && <EditarLinea linea={l} alTerminar={() => setAccion(null)} />}
      </PanelLateral>
      {dialogo}
    </div>
  )
}

function Datos({ datos, className }: { datos: [string, React.ReactNode][]; className?: string }) {
  return (
    <dl className={cn('grid grid-cols-[auto_minmax(0,1fr)] gap-x-4 gap-y-1.5', className)}>
      {datos.map(([nombre, valor]) => (
        <div key={nombre} className="contents">
          <dt className="text-muted-foreground">{nombre}</dt>
          <dd className="break-words">{valor}</dd>
        </div>
      ))}
    </dl>
  )
}
