import { useEffect, useRef, useState } from 'react'
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { toast } from 'sonner'
import { X } from 'lucide-react'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { Skeleton } from '@/components/ui/skeleton'
import { Textarea } from '@/components/ui/textarea'
import { BuscarPersona, type PersonaEncontrada } from '@/compartido/buscar-persona'
import { ElegirFotos } from '@/compartido/elegir-fotos'
import { fotoNueva, type FotoNueva } from '@/compartido/fotos'
import { ahoraLocal, parteJson } from '@/compartido/formulario'
import { Seleccion } from '@/compartido/seleccion'
import { Campo, FormularioDePanel, Opciones } from '@/compartido/panel'
import { api, ErrorApi } from '@/nucleo/api'
import { fecha } from '@/nucleo/formato'
import { cn } from '@/lib/utils'
import { CamposDelInforme } from '@/modulos/inventario/informe-tecnico/formulario'
import {
  agregarInforme,
  apiInforme,
  borradorDe,
  type VistaInforme,
} from '@/modulos/inventario/informe-tecnico/modelo'
import { CATEGORIAS_EVIDENCIA, ETIQUETAS_CHECKLIST, type DetalleEquipo } from './modelo'

const API_ASIGNACIONES = '/api/inventario/asignaciones'

const MOTIVOS_DEVOLUCION: Record<string, string> = {
  AVERIA: 'Avería',
  CESE: 'Cese',
  ACTUALIZACION: 'Actualización de equipo',
  PRESTAMO: 'Fin de préstamo',
  OTRO: 'Otro',
}

const ESTADOS_FISICOS = [
  { valor: 'BUENO', titulo: 'Bueno' },
  { valor: 'REGULAR', titulo: 'Regular' },
  { valor: 'DAÑADO', titulo: 'Dañado' },
]

const ACCESORIOS = [
  'Cargador',
  'Mouse',
  'Teclado',
  'Mochila',
  'Maletín',
  'Docking',
  'Cable de red',
  'Audífonos',
]

const MAXIMO_FOTOS_ACTA = 16

/** El equipo tal como lo ofrece "Asignar" (GET /api/inventario/asignaciones/equipos-asignables) */
interface EquipoAsignable {
  id: number
  etiqueta: string
  nombrePc: string | null
  nombreUsuarioPc: string | null
  checklistSugerido: Record<string, boolean> | null
  categoria: 'COMPUTO' | 'MOVIL' | 'CONECTIVIDAD' | 'PERIFERICO'
  nuevo: boolean
  reservadoPara?: { personaId: number; nombre: string | null; documento: string | null } | null
  precioModelo: { precio: number; moneda: 'PEN' | 'USD' } | null
}

/** La asignación vigente (GET /api/inventario/asignaciones/{id}) */
interface DetalleAsignacion {
  persona: { nombre: string | null }
  lineas: { id: number; numero: string; operador: string; plan: string; vigente: boolean }[]
  precioReposicion: number | null
  monedaReposicion: string | null
}

/** Una foto para el acta, con su categoría (las fotos quedan en las evidencias del equipo) */
interface FotoDeActa extends FotoNueva {
  categoria: string
}

function agregarFotos(datos: FormData, fotos: FotoDeActa[]) {
  for (const foto of fotos) {
    datos.append('fotos', foto.archivo)
    datos.append('categorias', foto.categoria)
    datos.append('notas', '')
  }
}

const sinCampo = (errores: Record<string, string>, campo: string) =>
  Object.fromEntries(Object.entries(errores).filter(([clave]) => clave !== campo))

/** El primer error de las fotos (fotos o fotos.N) */
const errorDeFotos = (errores: Record<string, string>) =>
  errores.fotos ?? Object.entries(errores).find(([campo]) => campo.startsWith('fotos.'))?.[1]

function useAlTerminar(etiqueta: string, alTerminar: () => void) {
  const queryClient = useQueryClient()
  return (mensaje: string) => {
    void queryClient.invalidateQueries({ queryKey: ['equipos'] })
    void queryClient.invalidateQueries({ queryKey: ['asignaciones'] })
    toast.success(mensaje)
    alTerminar()
    void etiqueta
  }
}

