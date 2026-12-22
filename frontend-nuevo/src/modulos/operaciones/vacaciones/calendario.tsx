import { useState } from 'react'
import { useQuery } from '@tanstack/react-query'
import { ChevronLeft, ChevronRight } from 'lucide-react'
import { Button } from '@/components/ui/button'
import { Skeleton } from '@/components/ui/skeleton'
import { cn } from '@/lib/utils'
import { ErrorApi } from '@/nucleo/api'
import {
  barrasDelMes,
  enDias,
  ESTADOS,
  isoLocal,
  NOMBRES_DE_MES,
  rangoCorto,
  type Barra,
  type EstadoVacacion,
} from './modelo'
import { consultaCalendario, EstadoDeVacaciones } from './piezas'

const TONO: Record<EstadoVacacion, string> = {
  creado:
    'border border-dashed border-amber-600 bg-amber-500/15 text-amber-900 dark:text-amber-200',
  por_revisar:
    'border border-dashed border-amber-600 bg-amber-500/15 text-amber-900 dark:text-amber-200',
  pendiente: 'bg-sky-700 text-white',
  gozando: 'bg-emerald-700 text-white',
  gozado: 'bg-muted-foreground/70 text-background',
  liquidado: 'bg-muted-foreground/70 text-background',
  anulado: '',
  negras: '',
}

const mesDe = (fecha: Date, mas = 0) => new Date(fecha.getFullYear(), fecha.getMonth() + mas, 1)

