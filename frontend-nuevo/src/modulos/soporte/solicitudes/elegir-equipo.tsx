import { useState } from 'react'
import { useQuery } from '@tanstack/react-query'
import { Check, Search } from 'lucide-react'
import { Button } from '@/components/ui/button'
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog'
import { Input } from '@/components/ui/input'
import { Skeleton } from '@/components/ui/skeleton'
import { Textarea } from '@/components/ui/textarea'
import { BuscarPersona, type PersonaEncontrada } from '@/compartido/buscar-persona'
import { Campo } from '@/compartido/panel'
import { Seleccion } from '@/compartido/seleccion'
import { api, ErrorApi } from '@/nucleo/api'
import { cn } from '@/lib/utils'
import { ETIQUETAS_CHECKLIST } from '@/modulos/inventario/equipos/modelo'
import { API_SOLICITUDES, type DetalleSolicitud, type TareaSolicitud } from './modelo'

/** Un equipo que se puede entregar (GET /api/inventario/asignaciones/equipos-asignables) */
interface EquipoAsignable {
  id: number
  etiqueta: string
  descripcion: string | null
  tipoActivoId: number | null
  nombrePc: string | null
  nombreUsuarioPc: string | null
  checklistSugerido: Record<string, boolean> | null
  categoria: 'COMPUTO' | 'MOVIL' | 'CONECTIVIDAD' | 'PERIFERICO'
  nuevo: boolean
  precioModelo: { precio: number; moneda: 'PEN' | 'USD' } | null
}

const CAMPOS_PROPIOS = [
  'general',
  'personaId',
  'equipoId',
  'precioReposicion',
  'accesorios',
  'observaciones',
]

/** La persona ya tiene un equipo del mismo tipo (409 de la API al asignar) */
interface AsignacionActiva {
  id: number
  equipoEtiqueta: string
  equipoNombre: string | null
}

/**
 * Hacer una tarea de equipos ("Entregar Laptop"): elegir el equipo del tipo pedido y los datos de la entrega. Se
 * asigna a la persona con su acta de entrega, queda vinculado a la solicitud y la tarea se marca sola.
 */
