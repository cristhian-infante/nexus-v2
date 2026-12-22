import { useState } from 'react'
import { useQuery, useQueryClient } from '@tanstack/react-query'
import { Loader2 } from 'lucide-react'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { useGuardar } from '@/compartido/guardar'
import { Campo, FormularioDePanel, PanelLateral } from '@/compartido/panel'
import { api, ErrorApi } from '@/nucleo/api'
import { nombreApp } from '@/nucleo/marca'
import { useSesion } from '@/nucleo/sesion'
import {
  API_CARGA,
  API_SOLICITUDES,
  deLosInactivos,
  nombreDeTabla,
  PUEDE_CARGAR,
  PUEDE_SOLICITUDES,
  type Inactivos,
} from './modelo'

interface Limpiable {
  id: 'inactivos' | 'importadas' | 'vaciar'
  permiso: string
  titulo: string
  detalle: string
  boton: string
  /** Lo que hay que escribir para confirmar */
  palabra: string
  /** Qué se borraría, con cuántos de cada uno */
  contar: () => Promise<[string, number][]>
  borrar: () => Promise<unknown>
}

/** Funciones y no constantes: el nombre del sistema se conoce al arrancar */
const limpiables = (): Limpiable[] => [
  {
    id: 'inactivos',
    permiso: PUEDE_CARGAR,
    titulo: 'Equipos inactivos',
    detalle: 'Los equipos en estado Inactivo y todo su historial: asignaciones, actas y fotos.',
    boton: 'Eliminar inactivos',
    palabra: 'ELIMINAR',
    contar: async () => deLosInactivos(await api.get<Inactivos>(`${API_CARGA}/equipos-inactivos`)),
    borrar: () => api.post(`${API_CARGA}/equipos-inactivos/eliminar`, { confirmacion: 'ELIMINAR' }),
  },
  {
    id: 'importadas',
    permiso: PUEDE_SOLICITUDES,
    titulo: 'Solicitudes importadas',
    detalle: `Solo las que vinieron de la lista de Microsoft, para importarla de nuevo limpia. Las hechas en ${nombreApp()} se quedan.`,
    boton: 'Borrar importadas',
    palabra: 'BORRAR',
    contar: async () => {
      const r = await api.get<{ solicitudes: number; conAsignacion: number }>(
        `${API_SOLICITUDES}/importadas`,
      )
      return (
        [
          ['Solicitudes', r.solicitudes],
          ['De ellas, con equipo ya asignado (la asignación se queda)', r.conAsignacion],
        ] as [string, number][]
      ).filter(([, n]) => n > 0)
    },
    borrar: () => api.post(`${API_SOLICITUDES}/importadas/borrar`),
  },
  {
    id: 'vaciar',
    permiso: PUEDE_CARGAR,
    titulo: 'Vaciar todo',
    detalle:
      'Deja el sistema como recién instalado. Se quedan los roles y permisos; tendrás que volver a ingresar.',
    boton: `Vaciar ${nombreApp()}`,
    palabra: `VACIAR ${nombreApp().toUpperCase()}`,
    contar: async () =>
      Object.entries(await api.get<Record<string, number>>(`${API_CARGA}/vaciar`))
        .filter(([, n]) => n > 0)
        .sort((a, b) => b[1] - a[1])
        .map(([tabla, n]) => [nombreDeTabla(tabla), n]),
    // La palabra que espera la API es fija; la que se escribe lleva el nombre del sistema
    borrar: () => api.post(`${API_CARGA}/vaciar`, { confirmacion: 'VACIAR NEXUS' }),
  },
]

/** Borrar en bloque. Siempre: ver qué se va, copia de seguridad antes y escribir la palabra */
export function Limpieza() {
  const { puede } = useSesion()
  const [abierto, setAbierto] = useState<Limpiable | null>(null)
  return (
    <>
      <p className="text-sm text-pretty text-muted-foreground">
        Nada de esto se deshace. Antes de borrar se hace una copia de seguridad; si la copia falla,
        no se borra nada.
      </p>
      <ul className="grid gap-4 lg:grid-cols-3">
        {limpiables()
          .filter((l) => puede(l.permiso))
          .map((l) => (
            <li key={l.id} className="flex flex-col gap-2 rounded-xl border bg-card p-5">
              <h2 className="font-semibold">{l.titulo}</h2>
              <p className="flex-1 text-sm text-pretty text-muted-foreground">{l.detalle}</p>
              <Button
                variant="outline"
                size="sm"
                className="mt-2 self-start"
                onClick={() => setAbierto(l)}
              >
                Ver qué se borraría
              </Button>
            </li>
          ))}
      </ul>
      <PanelLateral abierto={!!abierto} alCerrar={() => setAbierto(null)}>
        {abierto && <Borrar limpiable={abierto} alCerrar={() => setAbierto(null)} />}
      </PanelLateral>
    </>
  )
}

function Borrar({ limpiable: l, alCerrar }: { limpiable: Limpiable; alCerrar: () => void }) {
  const cliente = useQueryClient()
  const { data, error } = useQuery({
    queryKey: ['limpieza', l.id],
    queryFn: l.contar,
    staleTime: 0,
    gcTime: 0,
  })
  const [palabra, setPalabra] = useState('')
  const { guardando, guardar } = useGuardar()
  const listo = !!data?.length && palabra.trim() === l.palabra

  const borrar = async () => {
    if (!listo) return
    if (!(await guardar(l.borrar, 'Listo: se borró y quedó una copia de seguridad'))) return
    if (l.id === 'vaciar') {
      // También se borraron las sesiones: hay que volver a ingresar
      window.location.href = '/ingresar'
      return
    }
    void cliente.invalidateQueries()
    alCerrar()
  }

  return (
    <FormularioDePanel
      titulo={l.titulo}
      descripcion={l.detalle}
      alEnviar={() => void borrar()}
      pie={
        <>
          <Button type="submit" variant="destructive" disabled={!listo || guardando}>
            {guardando && <Loader2 className="animate-spin" aria-hidden />}
            {guardando ? 'Copiando y borrando…' : l.boton}
          </Button>
          <Button type="button" variant="outline" disabled={guardando} onClick={alCerrar}>
            Cancelar
          </Button>
        </>
      }
    >
      {error && <p role="alert">{ErrorApi.desde(error).message}</p>}
      {!data && !error && <p className="text-sm text-muted-foreground">Contando…</p>}
      {data?.length === 0 && <p className="text-sm">No hay nada que borrar.</p>}
      {!!data?.length && (
        <>
          <dl className="divide-y rounded-lg border text-sm">
            {data.map(([titulo, n]) => (
              <div key={titulo} className="flex justify-between gap-4 px-3 py-2">
                <dt className="text-pretty">{titulo}</dt>
                <dd className="font-medium tabular-nums">{n.toLocaleString('es-PE')}</dd>
              </div>
            ))}
          </dl>
          <Campo
            etiqueta={
              <>
                Escribe <strong>{l.palabra}</strong> para confirmar
              </>
            }
            htmlFor="palabra"
          >
            <Input
              id="palabra"
              autoComplete="off"
              value={palabra}
              onChange={(e) => setPalabra(e.target.value)}
            />
          </Campo>
        </>
      )}
    </FormularioDePanel>
  )
}
