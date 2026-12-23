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
        {/* En el celular el título va grande, con el detalle debajo */}
        <div className="min-w-[45%] flex-1 md:contents">
          <h1 className="text-[1.625rem] leading-tight font-semibold tracking-[-0.01em] md:text-[1.375rem]">
            {titulo}
          </h1>
          {detalle && (
            <p className="text-sm max-md:text-muted-foreground md:opacity-80">{detalle}</p>
          )}
        </div>
        {children && (
          <div className="flex max-w-full flex-wrap items-center gap-2 md:ml-auto print:hidden">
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
