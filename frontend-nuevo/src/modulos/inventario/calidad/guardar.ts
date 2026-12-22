import { useState } from 'react'
import { useQueryClient } from '@tanstack/react-query'
import { toast } from 'sonner'
import { ErrorApi } from '@/nucleo/api'

/** Dentro de "equipos": así también se refresca al devolver, asignar o editar un equipo desde aquí */
export const CLAVE_CALIDAD = ['equipos', 'calidad'] as const

export function useRecargar() {
  const queryClient = useQueryClient()
  return () => queryClient.invalidateQueries({ queryKey: ['equipos'] })
}

/** Guardar una corrección: el aviso, los errores de cada campo y la lista al día */
export function useGuardar() {
  const recargar = useRecargar()
  const [guardando, setGuardando] = useState(false)
  const [errores, setErrores] = useState<Record<string, string>>({})

  const guardar = async (
    accion: () => Promise<unknown>,
    mensaje: string | null,
  ): Promise<boolean> => {
    setGuardando(true)
    setErrores({})
    try {
      await accion()
      if (mensaje) toast.success(mensaje)
      await recargar()
      return true
    } catch (e) {
      const respuesta = ErrorApi.desde(e)
      setErrores(respuesta.errores)
      if (!Object.keys(respuesta.errores).length) toast.error(respuesta.message)
      // Si eran varias, pudo guardarse una parte
      void recargar()
      return false
    } finally {
      setGuardando(false)
    }
  }
  return { guardando, errores, guardar, setErrores }
}

export const unirTexto = (...partes: (string | null | undefined | false)[]) =>
  partes.filter(Boolean).join(' · ')

export const cuantos = (n: number, uno: string, varios: string) => `${n} ${n === 1 ? uno : varios}`
