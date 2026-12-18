import { useMemo, useState } from 'react'
import { useQueryClient } from '@tanstack/react-query'
import { useNavigate } from '@tanstack/react-router'
import { toast } from 'sonner'
import {
  Archive,
  ArrowLeftRight,
  Bookmark,
  CircleDollarSign,
  Ellipsis,
  MapPin,
  Pencil,
  Printer,
  RefreshCw,
  ShieldCheck,
  Trash2,
  Undo2,
  UserPlus,
  Wrench,
  type LucideIcon,
} from 'lucide-react'
import { Button } from '@/components/ui/button'
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuLabel,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from '@/components/ui/dropdown-menu'
import { useConfirmar } from '@/compartido/confirmar'
import { PanelLateral } from '@/compartido/panel'
import { usePublicarAcciones, type AccionDePantalla } from '@/nucleo/acciones-de-pantalla'
import { api, ErrorApi } from '@/nucleo/api'
import { useSesion } from '@/nucleo/sesion'
import { cn } from '@/lib/utils'
import { AsignarEquipo, DevolverEquipo, TransferirEquipo } from './accion-asignacion'
import { DarDeBaja } from './accion-baja'
import { CambiarEstado } from './accion-estado'
import { ImprimirEtiqueta } from './accion-etiqueta'
import { CambiarUbicacion } from './accion-ubicacion'
import { VenderEquipo } from './accion-vender'
import {
  AbrirGarantia,
  EnviarGarantia,
  IntervencionGarantia,
  type PasoDeGarantia,
} from './garantia-en-curso'
import {
  API_EQUIPOS,
  ESTADOS,
  estadosParaCambiar,
  type CasoGarantia,
  type DetalleEquipo,
  type UbicacionDelEquipo,
} from './modelo'
import { ReservarEquipo } from './reservar'

type Panel =
  | 'asignar'
  | 'transferir'
  | 'devolver'
  | 'garantia'
  | 'estado'
  | 'ubicacion'
  | 'reservar'
  | 'etiqueta'
  | 'vender'
  | 'baja'
  | `garantia-${PasoDeGarantia}`

/** Una acción del equipo; si no se puede usar ahora, el motivo (se ve en el menú en vez de esconderla) */
export interface AccionDelEquipo {
  id: string
  titulo: string
  icono: LucideIcon
  motivo: string | null
  peligrosa?: boolean
  ejecutar: () => void
}

interface Grupo {
  titulo: string | null
  acciones: AccionDelEquipo[]
}

/**
 * Qué se puede hacer con el equipo según su estado y los permisos: la acción principal (y la secundaria) de la
 * cabecera, y el menú ⋯ por grupos. Lo que no se puede usar ahora se muestra con su motivo; lo que el usuario no
 * tiene permiso de hacer no se muestra.
 */
