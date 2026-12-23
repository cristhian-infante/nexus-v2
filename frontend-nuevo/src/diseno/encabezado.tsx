import { createContext, useContext, type ReactNode } from 'react'
import { createPortal } from 'react-dom'

/** El hueco de la franja azul donde cada pantalla pone su encabezado; lo da el armazón */
export const LugarDelEncabezado = createContext<HTMLElement | null | undefined>(undefined)

/**
 * El título de la pantalla y sus botones, en la franja azul de arriba (`children` van a la derecha). Se escribe dentro
 * del módulo, donde están sus datos y sus permisos, y se muestra en la franja. Fuera del armazón queda donde se escribió.
 */
export function Encabezado({
  titulo,
  detalle,
  debajo,
  children,
}: {
  titulo: ReactNode
  /** Al lado del título: cuántos hay, la fecha… */
  detalle?: ReactNode
  /** Bajo el título, a todo el ancho: las cifras de Inicio */
  debajo?: ReactNode
  children?: ReactNode
}) {
  const lugar = useContext(LugarDelEncabezado)
  const contenido = (
    <>
      <div className="flex min-h-10 flex-wrap items-center gap-x-3 gap-y-2">
        <h1 className="text-[1.375rem] leading-tight font-semibold tracking-[-0.01em]">{titulo}</h1>
        {detalle && <p className="text-sm opacity-80">{detalle}</p>}
        {children && (
          <div className="flex flex-wrap items-center gap-2 md:ml-auto print:hidden">
            {children}
          </div>
        )}
      </div>
      {debajo}
    </>
  )
  if (lugar === undefined) return contenido
  return lugar && createPortal(contenido, lugar)
}
