import { useState } from 'react'
import { useQueryClient } from '@tanstack/react-query'
import { toast, type ExternalToast } from 'sonner'
import { ErrorApi } from '@/nucleo/api'

/** Lo que el servidor rechaza sin ser culpa de un campo: no hay dónde mostrarlo, va en el aviso */
const SIN_CAMPO = ['general', 'estado', 'formato', 'informe']

/**
 * Guardar un cambio: el aviso, los errores de cada campo a su sitio y las consultas `claves` al día. Devuelve la
 * respuesta, o null si no se guardó.
 */
export function useGuardar(...claves: string[]) {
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
      for (const clave of claves) void queryClient.invalidateQueries({ queryKey: [clave] })
      return { respuesta }
    } catch (e) {
      const error = ErrorApi.desde(e)
      setErrores(error.errores)
      const suelto = SIN_CAMPO.map((c) => error.errores[c]).find(Boolean)
      if (suelto || !Object.keys(error.errores).length) toast.error(suelto ?? error.message)
      return null
    } finally {
      setGuardando(false)
    }
  }
  return { guardando, errores, setErrores, guardar }
}