function manejarError(error: unknown, setErrores: (e: Record<string, string>) => void) {
  const respuesta = ErrorApi.desde(error)
  if (respuesta.estado === 422) {
    setErrores(respuesta.errores)
  } else {
    toast.error(respuesta.message)
  }
}

/** Fotos del acta: elegirlas (arrastrar, pegar, cámara) y ponerle a cada una su categoría */
function FotosDelActa({
  fotos,
  setFotos,
  error,
}: {
  fotos: FotoDeActa[]
  setFotos: React.Dispatch<React.SetStateAction<FotoDeActa[]>>
  error?: string
}) {
  const vistas = useRef(fotos)
  useEffect(() => {
    vistas.current = fotos
  }, [fotos])
  useEffect(() => () => vistas.current.forEach((f) => URL.revokeObjectURL(f.vista)), [])
  const [rechazo, setRechazo] = useState<string>()

  return (
    <Campo
      etiqueta={
        <>
          Fotos{' '}
          <span className="font-normal text-muted-foreground">
            (opcional, hasta {MAXIMO_FOTOS_ACTA})
          </span>
        </>
      }
      error={error ?? rechazo}
      ayuda="Cómo se entrega o vuelve el equipo. Quedan en sus evidencias."
    >
      {fotos.length > 0 && (
        <ul className="grid grid-cols-3 gap-2 sm:grid-cols-4">
          {fotos.map((f) => (
            <li key={f.clave} className="min-w-0">
              <div className="relative">
                <img
                  src={f.vista}
                  alt={f.archivo.name}
                  className="aspect-square w-full rounded-md object-cover outline-1 -outline-offset-1 outline-black/10 dark:outline-white/10"
                />
                <button
                  type="button"
                  className="absolute top-1 right-1 grid size-6 place-items-center rounded-full bg-background/90 shadow-sm after:absolute after:-inset-2 hover:text-destructive"
                  aria-label={`Quitar ${f.archivo.name}`}
                  onClick={() => {
                    URL.revokeObjectURL(f.vista)
                    setFotos((previas) => previas.filter((x) => x.clave !== f.clave))
                  }}
                >
                  <X className="size-3.5" aria-hidden />
                </button>
              </div>
              <Seleccion
                aria-label={`Categoría de ${f.archivo.name}`}
                tamano="sm"
                className="mt-1 text-xs"
                valor={f.categoria}
                alCambiar={(v) =>
                  setFotos((previas) =>
                    previas.map((x) => (x.clave === f.clave ? { ...x, categoria: v } : x)),
                  )
                }
                opciones={Object.entries(CATEGORIAS_EVIDENCIA).map(([valor, nombre]) => ({
                  valor,
                  titulo: nombre,
                }))}
              />
            </li>
          ))}
        </ul>
      )}
      {fotos.length < MAXIMO_FOTOS_ACTA && (
        <ElegirFotos
          compacto
          alElegir={(archivos) => {
            setRechazo(undefined)
            setFotos((previas) => [
              ...previas,
              ...archivos
                .slice(0, MAXIMO_FOTOS_ACTA - previas.length)
                .map((archivo) => ({ ...fotoNueva(archivo), categoria: 'OTRO' })),
            ])
          }}
          alRechazar={setRechazo}
        />
      )}
    </Campo>
  )
}

const Pie = ({
  cancelar,
  texto,
  ocupado,
}: {
  cancelar: () => void
  texto: string
  ocupado: boolean
}) => (
  <>
    <Button type="button" variant="outline" className="flex-1" onClick={cancelar}>
      Cancelar
    </Button>
    <Button type="submit" className="flex-1" disabled={ocupado}>
      {ocupado ? 'Guardando…' : texto}
    </Button>
  </>
)

/**
 * Asignar el equipo a una persona: crea el acta de entrega que la persona firma desde "Mis actas". Trae lo que el
 * equipo pide (nombre del PC y checklist en cómputo) y propone el precio de reposición de su modelo.
 */
