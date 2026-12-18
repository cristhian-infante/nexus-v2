import { useState } from 'react'
import { useMutation, useQueryClient } from '@tanstack/react-query'
import { toast } from 'sonner'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'
import { SheetDescription, SheetFooter, SheetHeader, SheetTitle } from '@/components/ui/sheet'
import { BuscarPersona, type PersonaEncontrada } from '@/compartido/buscar-persona'
import { api, ErrorApi } from '@/nucleo/api'
import { cn } from '@/lib/utils'
import { API_EQUIPOS, PARA_QUE, type DetalleEquipo } from './modelo'

const hoy = () => new Date().toLocaleDateString('en-CA')

/** Reservar un equipo: para quién, para qué y hasta cuándo (dentro del panel del equipo) */
export function ReservarEquipo({
  etiqueta,
  alTerminar,
}: {
  etiqueta: string
  alTerminar: () => void
}) {
  const queryClient = useQueryClient()
  const [persona, setPersona] = useState<PersonaEncontrada | null>(null)
  const [paraQue, setParaQue] = useState<string | null>(null)
  const [detalle, setDetalle] = useState('')
  const [hasta, setHasta] = useState('')
  const [errores, setErrores] = useState<Record<string, string>>({})

  const reservar = useMutation({
    mutationFn: () =>
      api.patch<DetalleEquipo>(`${API_EQUIPOS}/${encodeURIComponent(etiqueta)}/estado`, {
        estado: 'RESERVADO',
        reserva: {
          personaId: persona?.id ?? null,
          paraQue,
          detalle: detalle.trim() || null,
          hasta: hasta || null,
        },
      }),
    onSuccess: (equipo) => {
      queryClient.setQueryData(['equipos', 'detalle', etiqueta], equipo)
      void queryClient.invalidateQueries({ queryKey: ['equipos'] })
      toast.success(`${etiqueta} quedó reservado para ${persona?.nombre}.`)
      alTerminar()
    },
    onError: (error) => {
      const e = ErrorApi.desde(error)
      if (e.estado === 422) {
        setErrores(e.errores)
      } else {
        toast.error(e.message)
      }
    },
  })

  const enviar = (evento: React.FormEvent) => {
    evento.preventDefault()
    // Lo que se ve a simple vista se avisa sin ir al servidor; el servidor valida igual
    const faltan: Record<string, string> = {}
    if (!persona) faltan['reserva.personaId'] = 'Elige para quién es el equipo.'
    if (!paraQue) faltan['reserva.paraQue'] = 'Elige para qué se reserva.'
    if (paraQue === 'OTRO' && !detalle.trim())
      faltan['reserva.detalle'] = 'Cuenta el motivo en una línea.'
    setErrores(faltan)
    if (Object.keys(faltan).length === 0) {
      reservar.mutate()
    }
  }

  return (
    <form onSubmit={enviar} className="flex min-h-0 flex-1 flex-col" noValidate>
      <SheetHeader className="border-b">
        <SheetTitle>Reservar {etiqueta}</SheetTitle>
        <SheetDescription>Se aparta para entregárselo a una persona.</SheetDescription>
      </SheetHeader>

      <div className="flex flex-1 flex-col gap-5 overflow-y-auto p-4">
        <div className="flex flex-col gap-1.5">
          <Label htmlFor="reserva-persona">¿Para quién?</Label>
          <BuscarPersona
            id="reserva-persona"
            elegida={persona}
            alElegir={(p) => {
              setPersona(p)
              setErrores((e) => ({ ...e, 'reserva.personaId': '' }))
            }}
            invalido={!!errores['reserva.personaId']}
          />
          <Error texto={errores['reserva.personaId']} />
        </div>

        <fieldset className="flex flex-col gap-1.5">
          <legend className="mb-1.5 text-sm font-medium">¿Para qué?</legend>
          <div className="flex flex-wrap gap-1.5">
            {PARA_QUE.filter((o) => o.valor !== 'VENTA').map((opcion) => (
              <label
                key={opcion.valor}
                className={cn(
                  'cursor-pointer rounded-full border px-3 py-1 text-sm transition-colors hover:bg-muted has-focus-visible:outline-2 has-focus-visible:outline-ring',
                  paraQue === opcion.valor &&
                    'border-primary bg-primary/5 font-medium text-primary',
                )}
              >
                <input
                  type="radio"
                  name="para-que"
                  className="sr-only"
                  checked={paraQue === opcion.valor}
                  onChange={() => {
                    setParaQue(opcion.valor)
                    setErrores((e) => ({ ...e, 'reserva.paraQue': '' }))
                  }}
                />
                {opcion.texto}
              </label>
            ))}
          </div>
          <Error texto={errores['reserva.paraQue']} />
        </fieldset>

        <div className="flex flex-col gap-1.5">
          <Label htmlFor="reserva-detalle">
            {paraQue === 'OTRO' ? 'Detalle' : 'Detalle (opcional)'}
          </Label>
          <Input
            id="reserva-detalle"
            maxLength={300}
            placeholder="P. ej., ingresa el 05/01"
            value={detalle}
            aria-invalid={!!errores['reserva.detalle'] || undefined}
            onChange={(e) => setDetalle(e.target.value)}
          />
          <Error texto={errores['reserva.detalle']} />
        </div>

        <div className="flex flex-col gap-1.5">
          <Label htmlFor="reserva-hasta">¿Hasta cuándo? (opcional)</Label>
          <Input
            id="reserva-hasta"
            type="date"
            min={hoy()}
            className="w-44"
            value={hasta}
            aria-invalid={!!errores['reserva.hasta'] || undefined}
            onChange={(e) => setHasta(e.target.value)}
          />
          <p className="text-xs text-muted-foreground">
            Si pasa la fecha y no se entregó, se avisa aquí y en Calidad de datos.
          </p>
          <Error texto={errores['reserva.hasta']} />
        </div>
      </div>

      <SheetFooter className="flex-row border-t">
        <Button
          type="button"
          variant="outline"
          className="flex-1"
          onClick={alTerminar}
          disabled={reservar.isPending}
        >
          Cancelar
        </Button>
        <Button type="submit" className="flex-1" disabled={reservar.isPending}>
          {reservar.isPending ? 'Reservando…' : 'Reservar'}
        </Button>
      </SheetFooter>
    </form>
  )
}

const Error = ({ texto }: { texto?: string }) =>
  texto ? <p className="text-sm text-destructive">{texto}</p> : null
