import { useQuery } from '@tanstack/react-query'
import { Skeleton } from '@/components/ui/skeleton'
import { Campo, Opciones } from '@/compartido/panel'
import { api } from '@/nucleo/api'
import { CamposDelInforme } from './formulario'
import { apiInforme, type Borrador, type VistaInforme } from './modelo'

/** AHORA: se llena en el mismo formulario; DESPUES: el acta lo espera; SIN: se firma sin él */
export type CuandoInforme = 'AHORA' | 'DESPUES' | 'SIN'

/** El informe técnico de una avería dentro del formulario de la devolución o de su acta */
export function InformeAhiMismo({
  asignacionId,
  cuando,
  alCambiarCuando,
  borrador,
  alCambiar,
  errores,
}: {
  asignacionId: number
  cuando: CuandoInforme
  alCambiarCuando: (cuando: CuandoInforme) => void
  borrador: Borrador
  alCambiar: (nuevo: Borrador) => void
  errores: Record<string, string>
}) {
  // Solo las características que propone; si no llegan, el servidor pone las del modelo
  const delEquipo = useQuery({
    queryKey: ['asignaciones', 'informe', asignacionId],
    queryFn: () => api.get<VistaInforme>(apiInforme(asignacionId)),
    enabled: cuando === 'AHORA',
  })
  return (
    <>
      <Campo etiqueta="Informe técnico" error={errores.informe}>
        <Opciones<CuandoInforme>
          nombre="informe-cuando"
          columnas={3}
          valor={cuando}
          alElegir={alCambiarCuando}
          opciones={[
            { valor: 'AHORA', titulo: 'Hacerlo ahora', detalle: 'Redactarlo o subir su PDF.' },
            { valor: 'DESPUES', titulo: 'Después', detalle: 'El acta espera hasta tenerlo.' },
            { valor: 'SIN', titulo: 'Sin informe', detalle: 'El acta se firma sin él.' },
          ]}
        />
      </Campo>
      {cuando === 'AHORA' &&
        (delEquipo.isLoading ? (
          <Skeleton className="h-40 w-full" />
        ) : (
          <CamposDelInforme
            borrador={borrador}
            alCambiar={alCambiar}
            caracteristicas={delEquipo.data?.cabecera.caracteristicas ?? null}
            errores={errores}
          />
        ))}
    </>
  )
}
