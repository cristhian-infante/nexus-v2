import { useConfirmar } from '@/compartido/confirmar'
import { useGuardar } from '@/compartido/guardar'
import { api } from '@/nucleo/api'
import { apiSinInforme } from './modelo'

/** Seguir sin informe técnico, con su pregunta: el acta deja de esperarlo y a la persona se le avisa */
export function useSeguirSinInforme(asignacionId: number, etiqueta: string) {
  const [confirmar, dialogo] = useConfirmar()
  const { guardando, guardar } = useGuardar('actas', 'equipos', 'asignaciones')
  const seguirSin = async () => {
    const si = await confirmar({
      titulo: 'Seguir sin informe técnico',
      mensaje: `La devolución de ${etiqueta} ya no esperará el informe. Si el acta está por firmar, a la persona le llega el aviso.`,
      textoConfirmar: 'Seguir sin informe',
    })
    if (si)
      await guardar(() => api.post(apiSinInforme(asignacionId)), 'El acta ya no espera el informe.')
  }
  return { seguirSin, guardando, dialogo }
}
