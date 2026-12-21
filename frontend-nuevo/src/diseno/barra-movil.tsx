import { Link } from '@tanstack/react-router'
import { House, Laptop, Menu, Ticket } from 'lucide-react'
import { useSidebar } from '@/components/ui/sidebar'
import { useSesion } from '@/nucleo/sesion'
import { cn } from '@/lib/utils'

/**
 * Barra de abajo en el celular: Inicio, los módulos más usados (según permisos) y Menú, que abre el menú completo.
 * Se completa módulo por módulo, como el menú lateral (el botón de escanear llega con Equipos).
 */
export function BarraMovil({ activa }: { activa: string | undefined }) {
  const { puede } = useSesion()
  const { setOpenMobile } = useSidebar()
  const accesos = [
    { titulo: 'Inicio', ruta: '/', icono: House },
    {
      titulo: 'Equipos',
      ruta: '/inventario/equipos',
      icono: Laptop,
      permiso: 'inventario.equipos.ver',
    },
    // Asignar, devolver y transferir se hacen desde la ficha del equipo (no hay pantalla de asignaciones)
    {
      titulo: 'Tickets',
      ruta: '/soporte/tickets',
      icono: Ticket,
      permiso: ['soporte.tickets.ver-todos', 'soporte.tickets.crear'],
    },
  ].filter((acceso) => puede(acceso.permiso))
  const clase = (activo: boolean) =>
    cn(
      'flex min-h-11 flex-1 flex-col items-center justify-center gap-0.5 text-[11px]',
      activo ? 'font-semibold text-primary' : 'text-muted-foreground',
    )

  return (
    <nav
      aria-label="Accesos"
      className="fixed inset-x-0 bottom-0 z-40 flex border-t bg-background/95 pb-[env(safe-area-inset-bottom)] backdrop-blur md:hidden"
    >
      {accesos.map(({ titulo, ruta, icono: Icono }) => (
        <Link key={ruta} to={ruta} className={clase(ruta === activa)}>
          <Icono className="size-5" aria-hidden />
          {titulo}
        </Link>
      ))}
      <button type="button" className={clase(false)} onClick={() => setOpenMobile(true)}>
        <Menu className="size-5" aria-hidden />
        Menú
      </button>
    </nav>
  )
}
