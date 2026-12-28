import { useQuery } from '@tanstack/react-query'
import { Link } from '@tanstack/react-router'
import { useSesion } from '@/nucleo/sesion'
import type { ResumenInicio } from './inicio-modelo'
import { abiertosPorDia, cambio, consultaTendencia, resueltosPorSemana } from './tendencia'

/** Hasta aquí cada ticket tiene su tramo en la barra; con más, serían rayitas */
const TRAMOS = 24
const VENCIDO = 'bg-[#dc3a35]'
const A_TIEMPO = 'bg-[#27a566]'

const ENLACE =
  'rounded outline-none hover:underline focus-visible:ring-2 focus-visible:ring-ring [&>b]:text-base [&>b]:font-semibold [&>b]:text-foreground'

/** Cómo va soporte, en una frase, con un tramo por ticket: en rojo los vencidos */
export function ResumenDeSoporte({ soporte }: { soporte: NonNullable<ResumenInicio['soporte']> }) {
  const { puede } = useSesion()
  const { data } = useQuery({ ...consultaTendencia, enabled: puede('soporte.reportes.ver') })
  const dias = data?.reporte?.serie.agrupacion === 'dia' ? data.reporte.serie.puntos : []
  const { abiertos, vencidos, sinAsignar, resueltosSemana } = soporte
  const deAyer =
    dias.length > 1 ? cambio(abiertos, abiertosPorDia(dias, abiertos).at(-2)!, 'ayer').texto : null
  const semanas = dias.length > 1 ? resueltosPorSemana(dias) : null
  const deLaSemana = semanas && cambio(semanas.esta, semanas.anterior, 'semana').texto
  const vista = (v: string) => ({ to: '/soporte/tickets', search: { vista: v } as never })
  const frase = !abiertos
    ? 'No hay tickets abiertos'
    : !vencidos
      ? `${abiertos} ${abiertos === 1 ? 'ticket abierto, a tiempo' : 'tickets abiertos, ninguno vencido'}`
      : `${vencidos} de ${abiertos} ${abiertos === 1 ? 'ticket' : 'tickets'} ${vencidos === 1 ? 'está vencido' : 'están vencidos'}`

  return (
    <section
      aria-label="Soporte"
      className="hoja flex h-full min-w-0 flex-col justify-between gap-2.5 px-4 py-3.5"
    >
      <div className="flex flex-wrap items-baseline gap-x-2.5">
        <h2 className="text-lg leading-tight font-semibold">{frase}</h2>
        {deAyer && <span className="text-sm text-muted-foreground">{deAyer}</span>}
        <Link
          {...vista(vencidos ? 'vencidos' : 'activos')}
          className="ml-auto rounded text-sm font-medium text-primary outline-none hover:underline focus-visible:ring-2 focus-visible:ring-ring"
        >
          {vencidos ? 'Ver vencidos' : 'Ver tickets'}
        </Link>
      </div>
      {abiertos > 0 && (
        <div className="flex gap-1" aria-hidden>
          {abiertos <= TRAMOS ? (
            Array.from({ length: abiertos }, (_, i) => (
              <span
                key={i}
                className={`h-1.5 flex-1 rounded-full ${i < vencidos ? VENCIDO : A_TIEMPO}`}
              />
            ))
          ) : (
            <>
              {vencidos > 0 && (
                <span
                  className={`h-1.5 min-w-1.5 rounded-full ${VENCIDO}`}
                  style={{ flexGrow: vencidos }}
                />
              )}
              {vencidos < abiertos && (
                <span
                  className={`h-1.5 min-w-1.5 rounded-full ${A_TIEMPO}`}
                  style={{ flexGrow: abiertos - vencidos }}
                />
              )}
            </>
          )}
        </div>
      )}
      <div className="flex flex-wrap items-center gap-x-5 gap-y-2 text-sm text-muted-foreground">
        <Link {...vista('sin_asignar')} className={ENLACE}>
          <b>{sinAsignar}</b> sin asignar
        </Link>
        <Link {...vista('cerrados')} className={ENLACE}>
          <b>{resueltosSemana}</b> {resueltosSemana === 1 ? 'resuelto' : 'resueltos'} en 7 días
          {deLaSemana && <span className="max-[90rem]:hidden">, {deLaSemana}</span>}
        </Link>
      </div>
    </section>
  )
}

/** Cuántos equipos hay y cuántos están libres; lleva a la lista */
export function ResumenDeEquipos({
  estadisticas,
}: {
  estadisticas: NonNullable<ResumenInicio['estadisticas']>
}) {
  const libres = estadisticas.estados.find((e) => e.estado === 'DISPONIBLE')?.total ?? 0
  return (
    <Link
      to="/inventario/equipos"
      className="hoja flex h-full min-w-0 flex-col justify-between px-4 py-3.5 outline-none hover:brightness-[0.98] focus-visible:ring-2 focus-visible:ring-ring"
    >
      <span className="text-sm text-muted-foreground">Equipos</span>
      <b className="text-2xl leading-tight font-semibold tabular-nums">
        {estadisticas.total.toLocaleString('es-PE')}
      </b>
      <span className="text-sm text-muted-foreground">{libres} disponibles</span>
    </Link>
  )
}
