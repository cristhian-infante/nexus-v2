import { useQuery, useQueryClient } from '@tanstack/react-query'
import { getRouteApi } from '@tanstack/react-router'
import { toast } from 'sonner'
import { api, ErrorApi } from '@/nucleo/api'
import type { BusquedaCatalogos } from '../definiciones'
import {
  API_RESPONSABLES,
  API_SOPORTE,
  type CatalogosDeSoporte,
  type ConfiguracionResponsables,
} from './modelo'

const ruta = getRouteApi('/con-sesion/configuracion/catalogos')

export const CONSULTA_SOPORTE = ['catalogos', 'soporte'] as const

/** activo: false para no pedirlos a quien no tiene el permiso */
export const useCatalogosDeSoporte = (activo = true) =>
  useQuery({
    enabled: activo,
    queryKey: CONSULTA_SOPORTE,
    queryFn: () => api.get<CatalogosDeSoporte>(API_SOPORTE),
  })

export const useResponsables = (activo = true) =>
  useQuery({
    enabled: activo,
    queryKey: ['solicitudes', 'responsables'],
    queryFn: () => api.get<ConfiguracionResponsables>(API_RESPONSABLES),
  })

/** El elemento abierto al lado, en la dirección (?id=) */
export function useAbierto() {
  const { id } = ruta.useSearch() as BusquedaCatalogos
  const navigate = ruta.useNavigate()
  const abrir = (nuevo: BusquedaCatalogos['id']) =>
    void navigate({ search: (p) => ({ ...p, id: nuevo }), replace: true, resetScroll: false })
  return { id, abrir }
}

/** Estos catálogos alimentan los formularios de tickets y de solicitudes: al cambiar algo, también se vuelven a pedir */
export function useRecargar() {
  const cliente = useQueryClient()
  return () =>
    Promise.all(
      ['catalogos', 'tickets', 'solicitudes'].map((clave) =>
        cliente.invalidateQueries({ queryKey: [clave] }),
      ),
    )
}

/** Un cambio que se guarda al momento (activar, ordenar, eliminar): avisa y pone la lista al día */
export function useAlMomento() {
  const recargar = useRecargar()
  return async (pedido: () => Promise<unknown>, aviso: string): Promise<boolean> => {
    try {
      await pedido()
      toast.success(aviso, { id: 'catalogo-soporte' })
      return true
    } catch (e) {
      const error = ErrorApi.desde(e)
      toast.error(Object.values(error.errores)[0] ?? error.message)
      return false
    } finally {
      await recargar()
    }
  }
}
