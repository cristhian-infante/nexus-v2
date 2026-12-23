import { useState } from 'react'
import { cn } from '@/lib/utils'
import { urlApi } from '@/nucleo/api'
import { iniciales } from './navegacion'

/** La foto de Microsoft del usuario; si no tiene, sus iniciales */
export function Cara({
  usuario,
  className,
}: {
  usuario: { id: number; nombre: string }
  className?: string
}) {
  const [sinFoto, setSinFoto] = useState(false)
  return (
    <span
      className={cn(
        'relative grid size-11 shrink-0 place-items-center overflow-hidden rounded-full bg-linear-145 from-[#3FA9F5] to-[#0E5FD8] text-sm font-semibold text-white',
        className,
      )}
    >
      {iniciales(usuario.nombre)}
      {!sinFoto && (
        <img
          src={urlApi(`/api/usuarios/${usuario.id}/foto`)}
          alt=""
          className="absolute inset-0 size-full object-cover"
          onError={() => setSinFoto(true)}
        />
      )}
    </span>
  )
}
