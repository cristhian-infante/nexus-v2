import { useState } from 'react'
import { useQuery, useQueryClient } from '@tanstack/react-query'
import { toast } from 'sonner'
import { CircleAlert, MapPin, Printer, RefreshCw, X } from 'lucide-react'
import { Button } from '@/components/ui/button'
import { Textarea } from '@/components/ui/textarea'
import { Seleccion } from '@/compartido/seleccion'
import { Campo, FormularioDePanel, PanelLateral } from '@/compartido/panel'
import { api, ErrorApi } from '@/nucleo/api'
import { useSesion } from '@/nucleo/sesion'
import { ImprimirEtiqueta } from './accion-etiqueta'
import {
  API_EQUIPOS,
  ESTADOS,
  PIDEN_MOTIVO,
  type EstadoEquipo,
  type FilaEquipo,
  type OpcionesEquipo,
} from './modelo'

type Lote = 'etiquetas' | 'ubicacion' | 'estado'

/** Los estados que se ponen a varios a la vez (reservar, asignar y dar de baja son de uno en uno) */
const ESTADOS_EN_LOTE: EstadoEquipo[] = [
  'DISPONIBLE',
  'EN_MANTENIMIENTO',
  'EN_REPARACION',
  'INOPERATIVO',
]

/** Lo que no se pudo con uno de los equipos, con el motivo que dio el servidor */
interface Fallo {
  etiqueta: string
  motivo: string
}

/** Aplica la misma acción a cada equipo, uno tras otro, y junta los que fallaron */
async function aplicarEnLote(etiquetas: string[], accion: (etiqueta: string) => Promise<unknown>) {
  const fallos: Fallo[] = []
  for (const etiqueta of etiquetas) {
    try {
      await accion(etiqueta)
    } catch (error) {
      const respuesta = ErrorApi.desde(error)
      fallos.push({
        etiqueta,
        motivo: Object.values(respuesta.errores)[0] ?? respuesta.message,
      })
    }
  }
  return fallos
}

/**
 * La barra de los equipos marcados en la lista: imprimir sus etiquetas, cambiarles la ubicación o el estado a todos
 * de una vez. Lo que no se pueda con alguno se lista con su motivo; el resto se aplica igual.
 */
export function BarraDeMarcados({
  marcados,
  alQuitarMarcas,
}: {
  marcados: FilaEquipo[]
  alQuitarMarcas: () => void
}) {
  const { puede } = useSesion()
  const [lote, setLote] = useState<Lote | null>(null)
  const cerrar = () => setLote(null)
  const etiquetas = marcados.map((m) => m.etiqueta)
  if (!marcados.length) {
    return null
  }

  return (
    <>
      <div className="sticky bottom-[calc(5.25rem+env(safe-area-inset-bottom))] md:bottom-4 z-20 flex flex-wrap items-center gap-2 rounded-lg border bg-background/95 p-2 pl-3 shadow-sm backdrop-blur">
        <span className="text-sm font-medium tabular-nums">
          {marcados.length} {marcados.length === 1 ? 'equipo marcado' : 'equipos marcados'}
        </span>
        <span className="flex-1" />
        <Button size="sm" variant="outline" onClick={() => setLote('etiquetas')}>
          <Printer aria-hidden />
          Imprimir etiquetas
        </Button>
        {puede('inventario.equipos.editar') && (
          <Button size="sm" variant="outline" onClick={() => setLote('ubicacion')}>
            <MapPin aria-hidden />
            Ubicación
          </Button>
        )}
        {puede('inventario.equipos.cambiar-estado') && (
          <Button size="sm" variant="outline" onClick={() => setLote('estado')}>
            <RefreshCw aria-hidden />
            Estado
          </Button>
        )}
        <Button size="icon-sm" variant="ghost" aria-label="Quitar marcas" onClick={alQuitarMarcas}>
          <X aria-hidden />
        </Button>
      </div>
      <PanelLateral abierto={!!lote} alCerrar={cerrar}>
        {lote === 'etiquetas' && <ImprimirEtiqueta etiquetas={etiquetas} alTerminar={cerrar} />}
        {lote === 'ubicacion' && (
          <UbicacionEnLote etiquetas={etiquetas} alTerminar={cerrar} alAplicar={alQuitarMarcas} />
        )}
        {lote === 'estado' && (
          <EstadoEnLote marcados={marcados} alTerminar={cerrar} alAplicar={alQuitarMarcas} />
        )}
      </PanelLateral>
    </>
  )
}