export function AsignarEquipo({ e, alTerminar }: { e: DetalleEquipo; alTerminar: () => void }) {
  const terminado = useAlTerminar(e.etiqueta, alTerminar)
  const asignables = useQuery({
    queryKey: ['asignaciones', 'equipos-asignables'],
    queryFn: () => api.get<EquipoAsignable[]>(`${API_ASIGNACIONES}/equipos-asignables`),
    gcTime: 0,
  })
  const equipo = asignables.data?.find((x) => x.etiqueta === e.etiqueta) ?? null
  const [listo, setListo] = useState(false)
  const [persona, setPersona] = useState<PersonaEncontrada | null>(null)
  const [cuando, setCuando] = useState(ahoraLocal())
  const [prestamo, setPrestamo] = useState<'DIRECTA' | 'PRESTAMO'>('DIRECTA')
  const [devolucionEstimada, setDevolucionEstimada] = useState('')
  const [condicion, setCondicion] = useState<'NUEVO' | 'USADO'>('USADO')
  const [precio, setPrecio] = useState('')
  const [moneda, setMoneda] = useState('PEN')
  const [nombrePc, setNombrePc] = useState('')
  const [usuarioPc, setUsuarioPc] = useState('')
  const [checklist, setChecklist] = useState<Record<string, boolean>>({})
  const [accesorios, setAccesorios] = useState('')
  const [observaciones, setObservaciones] = useState('')
  const [fotos, setFotos] = useState<FotoDeActa[]>([])
  const [errores, setErrores] = useState<Record<string, string>>({})
  const [activa, setActiva] = useState<{
    equipoEtiqueta: string
    equipoNombre: string | null
  } | null>(null)

  // Lo que propone el equipo (una vez): la persona de su reserva, si es nuevo, su precio y su PC
  if (equipo && !listo) {
    setListo(true)
    setCondicion(equipo.nuevo ? 'NUEVO' : 'USADO')
    setPrecio(equipo.precioModelo ? String(equipo.precioModelo.precio) : '')
    setMoneda(equipo.precioModelo?.moneda ?? 'PEN')
    setNombrePc(equipo.nombrePc ?? '')
    setUsuarioPc(equipo.nombreUsuarioPc ?? '')
    setChecklist(equipo.checklistSugerido ?? {})
    if (equipo.reservadoPara) {
      setPersona({
        id: equipo.reservadoPara.personaId,
        nombre: equipo.reservadoPara.nombre ?? '',
        tipoDocumento: equipo.reservadoPara.documento ? 'DNI' : null,
        numeroDocumento: equipo.reservadoPara.documento,
        empresa: null,
        sede: null,
        cargo: null,
      })
    }
  }
  const items = Object.keys(ETIQUETAS_CHECKLIST).filter(
    (clave) => clave in (equipo?.checklistSugerido ?? {}),
  )
  const computo = equipo?.categoria === 'COMPUTO'
  const todos = items.length > 0 && items.every((clave) => checklist[clave])

  const asignar = useMutation({
    mutationFn: (confirmarDoble: boolean) => {
      const datos = new FormData()
      datos.append(
        'datos',
        parteJson({
          equipoId: equipo?.id ?? e.id,
          personaId: persona?.id ?? null,
          fechaAsignacion: cuando ? `${cuando}:00` : null,
          fechaDevolucionEstimada: prestamo === 'PRESTAMO' ? devolucionEstimada || null : null,
          tipoAsignacion: prestamo === 'PRESTAMO' ? 'PRESTAMO_TEMPORAL' : 'ASIGNACION_DIRECTA',
          // En cómputo se mandan los del equipo (o los corregidos): vacíos los borrarían
          nombrePc: computo ? nombrePc : null,
          nombreUsuarioPc: computo ? usuarioPc : null,
          condicionEquipo: condicion,
          accesorios,
          precioReposicion: precio === '' ? null : Number(precio),
          monedaReposicion: moneda,
          observaciones,
          checklist: items.length ? checklist : null,
          confirmarDobleAsignacion: confirmarDoble,
          solicitudId: null,
          lineas: null,
        }),
      )
      agregarFotos(datos, fotos)
      return api.post<{ asignacionId: number; codigoActa: string }>(API_ASIGNACIONES, datos)
    },
    onSuccess: (resultado) =>
      terminado(
        `Equipo ${e.etiqueta} asignado a ${persona?.nombre}. Acta ${resultado.codigoActa} pendiente de firma.`,
      ),
    onError: (error) => {
      const respuesta = ErrorApi.desde(error)
      if (respuesta.errores.tieneAsignacionActiva) {
        // Aviso que se puede saltar: ya tiene un equipo del mismo tipo
        setActiva(
          respuesta.cuerpo.asignacionActiva as {
            equipoEtiqueta: string
            equipoNombre: string | null
          },
        )
      } else {
        manejarError(error, setErrores)
      }
    },
  })

  const enviar = () => {
    if (!persona) {
      setErrores({ personaId: 'Elige a la persona.' })
      return
    }
    setErrores({})
    asignar.mutate(false)
  }

  return (
    <FormularioDePanel
      titulo={`Asignar ${e.etiqueta}`}
      descripcion="Al guardar se crea el acta de entrega, que la persona firma desde Mis actas."
      alEnviar={enviar}
      pie={<Pie cancelar={alTerminar} texto="Asignar" ocupado={asignar.isPending || !equipo} />}
    >
      {asignables.isLoading ? (
        <Skeleton className="h-48 w-full" />
      ) : !equipo ? (
        <p className="rounded-md bg-muted p-3 text-sm text-muted-foreground">
          Este equipo no se puede asignar ahora (debe estar disponible o reservado).
        </p>
      ) : (
        <>
          <Campo etiqueta="Persona" htmlFor="asignar-persona" error={errores.personaId}>
            <BuscarPersona
              id="asignar-persona"
              elegida={persona}
              alElegir={(p) => {
                setPersona(p)
                setActiva(null)
                setErrores((previos) => sinCampo(previos, 'personaId'))
              }}
              invalido={!!errores.personaId}
            />
          </Campo>

          {activa && (
            <div className="flex flex-col gap-2 rounded-lg border border-amber-500/40 bg-amber-500/10 p-3 text-sm">
              <p className="text-pretty">
                {persona?.nombre} ya tiene asignado{' '}
                <strong className="font-medium">{activa.equipoEtiqueta}</strong>
                {activa.equipoNombre ? ` (${activa.equipoNombre})` : ''}, del mismo tipo.
              </p>
              <div className="flex gap-2">
                <Button
                  type="button"
                  size="sm"
                  onClick={() => asignar.mutate(true)}
                  disabled={asignar.isPending}
                >
                  Asignar de todas formas
                </Button>
                <Button type="button" size="sm" variant="outline" onClick={() => setActiva(null)}>
                  Revisar
                </Button>
              </div>
            </div>
          )}

          <div className="grid gap-3 sm:grid-cols-2">
            <Campo etiqueta="Fecha y hora" htmlFor="asignar-fecha" error={errores.fechaAsignacion}>
              <Input
                id="asignar-fecha"
                type="datetime-local"
                max={ahoraLocal()}
                value={cuando}
                onChange={(evento) => setCuando(evento.target.value)}
              />
            </Campo>
            <Campo etiqueta="Condición" htmlFor="asignar-condicion" error={errores.condicionEquipo}>
              <Seleccion
                id="asignar-condicion"
                valor={condicion}
                alCambiar={(v) => setCondicion(v as 'NUEVO' | 'USADO')}
                opciones={[
                  { valor: 'NUEVO', titulo: 'Nuevo' },
                  { valor: 'USADO', titulo: 'Usado' },
                ]}
              />
            </Campo>
          </div>

          <Opciones
            nombre="tipo-asignacion"
            valor={prestamo}
            alElegir={setPrestamo}
            opciones={[
              {
                valor: 'DIRECTA',
                titulo: 'Asignación directa',
                detalle: 'Se queda con el equipo.',
              },
              {
                valor: 'PRESTAMO',
                titulo: 'Préstamo temporal',
                detalle: 'Con fecha estimada de devolución.',
              },
            ]}
          />
          {prestamo === 'PRESTAMO' && (
            <Campo
              etiqueta="Devolución estimada"
              htmlFor="asignar-devolucion"
              error={errores.fechaDevolucionEstimada}
              className="sm:w-56"
            >
              <Input
                id="asignar-devolucion"
                type="date"
                min={cuando.slice(0, 10)}
                value={devolucionEstimada}
                onChange={(evento) => setDevolucionEstimada(evento.target.value)}
              />
            </Campo>
          )}

          {computo && (
            <div className="grid gap-3 sm:grid-cols-2">
              <Campo etiqueta="Nombre del PC" htmlFor="asignar-pc">
                <Input
                  id="asignar-pc"
                  value={nombrePc}
                  onChange={(evento) => setNombrePc(evento.target.value)}
                />
              </Campo>
              <Campo etiqueta="Usuario del PC" htmlFor="asignar-usuario-pc">
                <Input
                  id="asignar-usuario-pc"
                  value={usuarioPc}
                  onChange={(evento) => setUsuarioPc(evento.target.value)}
                />
              </Campo>
            </div>
          )}

          {items.length > 0 && (
            <fieldset className="flex flex-col gap-2 rounded-lg border p-3">
              <legend className="flex w-full items-center justify-between px-1 text-sm font-medium">
                Configuración entregada
              </legend>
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
                      onChange={(evento) =>
                        setChecklist((c) => ({ ...c, [clave]: evento.target.checked }))
                      }
                    />
                    {ETIQUETAS_CHECKLIST[clave]}
                  </label>
                ))}
              </div>
            </fieldset>
          )}

          <div className="grid grid-cols-[7rem_1fr] gap-3">
            <Campo etiqueta="Moneda" htmlFor="asignar-moneda" error={errores.monedaReposicion}>
              <Seleccion
                id="asignar-moneda"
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
              htmlFor="asignar-precio"
              error={errores.precioReposicion}
              ayuda={
                equipo.precioModelo
                  ? 'El de su modelo; corrígelo si cambió.'
                  : 'Lo que costaría reponerlo.'
              }
            >
              <Input
                id="asignar-precio"
                type="number"
                min={0}
                step="0.01"
                inputMode="decimal"
                className="tabular-nums"
                value={precio}
                onChange={(evento) => setPrecio(evento.target.value)}
              />
            </Campo>
          </div>

          <Campo etiqueta="Accesorios" htmlFor="asignar-accesorios" error={errores.accesorios}>
            <Input
              id="asignar-accesorios"
              maxLength={500}
              placeholder="P. ej.: Cargador, mouse"
              value={accesorios}
              onChange={(evento) => setAccesorios(evento.target.value)}
            />
          </Campo>
          <Campo
            etiqueta="Observaciones (opcional)"
            htmlFor="asignar-observaciones"
            error={errores.observaciones}
          >
            <Textarea
              id="asignar-observaciones"
              rows={2}
              maxLength={1000}
              value={observaciones}
              onChange={(evento) => setObservaciones(evento.target.value)}
            />
          </Campo>
          <FotosDelActa fotos={fotos} setFotos={setFotos} error={errorDeFotos(errores)} />
          {errores.equipoId && <p className="text-sm text-destructive">{errores.equipoId}</p>}
        </>
      )}
    </FormularioDePanel>
  )
}

