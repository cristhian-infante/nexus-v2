import { useTituloDePantalla } from '@/nucleo/camino'
import { useSesion } from '@/nucleo/sesion'

/** Inicio provisional: el tablero se diseña con su propio módulo. */
export function Inicio() {
  useTituloDePantalla('Inicio')
  const { usuario } = useSesion()

  return (
    <div className="mx-auto max-w-5xl">
      <h1 className="text-2xl font-semibold tracking-tight">
        Hola, {usuario.nombre.split(' ')[0]}
      </h1>
      <p className="mt-1 text-sm text-pretty text-muted-foreground">
        Nueva versión de Nexus en construcción. Los módulos que aún no están te lo dicen al entrar.
      </p>
    </div>
  )
}
