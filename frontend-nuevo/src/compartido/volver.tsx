import { ArrowLeft } from 'lucide-react'
import { Link } from '@tanstack/react-router'
import { useCamino, useIrAEntrada } from '@/nucleo/camino'

/**
 * El único "Volver" de Nexus (docs/guia-nueva-version.md § 1.1). Si se llegó navegando, regresa en el historial al
 * lugar exacto (con su búsqueda, filtros, página y posición) y dice a dónde. Si se entró directo (un enlace de un
 * correo, de Teams), va a la pantalla de respaldo que declara cada ficha.
 */
export function Volver({ respaldo, tituloRespaldo }: { respaldo: string; tituloRespaldo: string }) {
  const camino = useCamino()
  const irA = useIrAEntrada()
  const anterior = camino.length > 1 ? camino[camino.length - 2] : null
  const clases =
    'inline-flex items-center gap-1.5 rounded-md text-sm text-muted-foreground transition-colors hover:text-foreground focus-visible:outline-2 focus-visible:outline-ring'

  if (anterior) {
    return (
      <button type="button" className={clases} onClick={() => irA(anterior)}>
        <ArrowLeft className="size-4" aria-hidden />
        Volver a {anterior.titulo}
      </button>
    )
  }
  return (
    <Link to={respaldo} className={clases}>
      <ArrowLeft className="size-4" aria-hidden />
      Volver a {tituloRespaldo}
    </Link>
  )
}
