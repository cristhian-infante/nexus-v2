import { useState } from 'react'
import { SearchX } from 'lucide-react'
import { Button } from '@/components/ui/button'
import { useVistaRapida } from '@/compartido/vista-rapida'
import { ErrorApi } from '@/nucleo/api'
import { filtrar } from './modelo'

const POR_TANDA = 50

/** Las filas de una revisión que coinciden con la búsqueda, por tandas */
export function Filas<T>({
  filas,
  buscado,
  texto,
  clave,
  children,
}: {
  filas: T[]
  buscado: string | undefined
  /** Dónde se busca */
  texto: (fila: T) => string
  clave: (fila: T) => React.Key
  children: (fila: T) => React.ReactNode
}) {
  const [tope, setTope] = useState(POR_TANDA)
  const lista = filtrar(filas, texto, buscado)
  if (!lista.length) return <SinFilas buscado={buscado} />
  return (
    <>
      <ul className="divide-y">
        {lista.slice(0, tope).map((f) => (
          <li key={clave(f)} className="px-4 py-3">
            {children(f)}
          </li>
        ))}
      </ul>
      {lista.length > tope && (
        <div className="border-t p-3 text-center">
          <Button variant="outline" size="sm" onClick={() => setTope(tope + POR_TANDA)}>
            Mostrar más ({lista.length - tope})
          </Button>
        </div>
      )}
    </>
  )
}

export function SinFilas({ buscado }: { buscado?: string }) {
  return (
    <div className="flex flex-col items-center gap-2 p-10 text-center">
      <SearchX className="size-6 text-muted-foreground" aria-hidden />
      <p className="text-sm text-muted-foreground">
        {buscado ? 'Nada coincide con la búsqueda.' : 'No hay pendientes.'}
      </p>
    </div>
  )
}

/** Quién o qué es la fila, su detalle debajo, y a la derecha lo que se puede hacer */
export function Fila({
  titulo,
  detalle,
  children,
}: {
  titulo: React.ReactNode
  detalle?: React.ReactNode
  children?: React.ReactNode
}) {
  return (
    <div className="flex flex-wrap items-center gap-x-4 gap-y-2">
      <div className="min-w-0 flex-1 basis-56">
        <div className="text-sm font-medium wrap-anywhere">{titulo}</div>
        {detalle && <div className="text-xs text-pretty text-muted-foreground">{detalle}</div>}
      </div>
      {children}
    </div>
  )
}

/** La etiqueta de un equipo: abre su vista rápida al lado */
export function EtiquetaDeEquipo({ etiqueta }: { etiqueta: string }) {
  const vista = useVistaRapida()
  return (
    <button
      type="button"
      className="font-medium underline-offset-4 hover:underline"
      onClick={() => vista.abrir('equipo', etiqueta)}
    >
      {etiqueta}
    </button>
  )
}

/** Carga o error de lo que pide cada revisión */
export function Estado({ error }: { error: unknown }) {
  return (
    <p role={error ? 'alert' : 'status'} className="p-6 text-center text-sm text-muted-foreground">
      {error ? ErrorApi.desde(error).message : 'Cargando…'}
    </p>
  )
}
