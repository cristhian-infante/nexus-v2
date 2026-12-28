import { useState } from 'react'
import { useQueryClient } from '@tanstack/react-query'
import { toast, type ExternalToast } from 'sonner'
import { ErrorApi } from '@/nucleo/api'

/** Guardar un cambio: el aviso, los errores de cada campo a su sitio y las listas al día */
export function useGuardarSoftware() {
  const queryClient = useQueryClient()
  const [guardando, setGuardando] = useState(false)
  const [errores, setErrores] = useState<Record<string, string>>({})

  const guardar = async <T>(
    pedido: () => Promise<T>,
    aviso: string | ((respuesta: T) => string),
    /** El botón Deshacer del aviso (compartido/deshacer.ts) */
    opciones?: ExternalToast,
  ): Promise<{ respuesta: T } | null> => {
    setGuardando(true)
    setErrores({})
    try {
      const respuesta = await pedido()
      toast.success(typeof aviso === 'string' ? aviso : aviso(respuesta), opciones)
      void queryClient.invalidateQueries({ queryKey: ['software'] })
      // La ficha del equipo y Calidad de datos también muestran su software
      void queryClient.invalidateQueries({ queryKey: ['equipos'] })
      return { respuesta }
    } catch (e) {
      const error = ErrorApi.desde(e)
      setErrores(error.errores)
      if (!Object.keys(error.errores).length || error.errores.general) toast.error(error.message)
      return null
    } finally {
      setGuardando(false)
    }
  }
  return { guardando, errores, setErrores, guardar }
}
