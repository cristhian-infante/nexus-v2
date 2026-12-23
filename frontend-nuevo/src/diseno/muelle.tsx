import { Link } from '@tanstack/react-router'
import { Check, Search } from 'lucide-react'
import { cn } from '@/lib/utils'
import { useAvisos } from '@/nucleo/avisos'
import { useSesion } from '@/nucleo/sesion'
import { usePendientes } from '@/paginas/pendientes'
import { Anillo } from './anillo'
import { Cara } from './cara'
import { useFijados } from './fijados'
import { menuVisible } from './navegacion'

export type HojaAbierta = 'todo' | 'perfil' | null

const BOTON =
  'flex h-13 min-w-0 flex-col items-center justify-center gap-0.5 rounded-[1.4rem] px-2 text-xs whitespace-nowrap text-[#C4D6EC] outline-none transition-colors hover:bg-muelle-claro hover:text-white focus-visible:ring-2 focus-visible:ring-[#3FA9F5] sm:min-w-18'
const ELEGIDO = 'bg-white font-semibold text-[#0A1D3A] hover:bg-white hover:text-[#0A1D3A]'

/**
 * La barra de abajo, la misma en la computadora y en el celular: el anillo del día (Inicio), los módulos que cada
 * quien fija, Todo (buscar y el resto) y la cara del usuario.
 */
export function Muelle({
  activa,
  hoja,
  alAbrir,
}: {
  activa: string | undefined
  hoja: HojaAbierta
  alAbrir: (hoja: HojaAbierta) => void
}) {
  const { usuario, puede } = useSesion()
  const { tareas, tramos, consulta } = usePendientes()
  const { sinLeer } = useAvisos()
  const items = menuVisible(puede).flatMap((g) => g.items.filter((i) => i.ruta !== '/'))
  const { fijados } = useFijados(items.map((i) => i.ruta!))
  const enInicio = activa === '/' && !hoja
  const cerrar = () => alAbrir(null)

  return (
    <nav
      data-muelle
      aria-label="Navegación principal"
      className="pointer-events-auto fixed bottom-[calc(0.625rem+env(safe-area-inset-bottom))] left-1/2 z-40 flex max-w-[calc(100vw-1rem)] -translate-x-1/2 items-center gap-0.5 rounded-[1.9rem] bg-muelle p-1.5 shadow-[0_14px_36px_-12px_rgb(6_22_48/0.6)] print:hidden"
    >
      <Link
        to="/"
        onClick={cerrar}
        aria-current={activa === '/' ? 'page' : undefined}
        aria-label={`Inicio: ${tareas.length} por cerrar${sinLeer ? ` y ${sinLeer} avisos sin leer` : ''}`}
        className={cn(BOTON, 'relative w-13 shrink-0 px-0 sm:min-w-13', enInicio && ELEGIDO)}
      >
        <Anillo tramos={tramos} separacion={12} className="size-11" />
        <span className="absolute inset-0 grid place-items-center font-heading text-base font-bold tabular-nums">
          {consulta.data && (tareas.length || <Check className="size-4.5" strokeWidth={3} />)}
        </span>
        {sinLeer > 0 && (
          <span
            className="absolute top-0 right-0 size-3 rounded-full border-2 border-muelle bg-[#3FA9F5]"
            aria-hidden
          />
        )}
      </Link>
      <Raya />
      {fijados.map((ruta, posicion) => {
        const item = items.find((i) => i.ruta === ruta)!
        const Icono = item.icono
        return (
          <Link
            key={ruta}
            to={ruta}
            onClick={cerrar}
            aria-current={ruta === activa ? 'page' : undefined}
            className={cn(
              BOTON,
              // En el celular entran dos; los demás están en Todo
              posicion > 1 && 'hidden md:flex',
              ruta === activa && !hoja && ELEGIDO,
            )}
          >
            {Icono && <Icono className="size-5 shrink-0" aria-hidden />}
            <span className="max-w-24 truncate">{item.titulo}</span>
          </Link>
        )
      })}
      <button
        type="button"
        aria-expanded={hoja === 'todo'}
        aria-label="Todo: buscar y ver los módulos (Ctrl+K)"
        onClick={() => alAbrir(hoja === 'todo' ? null : 'todo')}
        className={cn(BOTON, hoja === 'todo' && ELEGIDO)}
      >
        <Search className="size-5" aria-hidden />
        Todo
      </button>
      <Raya />
      <button
        type="button"
        aria-expanded={hoja === 'perfil'}
        aria-label="Mi perfil"
        onClick={() => alAbrir(hoja === 'perfil' ? null : 'perfil')}
        className={cn(BOTON, 'w-13 shrink-0 px-0 sm:min-w-13', hoja === 'perfil' && ELEGIDO)}
      >
        <Cara usuario={usuario} className="size-10" />
      </button>
    </nav>
  )
}

const Raya = () => <span className="mx-1 hidden h-7 w-px bg-white/20 md:block" aria-hidden />
