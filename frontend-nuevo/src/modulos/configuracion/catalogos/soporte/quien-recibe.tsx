import { useState } from 'react'
import { ChevronDown } from 'lucide-react'
import { Button } from '@/components/ui/button'
import { Popover, PopoverContent, PopoverTrigger } from '@/components/ui/popover'
import { api } from '@/nucleo/api'
import { useAlMomento } from './datos'
import {
  API_SOPORTE,
  datosDeParte,
  PARTES,
  type CatalogosDeSoporte,
  type Parte,
  type Responsable,
} from './modelo'

/** A quién le llegan directo los tickets de un módulo o una aplicación; se guarda al marcar */
export function QuienRecibe({
  datos,
  pregunta,
  parte,
}: {
  datos: CatalogosDeSoporte
  pregunta: string
  parte: Parte
}) {
  const alMomento = useAlMomento()
  const { tecnicos } = datos
  const alCambiar = (responsables: Responsable[]) =>
    alMomento(
      () =>
        api.put(
          `${API_SOPORTE}/${PARTES[pregunta].ruta}/${parte.id}`,
          datosDeParte(datos, pregunta, { ...parte, responsables }),
        ),
      responsables.length ? 'Guardado: le llegan directo' : 'Guardado: según reparto',
    )
  const [guardando, setGuardando] = useState(false)
  const elegidos = parte.responsables
  return (
    <Popover>
      <PopoverTrigger asChild>
        <Button
          variant="outline"
          size="sm"
          className="h-8 max-w-40 min-w-0 shrink justify-between font-normal"
          aria-label={`Quién recibe ${parte.nombre}`}
        >
          <span className="truncate">
            {elegidos.length === 0
              ? 'Según reparto'
              : elegidos.length === 1
                ? elegidos[0].nombre
                : `${elegidos.length} técnicos`}
          </span>
          <ChevronDown className="opacity-60" aria-hidden />
        </Button>
      </PopoverTrigger>
      <PopoverContent align="end" className="w-64 gap-1 p-2">
        {tecnicos.length === 0 && (
          <p className="p-2 text-sm text-muted-foreground">Aún no hay técnicos de TI.</p>
        )}
        {tecnicos.map((t) => {
          const si = elegidos.some((r) => r.id === t.id)
          return (
            <label
              key={t.id}
              className="flex cursor-pointer items-center gap-2.5 rounded-md px-2 py-1.5 text-sm hover:bg-muted"
            >
              <input
                type="checkbox"
                className="size-4 accent-primary"
                checked={si}
                disabled={guardando}
                onChange={() => {
                  setGuardando(true)
                  void alCambiar(
                    si
                      ? elegidos.filter((r) => r.id !== t.id)
                      : [...elegidos, { id: t.id, nombre: t.nombre }],
                  ).finally(() => setGuardando(false))
                }}
              />
              {t.nombre}
            </label>
          )
        })}
        <p className="px-2 pt-1 text-xs text-pretty text-muted-foreground">
          Si marcas varios, le llega al que tenga menos pendientes.
        </p>
      </PopoverContent>
    </Popover>
  )
}