export function ElegirEquipoDeTarea({
  solicitud: s,
  tarea,
  alCerrar,
  hacer,
}: {
  solicitud: DetalleSolicitud
  tarea: TareaSolicitud
  alCerrar: () => void
  hacer: (pedido: () => Promise<DetalleSolicitud>, aviso: string | null) => Promise<boolean>
}) {
  const equipos = useQuery({
    queryKey: ['asignaciones', 'equipos-asignables'],
    queryFn: () => api.get<EquipoAsignable[]>('/api/inventario/asignaciones/equipos-asignables'),
    gcTime: 0,
  })
  // La persona de la solicitud (por su id o, si aún no se vinculó, por su documento), ya elegida; se puede cambiar
  const buscada = useQuery({
    queryKey: ['personas', 'buscar', s.documento || s.personaNombre],
    queryFn: () =>
      api.get<PersonaEncontrada[]>('/api/organizacion/personas/buscar', {
        texto: s.documento || s.personaNombre,
      }),
    enabled: s.personaId !== null || !!s.documento,
  })
  const [persona, setPersona] = useState<PersonaEncontrada | null | undefined>(undefined)
  const elegidaPersona =
    persona !== undefined
      ? persona
      : (buscada.data?.find(
          (p) => p.id === s.personaId || (!!s.documento && p.numeroDocumento === s.documento),
        ) ?? null)

  const [filtro, setFiltro] = useState('')
  const [equipo, setEquipo] = useState<EquipoAsignable | null>(null)
  const [condicion, setCondicion] = useState<'NUEVO' | 'USADO'>('USADO')
  const [precio, setPrecio] = useState('')
  const [moneda, setMoneda] = useState('PEN')
  const [nombrePc, setNombrePc] = useState('')
  const [usuarioPc, setUsuarioPc] = useState('')
  const [checklist, setChecklist] = useState<Record<string, boolean>>({})
  const [accesorios, setAccesorios] = useState('')
  const [observaciones, setObservaciones] = useState('')
  const [errores, setErrores] = useState<Record<string, string>>({})
  const [activa, setActiva] = useState<AsignacionActiva | null>(null)
  const [guardando, setGuardando] = useState(false)

  const delTipo = (equipos.data ?? []).filter(
    (e) => tarea.tipoActivoId === null || e.tipoActivoId === tarea.tipoActivoId,
  )
  const texto = filtro.trim().toLowerCase()
  const visibles = delTipo
    .filter((e) => !texto || `${e.etiqueta} ${e.descripcion ?? ''}`.toLowerCase().includes(texto))
    .slice(0, 40)
  const computo = equipo?.categoria === 'COMPUTO'
  const items = Object.keys(ETIQUETAS_CHECKLIST).filter(
    (clave) => clave in (equipo?.checklistSugerido ?? {}),
  )
  // Un error que no es de un campo de aquí (p. ej. del acta o de la persona)
  const otroError =
    errores.general ??
    Object.entries(errores).find(([campo]) => !CAMPOS_PROPIOS.includes(campo))?.[1]
  const todos = items.length > 0 && items.every((clave) => checklist[clave])

  const elegir = (e: EquipoAsignable) => {
    setEquipo(e)
    setCondicion(e.nuevo ? 'NUEVO' : 'USADO')
    setPrecio(e.precioModelo ? String(e.precioModelo.precio) : '')
    setMoneda(e.precioModelo?.moneda ?? 'PEN')
    setNombrePc(e.nombrePc ?? '')
    setUsuarioPc(e.nombreUsuarioPc ?? '')
    setChecklist({ ...(e.checklistSugerido ?? {}) })
    setActiva(null)
    setErrores({})
  }

  const fallo = (e: unknown) => {
    const error = ErrorApi.desde(e)
    if (error.errores.tieneAsignacionActiva && error.cuerpo.asignacionActiva) {
      setActiva(error.cuerpo.asignacionActiva as AsignacionActiva)
    } else if (Object.keys(error.errores).length) {
      setErrores(error.errores)
    } else {
      setErrores({ general: error.message })
    }
  }

  const guardar = async (confirmarDoble = false) => {
    if (!equipo) {
      setErrores({ equipoId: 'Elige el equipo que se entrega.' })
      return
    }
    if (!elegidaPersona) {
      setErrores({ personaId: 'Elige a la persona que lo recibe.' })
      return
    }
    setGuardando(true)
    setErrores({})
    try {
      const detalle = await api.post<DetalleSolicitud>(
        `${API_SOLICITUDES}/${s.id}/tareas/${tarea.id}/equipo`,
        {
          equipoId: equipo.id,
          personaId: elegidaPersona.id,
          nombrePc: computo ? nombrePc : null,
          nombreUsuarioPc: computo ? usuarioPc : null,
          precioReposicion: precio === '' ? null : Number(precio),
          monedaReposicion: moneda,
          condicionEquipo: condicion,
          accesorios,
          observaciones,
          checklist: items.length ? checklist : null,
          lineas: null,
          confirmarDobleAsignacion: confirmarDoble,
        },
      )
      await hacer(
        () => Promise.resolve(detalle),
        `${equipo.etiqueta} asignado y tarea hecha. Su acta queda pendiente de firma.`,
      )
      alCerrar()
    } catch (e) {
      fallo(e)
    } finally {
      setGuardando(false)
    }
  }

  const usarLaQueTiene = async (a: AsignacionActiva) => {
    setGuardando(true)
    try {
      const detalle = await api.post<DetalleSolicitud>(
        `${API_SOLICITUDES}/${s.id}/tareas/${tarea.id}/asignaciones/${a.id}`,
        {},
      )
      await hacer(
        () => Promise.resolve(detalle),
        `Tarea hecha con ${a.equipoEtiqueta}, que ya tenía asignado.`,
      )
      alCerrar()
    } catch (e) {
      setActiva(null)
      fallo(e)
    } finally {
      setGuardando(false)
    }
  }

  return (
    <Dialog open onOpenChange={(a) => !a && !guardando && alCerrar()}>
      <DialogContent className="max-h-[90dvh] gap-4 overflow-y-auto sm:max-w-xl">
        <DialogHeader>
          <DialogTitle>{tarea.titulo}</DialogTitle>
          <DialogDescription>
            Se asigna a la persona con su acta de entrega y la tarea queda hecha.
          </DialogDescription>
        </DialogHeader>

        <Campo etiqueta="Recibe" htmlFor="tarea-persona" error={errores.personaId}>
          <BuscarPersona
            id="tarea-persona"
            elegida={elegidaPersona}
            alElegir={(p) => {
              setPersona(p)
              setActiva(null)
            }}
            invalido={!!errores.personaId}
          />
        </Campo>

        <div className="flex flex-col gap-1.5">
          <span className="text-sm font-medium">
            {tarea.tipoEquipo ? `${tarea.tipoEquipo} disponible` : 'Equipo disponible'}
          </span>
          <div className="relative">
            <Search
              className="absolute top-2.5 left-2.5 size-4 text-muted-foreground"
              aria-hidden
            />
            <Input
              className="pl-8"
              aria-label="Buscar equipo"
              placeholder="Etiqueta, marca o modelo"
              value={filtro}
              onChange={(e) => setFiltro(e.target.value)}
            />
          </div>
          {equipos.isLoading ? (
            <Skeleton className="h-32 w-full" />
          ) : visibles.length === 0 ? (
            <p className="rounded-lg bg-muted px-3 py-2 text-sm text-pretty text-muted-foreground">
              {delTipo.length
                ? 'Ningún equipo coincide con la búsqueda.'
                : `No hay ${tarea.tipoEquipo?.toLowerCase() ?? 'equipos'} disponibles. Márcalo "por llegar" o regístralo en Equipos.`}
            </p>
          ) : (
            <ul
              className="flex max-h-44 flex-col overflow-y-auto rounded-lg border"
              role="listbox"
              aria-label="Equipos disponibles"
            >
              {visibles.map((e) => (
                <li key={e.id} role="option" aria-selected={equipo?.id === e.id}>
                  <button
                    type="button"
                    onClick={() => elegir(e)}
                    className={cn(
                      'flex w-full items-center gap-2 border-b px-3 py-2 text-left text-sm last:border-0 hover:bg-muted',
                      equipo?.id === e.id && 'bg-primary/5',
                    )}
                  >
                    <span className="font-mono text-xs">{e.etiqueta}</span>
                    <span className="min-w-0 flex-1 truncate text-muted-foreground">
                      {e.descripcion}
                    </span>
                    {e.nuevo && (
                      <span className="rounded-full bg-emerald-500/12 px-2 py-0.5 text-[11px] text-emerald-700 dark:text-emerald-300">
                        Nuevo
                      </span>
                    )}
                    {equipo?.id === e.id && <Check className="size-4 text-primary" aria-hidden />}
                  </button>
                </li>
              ))}
            </ul>
          )}
          {errores.equipoId && <p className="text-sm text-destructive">{errores.equipoId}</p>}
        </div>

        {activa && (
          <div className="flex flex-col gap-2 rounded-lg border border-amber-500/40 bg-amber-500/10 p-3 text-sm">
            <p className="text-pretty">
              {elegidaPersona?.nombre} ya tiene asignado{' '}
              <strong className="font-medium">{activa.equipoEtiqueta}</strong>
              {activa.equipoNombre ? ` (${activa.equipoNombre})` : ''}, del mismo tipo.
            </p>
            <div className="flex flex-wrap gap-2">
              <Button size="sm" disabled={guardando} onClick={() => void usarLaQueTiene(activa)}>
                Usar el que ya tiene
              </Button>
              <Button
                size="sm"
                variant="outline"
                disabled={guardando}
                onClick={() => void guardar(true)}
              >
                Entregar este también
              </Button>
            </div>
          </div>
        )}

        {equipo && (
          <>
            <div className="grid gap-3 sm:grid-cols-2">
              <Campo etiqueta="Condición" htmlFor="tarea-condicion">
                <Seleccion
                  id="tarea-condicion"
                  valor={condicion}
                  alCambiar={(v) => setCondicion(v as 'NUEVO' | 'USADO')}
                  opciones={[
                    { valor: 'NUEVO', titulo: 'Nuevo' },
                    { valor: 'USADO', titulo: 'Usado' },
                  ]}
                />
              </Campo>
              <div className="grid grid-cols-[5.5rem_1fr] gap-2">
                <Campo etiqueta="Moneda" htmlFor="tarea-moneda">
                  <Seleccion
                    id="tarea-moneda"
                    valor={moneda}
                    alCambiar={setMoneda}
                    opciones={[
                      { valor: 'PEN', titulo: 'S/' },
                      { valor: 'USD', titulo: 'US$' },
                    ]}
                  />
                </Campo>
                <Campo
                  etiqueta="Precio de reposición"
                  htmlFor="tarea-precio"
                  error={errores.precioReposicion}
                >
                  <Input
                    id="tarea-precio"
                    type="number"
                    min={0}
                    step="0.01"
                    inputMode="decimal"
                    className="tabular-nums"
                    value={precio}
                    onChange={(e) => setPrecio(e.target.value)}
                  />
                </Campo>
              </div>
            </div>
            {computo && (
              <div className="grid gap-3 sm:grid-cols-2">
                <Campo etiqueta="Nombre del PC" htmlFor="tarea-pc">
                  <Input
                    id="tarea-pc"
                    value={nombrePc}
                    onChange={(e) => setNombrePc(e.target.value)}
                  />
                </Campo>
                <Campo etiqueta="Usuario del PC" htmlFor="tarea-usuario-pc">
                  <Input
                    id="tarea-usuario-pc"
                    value={usuarioPc}
                    onChange={(e) => setUsuarioPc(e.target.value)}
                  />
                </Campo>
              </div>
            )}
            {items.length > 0 && (
              <fieldset className="flex flex-col gap-2 rounded-lg border p-3">
                <legend className="px-1 text-sm font-medium">Configuración entregada</legend>
                <button
                  type="button"
                  className="self-start text-xs font-medium text-primary hover:underline"
                  onClick={() =>
                    setChecklist(Object.fromEntries(items.map((clave) => [clave, !todos])))
                  }
                >
                  {todos ? 'Desmarcar todo' : 'Marcar todo'}
                </button>
                <div className="grid gap-1.5 sm:grid-cols-2">
                  {items.map((clave) => (
                    <label key={clave} className="flex cursor-pointer items-center gap-2 text-sm">
                      <input
                        type="checkbox"
                        className="size-4 accent-primary"
                        checked={!!checklist[clave]}
                        onChange={(e) => setChecklist((c) => ({ ...c, [clave]: e.target.checked }))}
                      />
                      {ETIQUETAS_CHECKLIST[clave]}
                    </label>
                  ))}
                </div>
              </fieldset>
            )}
            <Campo etiqueta="Accesorios" htmlFor="tarea-accesorios" error={errores.accesorios}>
              <Input
                id="tarea-accesorios"
                maxLength={500}
                placeholder="Cargador, mouse"
                value={accesorios}
                onChange={(e) => setAccesorios(e.target.value)}
              />
            </Campo>
            <Campo
              etiqueta="Observaciones (opcional)"
              htmlFor="tarea-observaciones"
              error={errores.observaciones}
            >
              <Textarea
                id="tarea-observaciones"
                rows={2}
                maxLength={1000}
                value={observaciones}
                onChange={(e) => setObservaciones(e.target.value)}
              />
            </Campo>
          </>
        )}

        {otroError && (
          <p className="text-sm text-destructive" role="alert">
            {otroError}
          </p>
        )}

        <DialogFooter>
          <Button variant="outline" disabled={guardando} onClick={alCerrar}>
            Volver
          </Button>
          <Button disabled={guardando || !equipo} onClick={() => void guardar(false)}>
            {guardando ? 'Asignando…' : 'Asignar y marcar hecha'}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  )
}
