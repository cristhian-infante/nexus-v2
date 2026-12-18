import { useState } from 'react'
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { toast } from 'sonner'
import { Button } from '@/components/ui/button'
import { Seleccion } from '@/compartido/seleccion'
import { Campo, FormularioDePanel } from '@/compartido/panel'
import { api, ErrorApi } from '@/nucleo/api'
import { API_EQUIPOS, type OpcionesEquipo, type UbicacionDelEquipo } from './modelo'

/** Un lugar dentro de una sede (GET /api/inventario/ubicaciones?sedeId=) */
interface Lugar {
  id: number
  nombre: string
}

/**
 * Dónde está el equipo: su sede y el lugar dentro de ella (Almacén TI, Oficina de Administración…). Al cambiar la
 * sede solo se ofrecen sus lugares; un equipo fijo sin persona se puede marcar "en uso" en su lugar.
 */
export function CambiarUbicacion({
  etiqueta,
  actual,
  alTerminar,
}: {
  etiqueta: string
  actual: UbicacionDelEquipo
  alTerminar: () => void
}) {
  const queryClient = useQueryClient()
  const [sedeId, setSedeId] = useState<number | null>(actual.sedeId)
  const [lugarId, setLugarId] = useState<number | null>(actual.id)
  const [enUso, setEnUso] = useState(actual.enUso)
  const [errores, setErrores] = useState<Record<string, string>>({})
  const opciones = useQuery({
    queryKey: ['equipos', 'opciones'],
    queryFn: () => api.get<OpcionesEquipo>(`${API_EQUIPOS}/opciones`),
    staleTime: 5 * 60_000,
  })
  const lugares = useQuery({
    queryKey: ['ubicaciones', sedeId],
    queryFn: () => api.get<Lugar[]>('/api/inventario/ubicaciones', { sedeId: sedeId! }),
    enabled: !!sedeId,
  })
  const puedeEnUso = actual.fijo && !actual.conPersona

  const guardar = useMutation({
    mutationFn: () =>
      api.patch<UbicacionDelEquipo>(`${API_EQUIPOS}/${encodeURIComponent(etiqueta)}/ubicacion`, {
        sedeId,
        ubicacionId: lugarId,
        enUso: puedeEnUso ? enUso && !!lugarId : null,
      }),
    onSuccess: (ubicacion) => {
      queryClient.setQueryData(['equipos', 'ubicacion', etiqueta], ubicacion)
      void queryClient.invalidateQueries({ queryKey: ['equipos'] })
      toast.success('Ubicación actualizada.')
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

  return (
    <FormularioDePanel
      titulo={`Ubicación de ${etiqueta}`}
      descripcion="La sede donde está el equipo y el lugar dentro de ella."
      alEnviar={() => (sedeId ? guardar.mutate() : setErrores({ sedeId: 'Elige la sede.' }))}
      pie={
        <>
          <Button type="button" variant="outline" className="flex-1" onClick={alTerminar}>
            Cancelar
          </Button>
          <Button type="submit" className="flex-1" disabled={guardar.isPending}>
            {guardar.isPending ? 'Guardando…' : 'Guardar'}
          </Button>
        </>
      }
    >
      <Campo etiqueta="Sede" htmlFor="ubicacion-sede" error={errores.sedeId}>
        <Seleccion
          id="ubicacion-sede"
          valor={sedeId ? String(sedeId) : ''}
          disabled={!opciones.data}
          placeholder={opciones.data ? 'Elige una sede' : 'Cargando…'}
          alCambiar={(valor) => {
            // Otra sede: sus lugares son otros, así que se empieza sin ubicación
            setSedeId(valor ? Number(valor) : null)
            setLugarId(null)
          }}
          opciones={(opciones.data?.sedes ?? []).map((sede) => ({
            valor: String(sede.id),
            titulo: sede.nombre,
          }))}
        />
      </Campo>

      <Campo
        etiqueta="Lugar dentro de la sede"
        htmlFor="ubicacion-lugar"
        error={errores.ubicacionId}
        ayuda={
          sedeId && lugares.data?.length === 0
            ? 'Esta sede aún no tiene lugares: se agregan en Sedes › ⋯ › Ubicaciones.'
            : undefined
        }
      >
        <Seleccion
          id="ubicacion-lugar"
          valor={lugarId ? String(lugarId) : ''}
          disabled={!sedeId || lugares.isLoading}
          alCambiar={(valor) => setLugarId(valor ? Number(valor) : null)}
          opciones={[
            { valor: '', titulo: 'Sin ubicación' },
            ...(lugares.data ?? []).map((lugar) => ({
              valor: String(lugar.id),
              titulo: lugar.nombre,
            })),
          ]}
        />
      </Campo>

      {puedeEnUso && (
        <label
          className={`flex cursor-pointer items-start gap-3 rounded-md border p-3 text-sm ${lugarId ? '' : 'opacity-60'}`}
        >
          <input
            type="checkbox"
            className="mt-0.5 size-4 accent-primary"
            disabled={!lugarId}
            checked={enUso && !!lugarId}
            onChange={(evento) => setEnUso(evento.target.checked)}
          />
          <span>
            <span className="font-medium">En uso en este lugar</span>
            <span className="block text-xs text-muted-foreground">
              Queda como Asignado, sin persona. Desmárcalo cuando deje de usarse.
            </span>
            {errores.enUso && (
              <span className="block text-sm text-destructive">{errores.enUso}</span>
            )}
          </span>
        </label>
      )}
    </FormularioDePanel>
  )
}
