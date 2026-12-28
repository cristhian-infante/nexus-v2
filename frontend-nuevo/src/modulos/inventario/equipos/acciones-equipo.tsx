import { useState } from 'react'
import { useQuery } from '@tanstack/react-query'
import { useNavigate } from '@tanstack/react-router'
import { Ellipsis } from 'lucide-react'
import { Button } from '@/components/ui/button'
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuLabel,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from '@/components/ui/dropdown-menu'
import { Skeleton } from '@/components/ui/skeleton'
import { PanelLateral } from '@/compartido/panel'
import { api } from '@/nucleo/api'
import { useSesion } from '@/nucleo/sesion'
import { cn } from '@/lib/utils'
import { AsignarEquipo, DevolverEquipo, TransferirEquipo } from './accion-asignacion'
import { DarDeBaja } from './accion-baja'
import { EditarEquipo } from './accion-editar'
import { CambiarEstado } from './accion-estado'
import { ImprimirEtiqueta } from './accion-etiqueta'
import { CambiarUbicacion } from './accion-ubicacion'
import { VenderEquipo } from './accion-vender'
import { calcularAcciones, useEliminarEquipo, type Grupo, type Panel } from './acciones'
import { consultaEquipo } from './consultas'
import { AbrirGarantia, EnviarGarantia, IntervencionGarantia } from './garantia-en-curso'
import {
  API_EQUIPOS,
  type CasoGarantia,
  type DetalleEquipo,
  type FilaEquipo,
  type UbicacionDelEquipo,
} from './modelo'
import { ReservarEquipo } from './reservar'

/** El menú ⋯: las acciones por grupos; las que no se pueden usar ahora, apagadas con su motivo */
export function MenuDeAcciones({
  grupos,
  lado = 'bottom',
  className,
  tamano = 'icon',
  variante = 'outline',
  alAbrir,
}: {
  /** Sin grupos todavía (se están trayendo los datos del equipo): se ve cargando */
  grupos: Grupo[] | null
  lado?: 'bottom' | 'top'
  className?: string
  tamano?: 'icon' | 'icon-sm' | 'icon-xs'
  variante?: 'outline' | 'ghost'
  alAbrir?: () => void
}) {
  return (
    <DropdownMenu onOpenChange={(abierto) => abierto && alAbrir?.()}>
      <DropdownMenuTrigger asChild>
        <Button variant={variante} size={tamano} className={className} aria-label="Más acciones">
          <Ellipsis aria-hidden />
        </Button>
      </DropdownMenuTrigger>
      <DropdownMenuContent align="end" side={lado} className="w-64">
        {!grupos ? (
          <div className="flex flex-col gap-2 p-2" aria-label="Cargando acciones">
            {Array.from({ length: 5 }, (_, i) => (
              <Skeleton key={i} className="h-5 w-full" />
            ))}
          </div>
        ) : (
          grupos.map((grupo, i) => (
            <div key={grupo.titulo ?? i}>
              {i > 0 && <DropdownMenuSeparator />}
              {grupo.titulo && (
                <DropdownMenuLabel className="text-xs font-normal text-muted-foreground">
                  {grupo.titulo}
                </DropdownMenuLabel>
              )}
              {grupo.acciones.map((a) => {
                const Icono = a.icono
                return (
                  <DropdownMenuItem
                    key={a.id}
                    disabled={!!a.motivo}
                    variant={a.peligrosa && !a.motivo ? 'destructive' : 'default'}
                    onSelect={a.ejecutar}
                    className="items-start data-disabled:opacity-100"
                  >
                    <Icono className={cn('mt-0.5', a.motivo && 'opacity-50')} aria-hidden />
                    <span className="min-w-0">
                      <span className={cn('block', a.motivo && 'text-muted-foreground')}>
                        {a.titulo}
                      </span>
                      {a.motivo && (
                        <span className="block text-xs text-pretty text-muted-foreground/80">
                          {a.motivo}
                        </span>
                      )}
                    </span>
                  </DropdownMenuItem>
                )
              })}
            </div>
          ))
        )}
      </DropdownMenuContent>
    </DropdownMenu>
  )
}

const ANCHOS: Partial<Record<Panel, 'lg'>> = {
  vender: 'lg',
  baja: 'lg',
  asignar: 'lg',
  editar: 'lg',
}

/**
 * El panel lateral de la acción elegida (lo comparten la ficha y la lista). Trae lo que le falte: la ubicación
 * actual al cambiarla.
 */
