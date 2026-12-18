import { useState } from 'react'
import { useMutation, useQueryClient } from '@tanstack/react-query'
import { toast } from 'sonner'
import { CircleCheck, CircleOff, Hammer, Wrench } from 'lucide-react'
import { Button } from '@/components/ui/button'
import { Textarea } from '@/components/ui/textarea'
import { Campo, FormularioDePanel, Opciones } from '@/compartido/panel'
import { api, ErrorApi } from '@/nucleo/api'
import {
  API_EQUIPOS,
  ESTADOS,
  PIDEN_MOTIVO,
  estadosParaCambiar,
  type DetalleEquipo,
  type EstadoEquipo,
} from './modelo'

/** Qué significa cada estado, para elegir sin dudar (la reserva y la baja tienen su propia acción) */
const DESCRIPCIONES: Partial<
  Record<EstadoEquipo, { texto: string; icono: typeof CircleCheck; motivo: string }>
> = {
  DISPONIBLE: {
    texto: 'Funciona y está listo para asignar',
    icono: CircleCheck,
    motivo: 'Qué se hizo (p. ej., se cambió la batería)',
  },
  EN_MANTENIMIENTO: {
    texto: 'Limpieza o revisión preventiva',
    icono: Wrench,
    motivo: 'Qué mantenimiento se le hace',
  },
  EN_REPARACION: {
    texto: 'Lo está reparando TI o un técnico',
    icono: Hammer,
    motivo: 'Qué falla tiene y quién lo repara',
  },
  INOPERATIVO: {
    texto: 'Tiene una falla y no se puede usar',
    icono: CircleOff,
    motivo: 'Describe la falla (p. ej., no enciende, pantalla rota)',
  },
}

/** Cambiar el estado del equipo con su motivo, que queda en el historial */
export function CambiarEstado({ e, alTerminar }: { e: DetalleEquipo; alTerminar: () => void }) {
  const queryClient = useQueryClient()
  const posibles = estadosParaCambiar(e)
  const [destino, setDestino] = useState<EstadoEquipo | null>(posibles[0] ?? null)
  const [motivo, setMotivo] = useState('')
  const [errores, setErrores] = useState<Record<string, string>>({})
  const pideMotivo = !!destino && PIDEN_MOTIVO.includes(destino)

  const cambiar = useMutation({
    mutationFn: () =>
      api.patch<DetalleEquipo>(`${API_EQUIPOS}/${encodeURIComponent(e.etiqueta)}/estado`, {
        estado: destino,
        motivo: motivo.trim() || null,
      }),
    onSuccess: (equipo) => {
      queryClient.setQueryData(['equipos', 'detalle', e.etiqueta], equipo)
      void queryClient.invalidateQueries({ queryKey: ['equipos'] })
      toast.success(`Estado cambiado a ${ESTADOS[equipo.estado].nombre}.`)
      alTerminar()
    },
    onError: (error) => {
      const respuesta = ErrorApi.desde(error)
      if (respuesta.estado === 422) {
        setErrores(respuesta.errores)
      } else {
        toast.error(respuesta.message)
      }
    },
  })

  const enviar = () => {
    if (!destino) {
      setErrores({ estado: 'Elige a qué estado pasa.' })
    } else if (pideMotivo && !motivo.trim()) {
      setErrores({ motivo: 'Cuenta el motivo: queda en el historial del equipo.' })
    } else {
      setErrores({})
      cambiar.mutate()
    }
  }

  return (
    <FormularioDePanel
      titulo={`Cambiar estado de ${e.etiqueta}`}
      descripcion={
        <>
          Ahora está{' '}
          <strong className="font-medium text-foreground">
            {ESTADOS[e.estado].nombre.toLowerCase()}
          </strong>
          . Solo ves los estados a los que puede pasar.
        </>
      }
      alEnviar={enviar}
      pie={
        <>
          <Button type="button" variant="outline" className="flex-1" onClick={alTerminar}>
            Cancelar
          </Button>
          <Button type="submit" className="flex-1" disabled={cambiar.isPending || !destino}>
            {cambiar.isPending ? 'Guardando…' : 'Cambiar estado'}
          </Button>
        </>
      }
    >
      {posibles.length === 0 ? (
        <p className="rounded-md bg-muted p-3 text-sm text-muted-foreground">
          Desde este estado no se puede pasar a otro a mano.
        </p>
      ) : (
        <Campo etiqueta="Pasa a" error={errores.estado}>
          <Opciones
            nombre="destino"
            valor={destino}
            alElegir={(estado) => {
              setDestino(estado)
              setErrores({})
            }}
            opciones={posibles.map((estado) => {
              const Icono = DESCRIPCIONES[estado]?.icono ?? CircleCheck
              return {
                valor: estado,
                titulo: ESTADOS[estado].nombre,
                detalle: DESCRIPCIONES[estado]?.texto,
                icono: (
                  <span className="relative grid size-8 shrink-0 place-items-center rounded-md bg-muted">
                    <Icono className="size-4" aria-hidden />
                    <span
                      className={`absolute -top-0.5 -right-0.5 size-2 rounded-full ring-2 ring-background ${ESTADOS[estado].punto}`}
                      aria-hidden
                    />
                  </span>
                ),
              }
            })}
          />
        </Campo>
      )}

      {destino && (
        <Campo
          etiqueta={pideMotivo ? 'Motivo' : 'Motivo (opcional)'}
          htmlFor="estado-motivo"
          error={errores.motivo}
          ayuda="Queda en el historial del equipo."
        >
          <Textarea
            id="estado-motivo"
            rows={3}
            maxLength={500}
            placeholder={DESCRIPCIONES[destino]?.motivo}
            value={motivo}
            aria-invalid={!!errores.motivo || undefined}
            onChange={(evento) => setMotivo(evento.target.value)}
          />
        </Campo>
      )}
    </FormularioDePanel>
  )
}
