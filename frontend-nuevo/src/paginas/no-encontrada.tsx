import { Link } from '@tanstack/react-router'
import { SearchX } from 'lucide-react'
import { Button } from '@/components/ui/button'
import { useTituloDePantalla } from '@/nucleo/camino'

/** Una dirección que no existe: mal escrita, o de algo que ya no está */
export function NoEncontrada() {
  useTituloDePantalla('Página no encontrada')
  return (
    <div className="grid min-h-[60dvh] place-items-center p-6">
      <div className="flex max-w-md flex-col items-center text-center">
        <SearchX className="size-8 text-muted-foreground" aria-hidden />
        <h1 className="mt-4 text-xl font-semibold text-balance">No encontramos esta página</h1>
        <p className="mt-2 text-sm text-pretty text-muted-foreground">
          Revisa la dirección, o búscalo desde el inicio.
        </p>
        <Button className="mt-6" asChild>
          <Link to="/">Ir al inicio</Link>
        </Button>
      </div>
    </div>
  )
}