/**
 * Registrar la devolución: crea el acta de devolución; el equipo queda disponible, o inoperativo si vuelve por
 * avería (con su informe técnico ahora, para después o sin él).
 */
export function DevolverEquipo({ e, alTerminar }: { e: DetalleEquipo; alTerminar: () => void }) {
  const terminado = useAlTerminar(e.etiqueta, alTerminar)
  const asignacionId = e.asignacionActual!.id
  const detalle = useQuery({
    queryKey: ['asignaciones', asignacionId],
    queryFn: () => api.get<DetalleAsignacion>(`${API_ASIGNACIONES}/${asignacionId}`),
  })
  const lineas = (detalle.data?.lineas ?? []).filter((l) => l.vigente)
  const [cuando, setCuando] = useState(ahoraLocal())
  const [motivo, setMotivo] = useState('OTRO')
  const [causa, setCausa] = useState('')
  const [costo, setCosto] = useState('')
  const [moneda, setMoneda] = useState('PEN')
  const [estadoFisico, setEstadoFisico] = useState('BUENO')
  const [accesorios, setAccesorios] = useState<string[]>([])
  const [devolverLineas, setDevolverLineas] = useState(true)
  const [notas, setNotas] = useState('')
  const [fotos, setFotos] = useState<FotoDeActa[]>([])
  const [errores, setErrores] = useState<Record<string, string>>({})
  const averia = motivo === 'AVERIA'
  const [cuandoInforme, setCuandoInforme] = useState<'AHORA' | 'DESPUES' | 'SIN'>('DESPUES')
  const [informe, setInforme] = useState(() => borradorDe(null))
  const conInforme = averia && cuandoInforme === 'AHORA'
  // Solo las características que propone; si no llegan, el servidor pone las del modelo
  const delEquipo = useQuery({
    queryKey: ['asignaciones', 'informe', asignacionId],
    queryFn: () => api.get<VistaInforme>(apiInforme(asignacionId)),
    enabled: conInforme,
  })

  const devolver = useMutation({
    mutationFn: (datos: FormData) => {
      datos.append(
        'datos',
        parteJson({
          fechaDevolucion: cuando ? `${cuando}:00` : null,
          motivoDevolucion: motivo,
          causaAveria: averia ? causa || null : null,
          costoReparacion:
            averia && causa === 'ERROR_USUARIO' && costo !== '' ? Number(costo) : null,
          monedaReparacion: moneda,
          estadoFisico,
          accesorios,
          notas,
          devolverLineas: lineas.length ? devolverLineas : true,
          sinInformeTecnico: averia && cuandoInforme === 'SIN',
        }),
      )
      agregarFotos(datos, fotos)
      return api.post<{ actaId: number; codigoActa: string }>(
        `${API_ASIGNACIONES}/${asignacionId}/devolver`,
        datos,
      )
    },
    onSuccess: (resultado) =>
      terminado(
        averia && cuandoInforme === 'DESPUES'
          ? `Devolución registrada. El acta ${resultado.codigoActa} se podrá firmar cuando agregues el informe técnico.`
          : conInforme && informe.modo === 'REDACTAR'
            ? `Devolución registrada con su informe técnico: la persona firma el informe y luego el acta ${resultado.codigoActa}.`
            : `Devolución registrada. Acta ${resultado.codigoActa} pendiente de firma.`,
      ),
    onError: (error) => manejarError(error, setErrores),
  })

  const registrar = () => {
    const datos = new FormData()
    const falta = conInforme ? agregarInforme(datos, informe) : null
    setErrores(falta ?? {})
    if (!falta) devolver.mutate(datos)
  }

  return (
    <FormularioDePanel
      titulo={`Devolver ${e.etiqueta}`}
      descripcion={`${detalle.data?.persona.nombre ?? e.asignacionActual?.persona ?? 'La persona'} lo devuelve. Se crea el acta de devolución; el equipo queda disponible, o inoperativo si es por avería.`}
      alEnviar={registrar}
      pie={<Pie cancelar={alTerminar} texto="Registrar devolución" ocupado={devolver.isPending} />}
    >
      <div className="grid gap-3 sm:grid-cols-2">
        <Campo etiqueta="Fecha y hora" htmlFor="devolver-fecha" error={errores.fechaDevolucion}>
          <Input
            id="devolver-fecha"
            type="datetime-local"
            max={ahoraLocal()}
            value={cuando}
            onChange={(evento) => setCuando(evento.target.value)}
          />
        </Campo>
        <Campo etiqueta="Motivo" htmlFor="devolver-motivo" error={errores.motivoDevolucion}>
          <Seleccion
            id="devolver-motivo"
            valor={motivo}
            alCambiar={setMotivo}
            opciones={Object.entries(MOTIVOS_DEVOLUCION).map(([valor, nombre]) => ({
              valor,
              titulo: nombre,
            }))}
          />
        </Campo>
        {averia && (
          <Campo etiqueta="Causa de la avería" htmlFor="devolver-causa" error={errores.causaAveria}>
            <Seleccion
              id="devolver-causa"
              valor={causa}
              alCambiar={setCausa}
              opciones={[
                { valor: 'FALLA_EQUIPO', titulo: 'Falla del equipo' },
                { valor: 'ERROR_USUARIO', titulo: 'Error del usuario' },
              ]}
            />
          </Campo>
        )}
        {averia && causa === 'ERROR_USUARIO' && (
          <Campo
            etiqueta="Costo de reparación"
            htmlFor="devolver-costo"
            error={errores.costoReparacion}
          >
            <div className="flex gap-2">
              <Seleccion
                aria-label="Moneda"
                className="w-20 shrink-0"
                valor={moneda}
                alCambiar={setMoneda}
                opciones={[
                  { valor: 'PEN', titulo: 'S/' },
                  { valor: 'USD', titulo: 'US$' },
                ]}
              />
              <Input
                id="devolver-costo"
                type="number"
                min={0}
                step="0.01"
                className="tabular-nums"
                value={costo}
                onChange={(evento) => setCosto(evento.target.value)}
              />
            </div>
          </Campo>
        )}
      </div>

      <Campo etiqueta="Estado físico" error={errores.estadoFisico}>
        <Opciones
          nombre="estado-fisico"
          columnas={3}
          valor={estadoFisico}
          alElegir={setEstadoFisico}
          opciones={ESTADOS_FISICOS}
        />
      </Campo>

      <Campo etiqueta="Accesorios que devuelve">
        <div className="flex flex-wrap gap-1.5">
          {ACCESORIOS.map((a) => {
            const marcado = accesorios.includes(a)
            return (
              <button
                key={a}
                type="button"
                aria-pressed={marcado}
                className={cn(
                  'rounded-full border px-3 py-1 text-xs transition-colors',
                  marcado ? 'border-primary bg-primary text-primary-foreground' : 'hover:bg-muted',
                )}
                onClick={() =>
                  setAccesorios((lista) => (marcado ? lista.filter((x) => x !== a) : [...lista, a]))
                }
              >
                {a}
              </button>
            )
          })}
        </div>
      </Campo>

      {lineas.length > 0 && (
        <label className="flex cursor-pointer items-start gap-3 rounded-md border p-3 text-sm">
          <input
            type="checkbox"
            className="mt-0.5 size-4 accent-primary"
            checked={devolverLineas}
            onChange={(evento) => setDevolverLineas(evento.target.checked)}
          />
          <span>
            <span className="font-medium">Devuelve también su línea</span>
            <span className="block text-xs text-muted-foreground">
              {lineas.map((l) => `${l.numero} (${l.operador})`).join(', ')}
              {devolverLineas ? ': queda libre.' : ': sigue con la persona.'}
            </span>
          </span>
        </label>
      )}

      <Campo etiqueta="Notas (opcional)" htmlFor="devolver-notas" error={errores.notas}>
        <Textarea
          id="devolver-notas"
          rows={2}
          maxLength={1000}
          value={notas}
          onChange={(evento) => setNotas(evento.target.value)}
        />
      </Campo>
      <FotosDelActa fotos={fotos} setFotos={setFotos} error={errorDeFotos(errores)} />
      {averia && (
        <Campo etiqueta="Informe técnico" error={errores.informe}>
          <Opciones
            nombre="informe-cuando"
            columnas={3}
            valor={cuandoInforme}
            alElegir={setCuandoInforme}
            opciones={[
              { valor: 'AHORA', titulo: 'Hacerlo ahora', detalle: 'Redactarlo o subir su PDF.' },
              { valor: 'DESPUES', titulo: 'Después', detalle: 'El acta espera hasta tenerlo.' },
              { valor: 'SIN', titulo: 'Sin informe', detalle: 'El acta se firma sin él.' },
            ]}
          />
        </Campo>
      )}
      {conInforme && (
        <CamposDelInforme
          borrador={informe}
          alCambiar={setInforme}
          caracteristicas={delEquipo.data?.cabecera.caracteristicas ?? null}
          errores={errores}
        />
      )}
    </FormularioDePanel>
  )
}

