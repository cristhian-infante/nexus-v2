import { useQueryClient } from '@tanstack/react-query'
import { toast } from 'sonner'
import {
  Archive,
  ArrowLeftRight,
  Bookmark,
  CircleDollarSign,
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
import { useConfirmar } from '@/compartido/confirmar'
import { useDeshacer } from '@/compartido/deshacer'
import { api, ErrorApi } from '@/nucleo/api'
import type { PasoDeGarantia } from './garantia-en-curso'
import { API_EQUIPOS, ESTADOS, estadosParaCambiar, type DetalleEquipo } from './modelo'

export type Panel =
  | 'editar'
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

export interface Grupo {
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
    equipo.push(accion('editar', 'Editar datos', Pencil, null, () => abrir('editar')))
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

/** Eliminar (a la papelera) con su confirmación; al terminar, lo que pida quien lo usa (la ficha vuelve a la lista) */
export function useEliminarEquipo(despues?: () => void) {
  const queryClient = useQueryClient()
  const [confirmar, dialogo] = useConfirmar()
  const deshacer = useDeshacer()
  const eliminar = async ({ id, etiqueta }: { id: number; etiqueta: string }) => {
    const si = await confirmar({
      titulo: `Eliminar ${etiqueta}`,
      mensaje: 'El equipo se enviará a la papelera. Podrás restaurarlo después.',
      textoConfirmar: 'Eliminar',
      peligroso: true,
    })
    if (!si) {
      return
    }
    try {
      await api.delete(`${API_EQUIPOS}/${encodeURIComponent(etiqueta)}`)
      void queryClient.invalidateQueries({ queryKey: ['equipos'] })
      toast.success(`Equipo ${etiqueta} eliminado.`, deshacer('equipos', id))
      despues?.()
    } catch (error) {
      toast.error(ErrorApi.desde(error).message)
    }
  }
  return [eliminar, dialogo] as const
}