export function calcularAcciones(
  e: DetalleEquipo,
  puede: (permiso: string) => boolean,
  abrir: (panel: Panel) => void,
  extras: { registrarSoporte: () => void; eliminar: () => void },
) {
  const persona = e.asignacionActual?.persona ?? null
  const asignado = !!e.asignacionActual
  const inactivo = e.estado === 'INACTIVO'
  const garantia = e.enGarantia ? 'Primero cierra la garantía en curso' : null
  const cambiaEstado = puede('inventario.equipos.cambiar-estado')
  const puedeAsignar = puede('inventario.asignaciones.asignar')
  const puedeDevolver = puede('inventario.asignaciones.devolver')

  const accion = (
    id: string,
    titulo: string,
    icono: LucideIcon,
    motivo: string | null,
    ejecutar: () => void,
    peligrosa = false,
  ): AccionDelEquipo => ({ id, titulo, icono, motivo, ejecutar, peligrosa })

  // La principal según el estado: transferir o devolver si lo tiene alguien, asignar si está libre, y si está
  // inoperativo, enviarlo a garantía. En garantía, sus acciones están en el aviso de la cabecera.
  const principales: AccionDelEquipo[] = []
  if (!e.enGarantia) {
    if (asignado) {
      if (persona && puedeAsignar && puedeDevolver) {
        principales.push(
          accion('transferir', 'Transferir', ArrowLeftRight, null, () => abrir('transferir')),
        )
      }
      if (puedeDevolver) {
        principales.push(accion('devolver', 'Devolver', Undo2, null, () => abrir('devolver')))
      }
    } else if ((e.estado === 'DISPONIBLE' || e.estado === 'RESERVADO') && puedeAsignar) {
      principales.push(accion('asignar', 'Asignar', UserPlus, null, () => abrir('asignar')))
    } else if (e.estado === 'INOPERATIVO' && cambiaEstado) {
      principales.push(
        accion('garantia-principal', 'Enviar a garantía', ShieldCheck, null, () =>
          abrir('garantia'),
        ),
      )
    }
  }

  const soporte: AccionDelEquipo[] = []
  if (puede('soporte.tickets.atender')) {
    soporte.push(accion('soporte', 'Registrar soporte', Wrench, null, extras.registrarSoporte))
  }
  if (cambiaEstado && !inactivo) {
    soporte.push(
      accion(
        'garantia',
        'Enviar a garantía',
        ShieldCheck,
        e.enGarantia ? 'Ya tiene un caso abierto con el proveedor' : null,
        () => abrir('garantia'),
      ),
    )
  }

  const equipo: AccionDelEquipo[] = []
  if (puede('inventario.equipos.editar')) {
    equipo.push(
      accion('editar', 'Editar datos', Pencil, 'Llega con el formulario de equipos', () => {}),
    )
  }
  if (cambiaEstado) {
    const posibles = estadosParaCambiar(e)
    equipo.push(
      accion(
        'estado',
        'Cambiar estado',
        RefreshCw,
        garantia ??
          (posibles.length
            ? null
            : `Desde ${ESTADOS[e.estado].nombre.toLowerCase()} no se cambia a mano`),
        () => abrir('estado'),
      ),
    )
  }
  if (puede('inventario.equipos.editar')) {
    equipo.push(accion('ubicacion', 'Cambiar ubicación', MapPin, null, () => abrir('ubicacion')))
  }
  if (cambiaEstado && !inactivo) {
    equipo.push(
      accion(
        'reservar',
        'Reservar para alguien',
        Bookmark,
        garantia ??
          (e.estado === 'RESERVADO'
            ? 'Ya está reservado'
            : e.estado !== 'DISPONIBLE' || !e.estadosSiguientes.includes('RESERVADO')
              ? 'Solo equipos disponibles'
              : null),
        () => abrir('reservar'),
      ),
    )
  }
  equipo.push(accion('etiqueta', 'Imprimir etiqueta', Printer, null, () => abrir('etiqueta')))
  if (puede('inventario.equipos.vender') && !inactivo) {
    equipo.push(
      accion(
        'vender',
        'Vender',
        CircleDollarSign,
        asignado
          ? `Primero devuélvelo${persona ? `: está con ${persona}` : ''}`
          : e.estado !== 'DISPONIBLE'
            ? 'Solo equipos disponibles'
            : null,
        () => abrir('vender'),
      ),
    )
  }

  const peligro: AccionDelEquipo[] = []
  const conInforme = puede('inventario.equipos.dar-baja')
  if (!inactivo && (conInforme || cambiaEstado)) {
    peligro.push(
      accion(
        'baja',
        'Dar de baja',
        Archive,
        asignado
          ? 'Primero devuélvelo'
          : (garantia ??
              (!conInforme && !e.estadosSiguientes.includes('INACTIVO')
                ? `Desde ${ESTADOS[e.estado].nombre.toLowerCase()} no se da de baja`
                : null)),
        () => abrir('baja'),
        true,
      ),
    )
  }
  if (puede('inventario.equipos.eliminar')) {
    peligro.push(accion('eliminar', 'Eliminar', Trash2, null, extras.eliminar, true))
  }

  const grupos: Grupo[] = [
    { titulo: 'Soporte', acciones: soporte },
    { titulo: 'Equipo', acciones: equipo },
    { titulo: null, acciones: peligro },
  ].filter((g) => g.acciones.length > 0)

  return { principales, grupos }
}

/**
 * Las acciones del equipo en la ficha: los botones de la cabecera, el menú ⋯, la barra fija del celular, el panel
 * lateral donde se hace cada una y las mismas acciones en el buscador (Ctrl+K).
 */
