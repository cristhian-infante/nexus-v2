import { useState } from 'react'
import { useQuery } from '@tanstack/react-query'
import { TreePalm } from 'lucide-react'
import { Button } from '@/components/ui/button'
import { useGuardar } from '@/compartido/guardar'
import { Campo, FormularioDePanel, PanelLateral } from '@/compartido/panel'
import { Seleccion } from '@/compartido/seleccion'
import { api, ErrorApi } from '@/nucleo/api'
import { API_VACACIONES } from '@/modulos/operaciones/vacaciones/modelo'

interface Persona {
  id: number
  nombre: string
}

interface Configuracion {
  actual: { aprobador: Persona | null; suplente: Persona | null; aprobadorDeVacaciones: boolean }
  candidatos: Persona[]
}

const consulta = {
  queryKey: ['vacaciones', 'aprobacion'],
  queryFn: () => api.get<Configuracion>(`${API_VACACIONES}/aprobacion`),
}

/** Quién aprueba las vacaciones del equipo de TI: es una sola persona para todos, no una por área */
export function ApruebaVacaciones() {
  const { data, error } = useQuery(consulta)
  const [abierto, setAbierto] = useState(false)
  const { aprobador, suplente, aprobadorDeVacaciones } = data?.actual ?? {}
  return (
    <section
      aria-label="Vacaciones del equipo de TI"
      className="flex items-center gap-3 border-b p-3 max-md:mb-3 max-md:rounded-2xl max-md:border max-md:bg-card"
    >
      <span className="grid size-9 shrink-0 place-items-center rounded-lg bg-accent text-primary">
        <TreePalm className="size-4.5" aria-hidden />
      </span>
      <div className="min-w-0 flex-1">
        <h2 className="text-sm font-semibold">Vacaciones del equipo de TI</h2>
        <p className="text-sm text-pretty text-muted-foreground">
          {error
            ? ErrorApi.desde(error).message
            : !data
              ? 'Cargando…'
              : aprobador
                ? `Aprueba ${aprobador.nombre}${aprobadorDeVacaciones ? ' (hoy de vacaciones)' : ''}. ${suplente ? `Suplente: ${suplente.nombre}` : 'Sin suplente'}`
                : 'Aprueba cualquiera con permiso'}
        </p>
      </div>
      <Button variant="outline" size="sm" disabled={!data} onClick={() => setAbierto(true)}>
        Cambiar
      </Button>
      <PanelLateral abierto={abierto} alCerrar={() => setAbierto(false)}>
        {abierto && <QuienAprueba alTerminar={() => setAbierto(false)} />}
      </PanelLateral>
    </section>
  )
}

/** A quién le llegan las solicitudes de vacaciones y quién lo reemplaza */
function QuienAprueba({ alTerminar }: { alTerminar: () => void }) {
  const { data, error } = useQuery(consulta)
  const [cambios, setCambios] = useState<{ aprobador?: string; suplente?: string }>({})
  const { guardando, errores, guardar } = useGuardar('vacaciones')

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
      titulo="Quién aprueba las vacaciones"
      descripcion="Las solicitudes de vacaciones le llegan solo a esta persona; si está de vacaciones, a su suplente."
      alEnviar={() => void enviar()}
      pie={
        <>
          <Button type="button" variant="outline" className="flex-1" onClick={alTerminar}>
            Cancelar
          </Button>
          <Button type="submit" className="flex-1" disabled={guardando || !data}>
            {guardando ? 'Guardando…' : 'Guardar'}
          </Button>
        </>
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
              disabled={!aprobador}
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
