import { useState } from 'react'
import { useQuery } from '@tanstack/react-query'
import { Button } from '@/components/ui/button'
import { useGuardar } from '@/compartido/guardar'
import { Campo, FormularioDePanel } from '@/compartido/panel'
import { Seleccion } from '@/compartido/seleccion'
import { api, ErrorApi } from '@/nucleo/api'
import { useSesion } from '@/nucleo/sesion'
import { API_VACACIONES } from './modelo'

interface Persona {
  id: number
  nombre: string
}

interface Configuracion {
  actual: { aprobador: Persona | null; suplente: Persona | null; aprobadorDeVacaciones: boolean }
  candidatos: Persona[]
}

/** A quién le llegan las solicitudes de vacaciones y quién lo reemplaza */
export function QuienAprueba({ alTerminar }: { alTerminar: () => void }) {
  const { puede } = useSesion()
  const { data, error } = useQuery({
    queryKey: ['vacaciones', 'aprobacion'],
    queryFn: () => api.get<Configuracion>(`${API_VACACIONES}/aprobacion`),
  })
  const [cambios, setCambios] = useState<{ aprobador?: string; suplente?: string }>({})
  const { guardando, errores, guardar } = useGuardar('vacaciones')
  const cambia = puede(['operaciones.vacaciones.eliminar', 'soporte.solicitudes.configurar'])

  const actual = data?.actual
  const aprobador = cambios.aprobador ?? String(actual?.aprobador?.id ?? '')
  const suplente = cambios.suplente ?? String(actual?.suplente?.id ?? '')
  // Quien ya aprueba sigue en la lista aunque le hayan quitado el permiso
  const candidatos = [
    ...new Map(
      [...(data?.candidatos ?? []), actual?.aprobador, actual?.suplente]
        .filter((p): p is Persona => !!p)
        .map((p) => [p.id, p]),
    ).values(),
  ].map((p) => ({ valor: String(p.id), titulo: p.nombre }))

  const enviar = async () => {
    const listo = await guardar(
      () =>
        api.put(`${API_VACACIONES}/aprobacion`, {
          aprobadorId: aprobador ? Number(aprobador) : null,
          suplenteId: aprobador && suplente ? Number(suplente) : null,
        }),
      'Listo: las solicitudes le llegan a quien aprueba.',
    )
    if (listo) alTerminar()
  }

  return (
    <FormularioDePanel
      titulo="Quién aprueba"
      descripcion="Las solicitudes de vacaciones le llegan solo a esta persona; si está de vacaciones, a su suplente."
      alEnviar={() => (cambia ? void enviar() : alTerminar())}
      pie={
        cambia ? (
          <>
            <Button type="button" variant="outline" className="flex-1" onClick={alTerminar}>
              Cancelar
            </Button>
            <Button type="submit" className="flex-1" disabled={guardando || !data}>
              {guardando ? 'Guardando…' : 'Guardar'}
            </Button>
          </>
        ) : (
          <Button type="submit" variant="outline" className="flex-1">
            Cerrar
          </Button>
        )
      }
    >
      {!data ? (
        <p className="text-sm text-muted-foreground">
          {error ? ErrorApi.desde(error).message : 'Cargando…'}
        </p>
      ) : (
        <>
          {actual?.aprobadorDeVacaciones && (
            <p className="rounded-lg bg-amber-500/10 px-3 py-2 text-sm text-amber-900 dark:text-amber-200">
              {actual.aprobador?.nombre} está de vacaciones: hoy{' '}
              {actual.suplente
                ? `aprueba ${actual.suplente.nombre}`
                : 'aprueban los demás con permiso'}
              .
            </p>
          )}
          <Campo etiqueta="Aprueba" htmlFor="vacacion-aprobador" error={errores.aprobadorId}>
            <Seleccion
              id="vacacion-aprobador"
              disabled={!cambia}
              valor={aprobador}
              alCambiar={(id) =>
                setCambios({ aprobador: id, suplente: !id || id === suplente ? '' : suplente })
              }
              opciones={[{ valor: '', titulo: 'Cualquiera con permiso' }, ...candidatos]}
            />
          </Campo>
          <Campo
            etiqueta="Suplente (opcional)"
            htmlFor="vacacion-suplente"
            error={errores.suplenteId}
            ayuda="Solo se puede elegir a quien tiene el permiso de editar vacaciones."
          >
            <Seleccion
              id="vacacion-suplente"
              disabled={!cambia || !aprobador}
              valor={suplente}
              alCambiar={(id) => setCambios({ aprobador, suplente: id })}
              opciones={[
                { valor: '', titulo: 'Nadie' },
                ...candidatos.filter((c) => c.valor !== aprobador),
              ]}
            />
          </Campo>
        </>
      )}
    </FormularioDePanel>
  )
}