export function useAccionesDelEquipo({
  e,
  ubicacion,
  caso,
  alRegistrarSoporte,
}: {
  e: DetalleEquipo
  ubicacion: UbicacionDelEquipo | null
  caso: CasoGarantia | null
  alRegistrarSoporte: () => void
}) {
  const { puede } = useSesion()
  const navigate = useNavigate()
  const queryClient = useQueryClient()
  const [panel, setPanel] = useState<Panel | null>(null)
  const [confirmar, dialogoConfirmar] = useConfirmar()
  const cerrar = () => setPanel(null)

  const eliminar = async () => {
    const si = await confirmar({
      titulo: `Eliminar ${e.etiqueta}`,
      mensaje: 'El equipo se enviará a la papelera. Podrás restaurarlo después.',
      textoConfirmar: 'Eliminar',
      peligroso: true,
    })
    if (!si) {
      return
    }
    try {
      await api.delete(`${API_EQUIPOS}/${encodeURIComponent(e.etiqueta)}`)
      void queryClient.invalidateQueries({ queryKey: ['equipos'] })
      toast.success(`Equipo ${e.etiqueta} eliminado.`)
      void navigate({ to: '/inventario/equipos' })
    } catch (error) {
      toast.error(ErrorApi.desde(error).message)
    }
  }

  const { principales, grupos } = calcularAcciones(e, puede, setPanel, {
    registrarSoporte: alRegistrarSoporte,
    eliminar,
  })

  // Para el buscador: solo las que se pueden usar ahora
  const claveBuscador = [...principales, ...grupos.flatMap((g) => g.acciones)]
    .filter((a) => !a.motivo)
    .map((a) => a.id)
    .join(',')
  const accionesBuscador = useMemo<AccionDePantalla[]>(
    () =>
      [...principales, ...grupos.flatMap((g) => g.acciones)]
        .filter((a, i, todas) => !a.motivo && todas.findIndex((b) => b.titulo === a.titulo) === i)
        .map((a) => ({ id: a.id, titulo: a.titulo, icono: a.icono, ejecutar: a.ejecutar })),
    // Las acciones cambian cuando cambia cuáles se pueden usar
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [claveBuscador, e.etiqueta],
  )
  usePublicarAcciones(e.etiqueta, accionesBuscador)

  const [principal, ...secundarias] = principales

  const menu = (lado: 'bottom' | 'top', clase?: string) => (
    <DropdownMenu>
      <DropdownMenuTrigger asChild>
        <Button variant="outline" size="icon" className={clase} aria-label="Más acciones">
          <Ellipsis aria-hidden />
        </Button>
      </DropdownMenuTrigger>
      <DropdownMenuContent align="end" side={lado} className="w-64">
        {grupos.map((grupo, i) => (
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
        ))}
      </DropdownMenuContent>
    </DropdownMenu>
  )

  const boton = (a: AccionDelEquipo, variante: 'default' | 'outline', clase?: string) => {
    const Icono = a.icono
    return (
      <Button key={a.id} variant={variante} className={clase} onClick={a.ejecutar}>
        <Icono aria-hidden />
        {a.titulo}
      </Button>
    )
  }

  /** En la cabecera (escritorio y tableta) */
  const botones = (
    <div className="hidden shrink-0 items-center gap-2 md:flex">
      {secundarias.map((a) => boton(a, 'outline'))}
      {principal &&
        boton(
          principal,
          principales.length > 1 || principal.id === 'devolver' ? 'default' : 'default',
        )}
      {grupos.length > 0 && menu('bottom')}
    </div>
  )

  /** Fija abajo en el celular, sobre la barra de accesos */
  const barraMovil = (principal || grupos.length > 0) && (
    <>
      <div className="h-16 md:hidden" aria-hidden />
      <div className="fixed inset-x-0 bottom-[calc(2.75rem+1px+env(safe-area-inset-bottom))] z-30 flex gap-2 border-t bg-background/95 p-2 backdrop-blur md:hidden">
        {secundarias.map((a) => boton(a, 'outline', 'flex-1'))}
        {principal && boton(principal, 'default', 'flex-1')}
        {grupos.length > 0 && menu('top', principal ? 'shrink-0' : 'ml-auto shrink-0')}
      </div>
    </>
  )

  const contenido = (() => {
    switch (panel) {
      case 'asignar':
        return <AsignarEquipo e={e} alTerminar={cerrar} />
      case 'transferir':
        return <TransferirEquipo e={e} alTerminar={cerrar} />
      case 'devolver':
        return <DevolverEquipo e={e} alTerminar={cerrar} />
      case 'garantia':
        return <AbrirGarantia etiqueta={e.etiqueta} alTerminar={cerrar} />
      case 'garantia-enviar':
        return caso && <EnviarGarantia caso={caso} alTerminar={cerrar} />
      case 'garantia-visita':
      case 'garantia-volvio':
        return (
          caso && (
            <IntervencionGarantia
              caso={caso}
              volvio={panel === 'garantia-volvio'}
              alTerminar={cerrar}
            />
          )
        )
      case 'estado':
        return <CambiarEstado e={e} alTerminar={cerrar} />
      case 'ubicacion':
        return (
          <CambiarUbicacion
            etiqueta={e.etiqueta}
            actual={
              ubicacion ?? {
                id: null,
                nombre: null,
                fijo: false,
                sedeId: e.sede?.id ?? null,
                estado: null,
                enUso: false,
                conPersona: !!e.asignacionActual?.persona,
              }
            }
            alTerminar={cerrar}
          />
        )
      case 'reservar':
        return <ReservarEquipo etiqueta={e.etiqueta} alTerminar={cerrar} />
      case 'etiqueta':
        return <ImprimirEtiqueta etiqueta={e.etiqueta} alTerminar={cerrar} />
      case 'vender':
        return <VenderEquipo e={e} alTerminar={cerrar} />
      case 'baja':
        return <DarDeBaja e={e} alTerminar={cerrar} />
      default:
        return null
    }
  })()

  const paneles = (
    <>
      <PanelLateral
        abierto={!!panel}
        alCerrar={cerrar}
        ancho={panel === 'vender' || panel === 'baja' || panel === 'asignar' ? 'lg' : 'md'}
      >
        {contenido}
      </PanelLateral>
      {dialogoConfirmar}
    </>
  )

  return {
    botones,
    barraMovil,
    paneles,
    abrirGarantia: (paso: PasoDeGarantia) => setPanel(`garantia-${paso}`),
  }
}