/** Lo común de los dos formularios en lote: guardar uno por uno y mostrar los que no se pudo */
function useAplicar(alTerminar: () => void, alAplicar: () => void) {
  const queryClient = useQueryClient()
  const [aplicando, setAplicando] = useState(false)
  const [fallos, setFallos] = useState<Fallo[] | null>(null)
  const aplicar = async (etiquetas: string[], accion: (etiqueta: string) => Promise<unknown>) => {
    setAplicando(true)
    const resultado = await aplicarEnLote(etiquetas, accion)
    setAplicando(false)
    void queryClient.invalidateQueries({ queryKey: ['equipos'] })
    const hechos = etiquetas.length - resultado.length
    if (hechos > 0) {
      toast.success(`${hechos} ${hechos === 1 ? 'equipo actualizado' : 'equipos actualizados'}.`)
    }
    if (resultado.length) {
      setFallos(resultado)
    } else {
      alAplicar()
      alTerminar()
    }
  }
  return { aplicando, fallos, aplicar }
}

function ListaDeFallos({ fallos }: { fallos: Fallo[] }) {
  return (
    <div className="rounded-lg border border-amber-500/40 bg-amber-500/10 p-3 text-sm" role="alert">
      <p className="flex items-center gap-2 font-medium">
        <CircleAlert className="size-4 shrink-0" aria-hidden />
        No se pudo con {fallos.length} {fallos.length === 1 ? 'equipo' : 'equipos'}:
      </p>
      <ul className="mt-2 flex flex-col gap-1">
        {fallos.map((f) => (
          <li key={f.etiqueta} className="text-pretty">
            <span className="font-mono font-medium">{f.etiqueta}</span>: {f.motivo}
          </li>
        ))}
      </ul>
    </div>
  )
}

const Pie = ({
  cancelar,
  texto,
  ocupado,
  terminado,
}: {
  cancelar: () => void
  texto: string
  ocupado: boolean
  terminado: boolean
}) =>
  terminado ? (
    <Button type="button" className="flex-1" onClick={cancelar}>
      Listo
    </Button>
  ) : (
    <>
      <Button type="button" variant="outline" className="flex-1" onClick={cancelar}>
        Cancelar
      </Button>
      <Button type="submit" className="flex-1" disabled={ocupado}>
        {ocupado ? 'Aplicando…' : texto}
      </Button>
    </>
  )

/** La misma sede y lugar para todos los marcados */
function UbicacionEnLote({
  etiquetas,
  alTerminar,
  alAplicar,
}: {
  etiquetas: string[]
  alTerminar: () => void
  alAplicar: () => void
}) {
  const [sedeId, setSedeId] = useState('')
  const [lugarId, setLugarId] = useState('')
  const [error, setError] = useState<string>()
  const { aplicando, fallos, aplicar } = useAplicar(alTerminar, alAplicar)
  const opciones = useQuery({
    queryKey: ['equipos', 'opciones'],
    queryFn: () => api.get<OpcionesEquipo>(`${API_EQUIPOS}/opciones`),
    staleTime: 5 * 60_000,
  })
  const lugares = useQuery({
    queryKey: ['ubicaciones', Number(sedeId)],
    queryFn: () =>
      api.get<{ id: number; nombre: string }[]>('/api/inventario/ubicaciones', { sedeId }),
    enabled: !!sedeId,
  })

  const enviar = () => {
    if (!sedeId) {
      setError('Elige la sede.')
      return
    }
    void aplicar(etiquetas, (etiqueta) =>
      api.patch(`${API_EQUIPOS}/${encodeURIComponent(etiqueta)}/ubicacion`, {
        sedeId: Number(sedeId),
        ubicacionId: lugarId ? Number(lugarId) : null,
        enUso: null,
      }),
    )
  }

  return (
    <FormularioDePanel
      titulo={
        etiquetas.length === 1
          ? `Ubicación de ${etiquetas[0]}`
          : `Ubicación de ${etiquetas.length} equipos`
      }
      descripcion="Todos quedan en la misma sede y lugar."
      alEnviar={enviar}
      pie={
        <Pie
          cancelar={alTerminar}
          texto="Aplicar a todos"
          ocupado={aplicando}
          terminado={!!fallos}
        />
      }
    >
      {fallos && <ListaDeFallos fallos={fallos} />}
      <Campo etiqueta="Sede" htmlFor="lote-sede" error={error}>
        <Seleccion
          id="lote-sede"
          valor={sedeId}
          invalido={!!error}
          placeholder={opciones.data ? 'Elige una sede' : 'Cargando…'}
          disabled={!opciones.data}
          alCambiar={(valor) => {
            setSedeId(valor)
            setLugarId('')
            setError(undefined)
          }}
          opciones={(opciones.data?.sedes ?? []).map((s) => ({
            valor: String(s.id),
            titulo: s.nombre,
          }))}
        />
      </Campo>
      <Campo etiqueta="Lugar (opcional)" htmlFor="lote-lugar">
        <Seleccion
          id="lote-lugar"
          valor={lugarId}
          disabled={!sedeId || lugares.isLoading}
          alCambiar={setLugarId}
          opciones={[
            { valor: '', titulo: 'Sin ubicación' },
            ...(lugares.data ?? []).map((l) => ({ valor: String(l.id), titulo: l.nombre })),
          ]}
        />
      </Campo>
      <p className="text-xs text-muted-foreground">{etiquetas.join(', ')}</p>
    </FormularioDePanel>
  )
}