/** El mes del equipo: una fila por persona y una barra por cada salida */
export function CalendarioDelEquipo({ alAbrir }: { alAbrir: (id: number) => void }) {
  const [ahora] = useState(() => new Date())
  const [mes, setMes] = useState(() => mesDe(ahora))
  const hoy = isoLocal(ahora)
  const total = new Date(mes.getFullYear(), mes.getMonth() + 1, 0).getDate()
  const { data, error } = useQuery(
    consultaCalendario(isoLocal(mes), isoLocal(new Date(mes.getFullYear(), mes.getMonth(), total))),
  )
  const dias = Array.from({ length: total }, (_, i) => {
    const fecha = new Date(mes.getFullYear(), mes.getMonth(), i + 1)
    return { numero: i + 1, finde: fecha.getDay() % 6 === 0, hoy: isoLocal(fecha) === hoy }
  })
  const barras = data ? barrasDelMes(data, mes) : new Map<number, Barra[]>()
  const nombre = `${NOMBRES_DE_MES[mes.getMonth()]} ${mes.getFullYear()}`
  const columnas = { gridTemplateColumns: `10rem repeat(${total}, minmax(1.25rem, 1fr))` }
  const descripcion = (persona: string, { ausencia: a }: Barra) =>
    `${persona}: ${rangoCorto(a.fechaInicio, a.fechaFin)}, ${enDias(a.dias)}, ${ESTADOS[a.estado].titulo.toLowerCase()}`

  return (
    <section aria-label="Calendario del equipo" className="rounded-xl border bg-card">
      <div className="flex items-center gap-1 border-b p-3">
        <h2 className="flex-1 text-sm font-medium" aria-live="polite">
          {nombre}
        </h2>
        {mes.getTime() !== mesDe(ahora).getTime() && (
          <Button variant="ghost" size="sm" onClick={() => setMes(mesDe(ahora))}>
            Hoy
          </Button>
        )}
        <Button
          variant="ghost"
          size="icon"
          className="size-8"
          aria-label="Mes anterior"
          onClick={() => setMes(mesDe(mes, -1))}
        >
          <ChevronLeft aria-hidden />
        </Button>
        <Button
          variant="ghost"
          size="icon"
          className="size-8"
          aria-label="Mes siguiente"
          onClick={() => setMes(mesDe(mes, 1))}
        >
          <ChevronRight aria-hidden />
        </Button>
      </div>

      {error ? (
        <p role="alert" className="p-4 text-sm text-muted-foreground">
          {ErrorApi.desde(error).message}
        </p>
      ) : !data ? (
        <div className="flex flex-col gap-2 p-3">
          <Skeleton className="h-8" />
          <Skeleton className="h-8" />
          <Skeleton className="h-8" />
        </div>
      ) : data.personas.length === 0 ? (
        <p className="p-4 text-sm text-muted-foreground">
          Nadie tiene el permiso de colaborador de vacaciones todavía.
        </p>
      ) : (
        <>
          <div className="hidden overflow-x-auto p-3 md:block">
            <div className="min-w-[52rem]">
              <div className="grid text-center text-[11px] text-muted-foreground" style={columnas}>
                <span />
                {dias.map((d) => (
                  <span
                    key={d.numero}
                    className={cn(
                      'rounded-t py-1 tabular-nums',
                      d.finde && 'bg-muted/60',
                      d.hoy && 'font-semibold text-primary',
                    )}
                  >
                    {d.numero}
                  </span>
                ))}
              </div>
              {data.personas.map((p) => (
                <div key={p.userId} className="relative grid h-10 border-t" style={columnas}>
                  <span className="row-start-1 flex min-w-0 flex-col justify-center pr-2 leading-tight">
                    <span className="truncate text-sm">
                      {p.nombre}
                      {p.soyYo && <span className="text-muted-foreground"> (tú)</span>}
                    </span>
                    <span className="text-[11px] text-muted-foreground tabular-nums">
                      {enDias(p.diasDelAnio)} en {mes.getFullYear()}
                    </span>
                  </span>
                  {dias.map((d) => (
                    <span
                      key={d.numero}
                      aria-hidden
                      className={cn(
                        'row-start-1',
                        d.finde && 'bg-muted/60',
                        d.hoy && 'bg-primary/10',
                      )}
                      style={{ gridColumn: d.numero + 1 }}
                    />
                  ))}
                  {(barras.get(p.userId) ?? []).map((b) => {
                    const { id, estado, fechaInicio, fechaFin } = b.ausencia
                    const clase = cn(
                      'z-10 row-start-1 mx-0.5 h-6 self-center truncate px-2 text-left text-[11px] leading-6 font-medium',
                      (estado === 'creado' || estado === 'por_revisar') && 'leading-[1.4rem]',
                      TONO[estado],
                      !b.sigueAntes && 'rounded-l-md',
                      !b.sigueDespues && 'rounded-r-md',
                    )
                    const estilo = { gridColumn: `${b.desde + 1} / ${b.hasta + 2}` }
                    // En uno o dos días no entra el texto: queda en el aviso al pasar el cursor
                    const texto = b.hasta - b.desde < 2 ? '' : rangoCorto(fechaInicio, fechaFin)
                    return id ? (
                      <button
                        key={id}
                        type="button"
                        className={cn(clase, 'hover:brightness-110')}
                        style={estilo}
                        title={descripcion(p.nombre, b)}
                        aria-label={descripcion(p.nombre, b)}
                        onClick={() => alAbrir(id)}
                      >
                        {texto}
                      </button>
                    ) : (
                      <span
                        key={`${fechaInicio}${fechaFin}`}
                        className={clase}
                        style={estilo}
                        title={descripcion(p.nombre, b)}
                      >
                        {texto}
                      </span>
                    )
                  })}
                </div>
              ))}
            </div>
          </div>

          {/* En el celular no entra un mes: las salidas en orden */}
          <ul className="divide-y md:hidden">
            {data.personas
              .flatMap((p) => (barras.get(p.userId) ?? []).map((b) => ({ p, b })))
              .sort((x, y) => x.b.ausencia.fechaInicio.localeCompare(y.b.ausencia.fechaInicio))
              .map(({ p, b: { ausencia: a } }) => (
                <li key={`${p.userId}${a.fechaInicio}`}>
                  <button
                    type="button"
                    disabled={!a.id}
                    className="flex w-full items-center gap-3 px-3 py-2.5 text-left"
                    onClick={() => a.id && alAbrir(a.id)}
                  >
                    <span className="min-w-0 flex-1 text-sm">
                      <span className="block truncate">{p.nombre}</span>
                      <span className="block text-xs text-muted-foreground">
                        {rangoCorto(a.fechaInicio, a.fechaFin)} · {enDias(a.dias)}
                      </span>
                    </span>
                    <EstadoDeVacaciones estado={a.estado} />
                  </button>
                </li>
              ))}
            {barras.size === 0 && (
              <li className="p-4 text-sm text-muted-foreground">Nadie sale en {nombre}.</li>
            )}
          </ul>
        </>
      )}
    </section>
  )
}