export function PanelDeAccion({
  e,
  panel,
  caso,
  alCerrar,
  alEditar,
}: {
  e: DetalleEquipo | null
  panel: Panel | null
  caso: CasoGarantia | null
  alCerrar: () => void
  /** Si al editar cambió la etiqueta (se corrigió), quien lo usa decide qué hacer (la ficha se va a la nueva) */
  alEditar?: (etiqueta: string) => void
}) {
  const etiqueta = e?.etiqueta ?? ''
  const ubicacion = useQuery({
    queryKey: ['equipos', 'ubicacion', etiqueta],
    queryFn: () =>
      api
        .get<UbicacionDelEquipo>(`${API_EQUIPOS}/${encodeURIComponent(etiqueta)}/ubicacion`)
        .catch(() => null),
    enabled: panel === 'ubicacion' && !!e,
  })

  const contenido = (() => {
    if (!e) {
      return null
    }
    switch (panel) {
      case 'asignar':
        return <AsignarEquipo e={e} alTerminar={alCerrar} />
      case 'transferir':
        return <TransferirEquipo e={e} alTerminar={alCerrar} />
      case 'devolver':
        return <DevolverEquipo e={e} alTerminar={alCerrar} />
      case 'garantia':
        return <AbrirGarantia etiqueta={e.etiqueta} alTerminar={alCerrar} />
      case 'garantia-enviar':
        return caso && <EnviarGarantia caso={caso} alTerminar={alCerrar} />
      case 'garantia-visita':
      case 'garantia-volvio':
        return (
          caso && (
            <IntervencionGarantia
              caso={caso}
              volvio={panel === 'garantia-volvio'}
              alTerminar={alCerrar}
            />
          )
        )
      case 'estado':
        return <CambiarEstado e={e} alTerminar={alCerrar} />
      case 'ubicacion':
        return ubicacion.isLoading ? (
          <div className="flex flex-col gap-3 p-4">
            <Skeleton className="h-6 w-48" />
            <Skeleton className="h-9 w-full" />
            <Skeleton className="h-9 w-full" />
          </div>
        ) : (
          <CambiarUbicacion
            etiqueta={e.etiqueta}
            actual={
              ubicacion.data ?? {
                id: null,
                nombre: null,
                fijo: false,
                sedeId: e.sede?.id ?? null,
                estado: null,
                enUso: false,
                conPersona: !!e.asignacionActual?.persona,
              }
            }
            alTerminar={alCerrar}
          />
        )
      case 'reservar':
        return <ReservarEquipo etiqueta={e.etiqueta} alTerminar={alCerrar} />
      case 'etiqueta':
        return <ImprimirEtiqueta etiquetas={[e.etiqueta]} alTerminar={alCerrar} />
      case 'vender':
        return <VenderEquipo e={e} alTerminar={alCerrar} />
      case 'baja':
        return <DarDeBaja e={e} alTerminar={alCerrar} />
      case 'editar':
        return (
          <EditarEquipo
            etiqueta={e.etiqueta}
            alTerminar={(nueva) => {
              alCerrar()
              if (nueva && nueva !== e.etiqueta) {
                alEditar?.(nueva)
              }
            }}
          />
        )
      default:
        return null
    }
  })()

  return (
    <PanelLateral
      abierto={!!panel && !!e}
      alCerrar={alCerrar}
      ancho={(panel && ANCHOS[panel]) ?? 'md'}
    >
      {contenido}
    </PanelLateral>
  )
}

/**
 * Las acciones de una fila de la lista: solo el ⋯, con las mismas de la ficha (arriba las del día a día: Asignar,
 * Devolver, Transferir…). Se hacen en el panel lateral sin salir de la lista; el equipo completo se trae al abrirlo.
 */
export function AccionesDeFila({
  fila,
  className,
}: {
  fila: Pick<FilaEquipo, 'etiqueta'>
  className?: string
}) {
  const { puede } = useSesion()
  const navigate = useNavigate()
  const [pedido, setPedido] = useState(false)
  const [panel, setPanel] = useState<Panel | null>(null)
  const detalle = useQuery({ ...consultaEquipo(fila.etiqueta), enabled: pedido })
  const [eliminar, dialogoEliminar] = useEliminarEquipo()
  const acciones = detalle.data
    ? calcularAcciones(detalle.data, puede, setPanel, {
        // El formulario de soporte vive en la ficha: se abre allí, en su pestaña
        registrarSoporte: () =>
          void navigate({
            to: '/inventario/equipos/$etiqueta',
            params: { etiqueta: fila.etiqueta },
            search: { pestana: 'soporte' },
            state: (previo) => ({ ...previo, registrarSoporte: true }),
          }),
        eliminar: () => void (detalle.data && eliminar(detalle.data)),
      })
    : null
  const grupos = acciones
    ? [
        ...(acciones.principales.length ? [{ titulo: null, acciones: acciones.principales }] : []),
        ...acciones.grupos,
      ]
    : null

  return (
    <div className={className}>
      <MenuDeAcciones
        grupos={grupos}
        tamano="icon-sm"
        variante="ghost"
        alAbrir={() => setPedido(true)}
      />
      <PanelDeAccion
        e={detalle.data ?? null}
        panel={panel}
        caso={null}
        alCerrar={() => setPanel(null)}
      />
      {dialogoEliminar}
    </div>
  )
}
