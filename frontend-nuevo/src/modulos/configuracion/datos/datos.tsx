import { getRouteApi } from '@tanstack/react-router'
import { Encabezado } from '@/diseno/encabezado'
import { useTituloDePantalla } from '@/nucleo/camino'
import { useSesion } from '@/nucleo/sesion'
import { cn } from '@/lib/utils'
import { CargaInicial } from './carga'
import { CopiasDeSeguridad } from './copias'
import { Limpieza } from './limpieza'
import { PESTANAS_DATOS, type BusquedaDatos } from './modelo'

const ruta = getRouteApi('/con-sesion/configuracion/datos')

/** Administración › Datos: copias de seguridad, carga inicial y limpieza, cada una con su permiso */
export function Datos() {
  useTituloDePantalla('Datos')
  const busqueda = ruta.useSearch() as BusquedaDatos
  const navigate = ruta.useNavigate()
  const { puede } = useSesion()
  const visibles = PESTANAS_DATOS.filter((p) => puede(p.permiso))
  const pestana = (visibles.find((p) => p.id === busqueda.p) ?? visibles[0]).id

  return (
    <div className="flex w-full max-w-[100rem] flex-col gap-4">
      <Encabezado titulo="Datos">
        <nav aria-label="Secciones de datos" className="flex flex-wrap gap-1">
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
      {pestana === 'copias' && <CopiasDeSeguridad />}
      {pestana === 'carga' && <CargaInicial />}
      {pestana === 'limpieza' && <Limpieza />}
    </div>
  )
}
