import { Link } from '@tanstack/react-router'
import { Lock } from 'lucide-react'
import { Button } from '@/components/ui/button'
import { useTituloDePantalla } from '@/nucleo/camino'

/** Sin permiso para una pantalla: se dice aquí mismo, sin mandar a otra parte */
export function SinPermiso({ titulo }: { titulo: string }) {
  useTituloDePantalla(titulo)

  return (
    <div className="mx-auto grid max-w-md place-items-center gap-2 py-16 text-center">
      <Lock className="size-8 text-muted-foreground" aria-hidden />
      <h1 className="text-lg font-semibold">No tienes acceso a {titulo}</h1>
      <p className="text-sm text-pretty text-muted-foreground">
        Si lo necesitas para tu trabajo, pide a TI que te den el permiso.
      </p>
      <Button asChild variant="outline" className="mt-2">
        <Link to="/">Ir al inicio</Link>
      </Button>
    </div>
  )
}
