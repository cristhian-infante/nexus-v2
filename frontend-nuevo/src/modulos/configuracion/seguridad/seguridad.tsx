import { getRouteApi } from '@tanstack/react-router'
import { Encabezado } from '@/diseno/encabezado'
import { useTituloDePantalla } from '@/nucleo/camino'
import { cn } from '@/lib/utils'
import { useSesion } from '@/nucleo/sesion'
import { Auditoria } from './auditoria'
import { UsuariosDeMicrosoft } from './microsoft'
import { PESTANAS, type BusquedaSeguridad } from './modelo'
import { Roles } from './roles'

const ruta = getRouteApi('/con-sesion/configuracion/seguridad')

/** Administración › Seguridad: roles y permisos, usuarios desde Microsoft y auditoría, cada uno con su permiso */
export function Seguridad() {
  useTituloDePantalla('Seguridad')
  const busqueda = ruta.useSearch() as BusquedaSeguridad
  const navigate = ruta.useNavigate()
  const { puede } = useSesion()
  const visibles = PESTANAS.filter((p) => puede(p.permiso))
  const pestana = (visibles.find((p) => p.id === busqueda.p) ?? visibles[0]).id

  return (
    <div className="flex flex-col gap-3 lg:h-[calc(100dvh-var(--alto-armazon))]">
      <Encabezado titulo="Seguridad">
        <nav aria-label="Secciones de seguridad" className="flex flex-wrap gap-1">
          {visibles.map((p) => (
            <button
              key={p.id}
              type="button"
              aria-current={pestana === p.id ? 'page' : undefined}
              onClick={() => void navigate({ search: { p: p.id } })}
              className={cn(
                'rounded-md px-3 py-1 text-sm transition-colors',
                pestana === p.id
                  ? 'bg-accent font-medium text-accent-foreground'
                  : 'text-muted-foreground hover:bg-muted hover:text-foreground',
              )}
            >
              {p.titulo}
            </button>
          ))}
        </nav>
      </Encabezado>
      {pestana === 'roles' && <Roles />}
      {pestana === 'microsoft' && <UsuariosDeMicrosoft />}
      {pestana === 'auditoria' && <Auditoria />}
    </div>
  )
}
