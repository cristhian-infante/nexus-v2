import { useQueryClient } from '@tanstack/react-query'
import { toast, type ExternalToast } from 'sonner'
import {
  API_PAPELERA,
  permisoParaRestaurar,
  type TipoEliminado,
} from '@/modulos/configuracion/papelera/modelo'
import { api, ErrorApi } from '@/nucleo/api'
import { useSesion } from '@/nucleo/sesion'

/**
 * El botón Deshacer del aviso de algo recién eliminado: `toast.success('… eliminado.', deshacer('sedes', id))`. Lo saca
 * de la papelera; quien no puede restaurar no lo ve.
 */
export function useDeshacer() {
  const queryClient = useQueryClient()
  const { puede } = useSesion()
  return (tipo: TipoEliminado | undefined, id: number): ExternalToast | undefined => {
    if (!tipo || !puede(permisoParaRestaurar(tipo))) return undefined
    return {
      duration: 8000,
      action: {
        label: 'Deshacer',
        onClick: () => {
          api
            .patch(`${API_PAPELERA}/${tipo}/${id}/restaurar`)
            .then(() => {
              toast.success('Restaurado.')
              // Lo restaurado vuelve a contar en muchas listas: se piden de nuevo las que están a la vista
              void queryClient.invalidateQueries()
            })
            .catch((e: unknown) => {
              const error = ErrorApi.desde(e)
              toast.error(error.errores.general ?? error.message)
            })
        },
      },
    }
  }
}
