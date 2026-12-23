import { useState } from 'react'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { useGuardar } from '@/compartido/guardar'
import { Campo } from '@/compartido/panel'
import { Encabezado } from '@/diseno/encabezado'
import { api } from '@/nucleo/api'
import { useCatalogosDeSoporte } from './datos'
import { API_SOPORTE, cuandoVence, errorDeTiempo, type Tiempo } from './modelo'
import { Contenido } from './piezas'

/** Tiempos de atención: en cuántas horas se responde y se soluciona según la prioridad */
export function TiemposDeAtencion() {
  const { data, error } = useCatalogosDeSoporte()
  return (
    <>
      <Encabezado titulo="Tiempos de atención" />
      <section
        aria-label="Horas por prioridad"
        className="min-h-0 overflow-y-auto rounded-xl border bg-card"
      >
        <Contenido error={error} cargando={!data}>
          {data && <Horas key={JSON.stringify(data.slas)} tiempos={data.slas} />}
        </Contenido>
      </section>
    </>
  )
}

function Horas({ tiempos }: { tiempos: Tiempo[] }) {
  const { guardando, errores, guardar } = useGuardar('catalogos')
  // De la más urgente a la menos
  const [filas, setFilas] = useState(() =>
    [...tiempos].reverse().map((t) => ({
      prioridad: t.prioridad,
      etiqueta: t.etiqueta,
      respuesta: String(t.horasRespuesta ?? ''),
      solucion: String(t.horasResolucion ?? ''),
    })),
  )
  const [inicial] = useState(filas)
  const mayor = Math.max(1, ...filas.map((f) => Number(f.solucion) || 0))
  const conError = filas.some((f) => errorDeTiempo(Number(f.respuesta), Number(f.solucion)))

  return (
    <form
      noValidate
      onSubmit={(e) => {
        e.preventDefault()
        void guardar(
          () =>
            api.put(`${API_SOPORTE}/tiempos`, {
              slas: filas.map((f) => ({
                prioridad: f.prioridad,
                horasRespuesta: Number(f.respuesta),
                horasResolucion: Number(f.solucion),
              })),
            }),
          'Tiempos guardados',
        )
      }}
    >
      <p className="px-4 py-3 text-sm text-pretty text-muted-foreground">
        Cuentan horas corridas, también de noche y en fin de semana. El reloj se detiene mientras se
        espera la respuesta de quien reportó.
      </p>
      {filas.map((f, i) => {
        const poner = (cambio: Partial<typeof f>) =>
          setFilas((p) => p.map((x, j) => (j === i ? { ...x, ...cambio } : x)))
        const respuesta = Number(f.respuesta)
        const solucion = Number(f.solucion)
        const error =
          errorDeTiempo(respuesta, solucion) ??
          errores[`slas[${i}].horasResolucion`] ??
          errores[`slas[${i}].horasRespuesta`]
        return (
          <fieldset
            key={f.prioridad}
            className="grid grid-cols-2 items-center gap-x-5 gap-y-3 border-t p-4 lg:grid-cols-[6rem_9rem_9rem_minmax(0,1fr)]"
          >
            <legend className="sr-only">Prioridad {f.etiqueta}</legend>
            <span className="col-span-2 font-semibold lg:col-span-1">{f.etiqueta}</span>
            {(
              [
                ['respuesta', 'Primera respuesta', 720],
                ['solucion', 'Solución', 2160],
              ] as const
            ).map(([clave, etiqueta, maximo]) => (
              <Campo key={clave} etiqueta={etiqueta} htmlFor={`${f.prioridad}-${clave}`}>
                <div className="flex items-center gap-2">
                  <Input
                    id={`${f.prioridad}-${clave}`}
                    type="number"
                    inputMode="numeric"
                    min={1}
                    max={maximo}
                    className="w-20 tabular-nums"
                    aria-invalid={!!error}
                    value={f[clave]}
                    onChange={(e) => poner({ [clave]: e.target.value })}
                  />
                  <span className="text-sm text-muted-foreground">horas</span>
                </div>
              </Campo>
            ))}
            <div className="col-span-2 lg:col-span-1">
              {error ? (
                <p role="alert" className="text-sm text-destructive">
                  {error}
                </p>
              ) : (
                <>
                  <div aria-hidden className="relative h-2.5 overflow-hidden rounded-full bg-muted">
                    <span
                      className="absolute inset-y-0 left-0 rounded-full bg-primary/35"
                      style={{ width: `${Math.max(3, (100 * solucion) / mayor)}%` }}
                    />
                    <span
                      className="absolute inset-y-0 left-0 rounded-full bg-primary"
                      style={{ width: `${Math.max(1.5, (100 * respuesta) / mayor)}%` }}
                    />
                  </div>
                  <p className="mt-1.5 text-sm text-pretty text-muted-foreground">
                    Si llega hoy a las 10:00, se responde {cuandoVence(respuesta)} y se soluciona{' '}
                    {cuandoVence(solucion)}, como máximo.
                  </p>
                </>
              )}
            </div>
          </fieldset>
        )
      })}
      <footer className="flex flex-wrap items-center gap-3 border-t p-4">
        <p className="min-w-0 flex-1 text-sm text-pretty text-muted-foreground">
          Valen para los tickets nuevos y para los que cambien de prioridad.
        </p>
        <Button type="submit" disabled={guardando || conError || filas === inicial}>
          {guardando ? 'Guardando…' : 'Guardar tiempos'}
        </Button>
      </footer>
    </form>
  )
}