/** El mismo estado (y motivo) para todos; los que no pueden pasar a ese estado se listan con su motivo */
function EstadoEnLote({
  marcados,
  alTerminar,
  alAplicar,
}: {
  marcados: FilaEquipo[]
  alTerminar: () => void
  alAplicar: () => void
}) {
  const [estado, setEstado] = useState('')
  const [motivo, setMotivo] = useState('')
  const [errores, setErrores] = useState<Record<string, string>>({})
  const { aplicando, fallos, aplicar } = useAplicar(alTerminar, alAplicar)
  const pideMotivo = PIDEN_MOTIVO.includes(estado as EstadoEquipo)
  // Los que ya están en ese estado no se tocan
  const yaEstan = marcados.filter((m) => m.estado === estado)

  const enviar = () => {
    const faltan: Record<string, string> = {}
    if (!estado) faltan.estado = 'Elige el estado.'
    if (pideMotivo && !motivo.trim()) faltan.motivo = 'Escribe el motivo.'
    setErrores(faltan)
    if (Object.keys(faltan).length) {
      return
    }
    void aplicar(
      marcados.filter((m) => m.estado !== estado).map((m) => m.etiqueta),
      (etiqueta) =>
        api.patch(`${API_EQUIPOS}/${encodeURIComponent(etiqueta)}/estado`, {
          estado,
          motivo: motivo.trim() || null,
        }),
    )
  }

  return (
    <FormularioDePanel
      titulo={
        marcados.length === 1
          ? `Estado de ${marcados[0].etiqueta}`
          : `Estado de ${marcados.length} equipos`
      }
      descripcion="Los que no puedan pasar a ese estado (por ejemplo, porque los tiene una persona) se quedan como están."
      alEnviar={enviar}
      pie={
        <Pie
          cancelar={alTerminar}
          texto="Aplicar a todos"
          ocupado={aplicando}
          terminado={!!fallos}
        />
      }
    >
      {fallos && <ListaDeFallos fallos={fallos} />}
      <Campo etiqueta="Nuevo estado" htmlFor="lote-estado" error={errores.estado}>
        <Seleccion
          id="lote-estado"
          valor={estado}
          invalido={!!errores.estado}
          placeholder="Elige el estado"
          alCambiar={setEstado}
          opciones={ESTADOS_EN_LOTE.map((e) => ({ valor: e, titulo: ESTADOS[e].nombre }))}
        />
      </Campo>
      {yaEstan.length > 0 && (
        <p className="text-xs text-muted-foreground">
          {yaEstan.length === 1 ? '1 ya está' : `${yaEstan.length} ya están`} en ese estado: no se
          tocan.
        </p>
      )}
      <Campo
        etiqueta={pideMotivo ? 'Motivo' : 'Motivo (opcional)'}
        htmlFor="lote-motivo"
        error={errores.motivo}
        ayuda="Queda en el historial de cada equipo."
      >
        <Textarea
          id="lote-motivo"
          rows={2}
          maxLength={500}
          value={motivo}
          aria-invalid={!!errores.motivo || undefined}
          onChange={(evento) => setMotivo(evento.target.value)}
        />
      </Campo>
      <p className="text-xs text-muted-foreground">{marcados.map((m) => m.etiqueta).join(', ')}</p>
    </FormularioDePanel>
  )
}
