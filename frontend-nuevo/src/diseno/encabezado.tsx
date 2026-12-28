import { createContext, useContext, type ReactNode } from 'react'
import { createPortal } from 'react-dom'
import type { LucideIcon } from 'lucide-react'
import { cn } from '@/lib/utils'

/** El hueco de la franja azul donde cada pantalla pone su encabezado; lo da el armazón */
export const LugarDelEncabezado = createContext<HTMLElement | null | undefined>(undefined)

/**
 * El título de la pantalla y sus botones, en la franja azul de arriba (`children` van a la derecha). Se escribe dentro
 * del módulo, donde están sus datos y sus permisos, y se muestra en la franja. Fuera del armazón queda donde se escribió.
 */
export function Encabezado({
  titulo,
  icono: Icono,
  detalle,
  debajo,
  children,
}: {
  titulo: ReactNode
  /** Con ícono el título va más grande, con el detalle debajo: el de Inicio */
  icono?: LucideIcon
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
        {Icono && <Icono className="mr-1 size-9 max-md:hidden" fill="currentColor" aria-hidden />}
        <div className={cn('min-w-[45%] flex-1', !Icono && 'md:contents')}>
          <h1
            className={cn(
              'text-[1.625rem] leading-tight font-semibold tracking-[-0.01em]',
              Icono ? 'md:text-[2rem] md:font-bold' : 'md:text-[1.375rem]',
            )}
          >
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
