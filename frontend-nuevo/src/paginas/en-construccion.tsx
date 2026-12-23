import { Construction } from 'lucide-react'
import { Encabezado } from '@/diseno/encabezado'
import { useTituloDePantalla } from '@/nucleo/camino'
import { nombreApp } from '@/nucleo/marca'

/** Las pantallas del menú que todavía no tienen su módulo en la nueva versión */
export function EnConstruccion({ titulo }: { titulo: string }) {
  useTituloDePantalla(titulo)

  return (
    <div className="mx-auto max-w-3xl">
      <Encabezado titulo={titulo} />
      <div className="grid place-items-center gap-2 rounded-xl border border-dashed p-10 text-center">
        <Construction className="size-8 text-muted-foreground" aria-hidden />
        <p className="font-medium">Este módulo todavía no está en la nueva versión</p>
        <p className="max-w-sm text-sm text-pretty text-muted-foreground">
          Mientras tanto, úsalo en la versión actual de {nombreApp()}.
        </p>
      </div>
    </div>
  )
}