/**
 * Transferir a otra persona: se devuelve de quien lo tiene y se asigna a la nueva en un solo paso, con sus dos actas.
 */
export function TransferirEquipo({ e, alTerminar }: { e: DetalleEquipo; alTerminar: () => void }) {
  const terminado = useAlTerminar(e.etiqueta, alTerminar)
  const asignacionId = e.asignacionActual!.id
  const detalle = useQuery({
    queryKey: ['asignaciones', asignacionId],
    queryFn: () => api.get<DetalleAsignacion>(`${API_ASIGNACIONES}/${asignacionId}`),
  })
  const [destino, setDestino] = useState<PersonaEncontrada | null>(null)
  const [cuando, setCuando] = useState(ahoraLocal())
  const [estadoFisico, setEstadoFisico] = useState('BUENO')
  const [observaciones, setObservaciones] = useState('')
  const [precio, setPrecio] = useState<string | null>(null)
  const [moneda, setMoneda] = useState<string | null>(null)
  const [errores, setErrores] = useState<Record<string, string>>({})
  // El precio de reposición que tenía la asignación: se confirma o se actualiza
  const precioActual =
    precio ?? (detalle.data?.precioReposicion != null ? String(detalle.data.precioReposicion) : '')
  const monedaActual = moneda ?? detalle.data?.monedaReposicion ?? 'PEN'

  const transferir = useMutation({
    mutationFn: () =>
      api.post<{ actaDevolucion: string; actaEntrega: string }>(
        `${API_ASIGNACIONES}/${asignacionId}/transferir`,
        {
          personaId: destino?.id,
          fecha: cuando ? `${cuando}:00` : null,
          estadoFisico,
          observaciones: observaciones || null,
          precioReposicion: precioActual === '' ? null : Number(precioActual),
          monedaReposicion: monedaActual,
        },
      ),
    onSuccess: (r) =>
      terminado(
        `Transferido a ${destino?.nombre}. Actas por firmar: ${r.actaDevolucion} (devolución) y ${r.actaEntrega} (entrega).`,
      ),
    onError: (error) => manejarError(error, setErrores),
  })

  return (
    <FormularioDePanel
      titulo={`Transferir ${e.etiqueta}`}
      descripcion={`Se devuelve de ${e.asignacionActual?.persona ?? 'quien lo tiene'} (desde el ${fecha(e.asignacionActual?.desde)}) y se asigna a la nueva persona en un solo paso, con sus dos actas.`}
      alEnviar={() =>
        destino ? transferir.mutate() : setErrores({ personaId: 'Elige a la nueva persona.' })
      }
      pie={<Pie cancelar={alTerminar} texto="Transferir" ocupado={transferir.isPending} />}
    >
      <Campo etiqueta="Nueva persona" htmlFor="transferir-persona" error={errores.personaId}>
        <BuscarPersona
          id="transferir-persona"
          elegida={destino}
          alElegir={(p) => {
            setDestino(p)
            setErrores((previos) => sinCampo(previos, 'personaId'))
          }}
          invalido={!!errores.personaId}
        />
      </Campo>
      <Campo
        etiqueta="Fecha y hora"
        htmlFor="transferir-fecha"
        error={errores.fecha}
        className="sm:w-64"
      >
        <Input
          id="transferir-fecha"
          type="datetime-local"
          max={ahoraLocal()}
          value={cuando}
          onChange={(evento) => setCuando(evento.target.value)}
        />
      </Campo>
      <Campo etiqueta="Estado físico" error={errores.estadoFisico}>
        <Opciones
          nombre="transferir-estado"
          columnas={3}
          valor={estadoFisico}
          alElegir={setEstadoFisico}
          opciones={ESTADOS_FISICOS}
        />
      </Campo>
      <div className="grid grid-cols-[7rem_1fr] gap-3">
        <Campo etiqueta="Moneda" htmlFor="transferir-moneda">
          <Seleccion
            id="transferir-moneda"
            valor={monedaActual}
            alCambiar={setMoneda}
            opciones={[
              { valor: 'PEN', titulo: 'S/' },
              { valor: 'USD', titulo: 'US$' },
            ]}
          />
        </Campo>
        <Campo
          etiqueta="Precio de reposición"
          htmlFor="transferir-precio"
          error={errores.precioReposicion}
        >
          <Input
            id="transferir-precio"
            type="number"
            min={0}
            step="0.01"
            className="tabular-nums"
            value={precioActual}
            onChange={(evento) => setPrecio(evento.target.value)}
          />
        </Campo>
      </div>
      <Campo
        etiqueta="Observaciones (opcional)"
        htmlFor="transferir-observaciones"
        error={errores.observaciones}
      >
        <Textarea
          id="transferir-observaciones"
          rows={2}
          maxLength={1000}
          value={observaciones}
          onChange={(evento) => setObservaciones(evento.target.value)}
        />
      </Campo>
    </FormularioDePanel>
  )
}
