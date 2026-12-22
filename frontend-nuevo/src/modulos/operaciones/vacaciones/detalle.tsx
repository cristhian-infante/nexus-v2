import { useRef, useState } from 'react'
import { useQuery } from '@tanstack/react-query'
import { Ban, CalendarRange, Eye, MessageSquareWarning, Signature, Upload } from 'lucide-react'
import { Button } from '@/components/ui/button'
import { SheetTitle } from '@/components/ui/sheet'
import { Skeleton } from '@/components/ui/skeleton'
import { Textarea } from '@/components/ui/textarea'
import { useConfirmar } from '@/compartido/confirmar'
import { useGuardar } from '@/compartido/guardar'
import { Campo, FormularioDePanel, Opciones } from '@/compartido/panel'
import { VisorDocumento, type DocumentoAbierto } from '@/compartido/visor-documento'
import { cn } from '@/lib/utils'
import { LienzoFirma } from '@/modulos/inventario/actas/lienzo-firma'
import { api, ErrorApi } from '@/nucleo/api'
import { fecha, fechaHora } from '@/nucleo/formato'
import { useSesion } from '@/nucleo/sesion'
import {
  API_VACACIONES,
  diasDelPeriodo,
  enDias,
  type DetalleVacacion,
  type EstadoVacacion,
  type FilaVacacion,
} from './modelo'
import { AvisoDeCruce, EstadoDeVacaciones, FechasDelPeriodo } from './piezas'
import { SolicitarVacaciones } from './solicitar'

export const consultaVacacion = (id: number) => ({
  queryKey: ['vacaciones', 'detalle', id],
  queryFn: () => api.get<DetalleVacacion>(`${API_VACACIONES}/${id}`),
})

/** El formato como página, con el Excel para descargar */
export const formatoDe = (v: FilaVacacion, original = false): DocumentoAbierto => ({
  ruta: `${API_VACACIONES}/${v.id}/vista?original=${original}`,
  titulo: `Formato ${v.codigo}${v.firmado && !original ? ' (firmado)' : ''}`,
  descarga: `${API_VACACIONES}/${v.id}/formato?original=${original}`,
})

export type AccionDeVacaciones = 'aprobar' | 'observar' | 'anular' | 'fechas'

const PASOS: { estado: EstadoVacacion; titulo: string }[] = [
  { estado: 'creado', titulo: 'Solicitada' },
  { estado: 'por_revisar', titulo: 'Por aprobar' },
  { estado: 'pendiente', titulo: 'Aprobada' },
  { estado: 'gozando', titulo: 'De vacaciones' },
  { estado: 'gozado', titulo: 'Gozada' },
]

/** Unas vacaciones en el panel: su formato, en qué van y lo que toca hacer según quien mira */
export function DetalleDeVacaciones({
  id,
  accion: accionInicial = null,
  alCerrar,
}: {
  id: number
  accion?: AccionDeVacaciones | null
  alCerrar: () => void
}) {
  const { puede } = useSesion()
  const [accion, setAccion] = useState(accionInicial)
  const [documento, setDocumento] = useState<DocumentoAbierto | null>(null)
  const entrada = useRef<HTMLInputElement>(null)
  const [confirmar, dialogo] = useConfirmar()
  const { guardando, guardar } = useGuardar('vacaciones')
  const { data: d, error } = useQuery(consultaVacacion(id))

  if (!d) {
    return (
      <div className="flex flex-col gap-3 p-4">
        <SheetTitle>Vacaciones</SheetTitle>
        {error ? (
          <p role="alert" className="text-sm text-muted-foreground">
            {ErrorApi.desde(error).message}
          </p>
        ) : (
          <>
            <Skeleton className="h-20" />
            <Skeleton className="h-32" />
          </>
        )}
      </div>
    )
  }

  const v = d.vacacion
  const edita = puede('operaciones.vacaciones.editar')
  const sinAprobar = v.estado === 'creado' || v.estado === 'por_revisar'
  const corregible = d.esMia && sinAprobar
  const apruebo = d.puedoAprobar && edita && v.estado === 'por_revisar'
  const anulable = edita && (sinAprobar || v.estado === 'pendiente')
  const volver = () => setAccion(null)

  if (accion === 'fechas' && corregible) {
    return <SolicitarVacaciones corregir={v} alTerminar={volver} />
  }
  if (accion === 'fechas' && anulable) return <CambiarFechas vacacion={v} alTerminar={volver} />
  if (accion === 'aprobar' && apruebo) {
    return (
      <>
        <Aprobar detalle={d} alTerminar={volver} alVer={() => setDocumento(formatoDe(v, true))} />
        <VisorDocumento documento={documento} alCerrar={() => setDocumento(null)} />
      </>
    )
  }
  if ((accion === 'observar' && apruebo) || (accion === 'anular' && anulable)) {
    return <ConMotivo vacacion={v} accion={accion} alTerminar={volver} />
  }

  const retirar = async () => {
    const si = await confirmar({
      titulo: 'Retirar la solicitud',
      mensaje: 'Queda anulada. Si cambias de idea, pide unas nuevas.',
      textoConfirmar: 'Retirar',
      peligroso: true,
    })
    if (si) {
      await guardar(() => api.post(`${API_VACACIONES}/${v.id}/retirar`), 'Solicitud retirada.')
    }
  }

  const subirFormato = (archivo: File) => {
    const envio = new FormData()
    envio.append('archivo', archivo)
    void guardar(async () => {
      try {
        return await api.post(`${API_VACACIONES}/${v.id}/formato`, envio)
      } catch (e) {
        // Qué está mal en el Excel viene en su campo
        const fallo = ErrorApi.desde(e)
        throw new ErrorApi(fallo.estado, fallo.errores.archivo ?? fallo.message)
      }
    }, 'Formato subido: espera aprobación.')
  }

  const paso = v.estado === 'liquidado' ? 4 : PASOS.findIndex((p) => p.estado === v.estado)
  return (
    <>
      <FormularioDePanel
        titulo={v.colaborador}
        descripcion={
          [d.cargo, d.empresa, v.documento && `DNI ${v.documento}`].filter(Boolean).join(' · ') ||
          'Vacaciones'
        }
        alEnviar={() => (apruebo ? setAccion('aprobar') : alCerrar())}
        pie={
          apruebo ? (
            <>
              <Button
                type="button"
                variant="outline"
                className="flex-1"
                onClick={() => setAccion('observar')}
              >
                <MessageSquareWarning aria-hidden />
                Observar
              </Button>
              <Button type="submit" className="flex-1">
                <Signature aria-hidden />
                Aprobar y firmar
              </Button>
            </>
          ) : (
            <Button type="submit" variant="outline" className="flex-1">
              Cerrar
            </Button>
          )
        }
      >
        <div>
          <p className="flex flex-wrap items-center gap-2">
            <span className="text-lg font-semibold tabular-nums">
              {fecha(v.fechaInicio)} – {fecha(v.fechaFin)}
            </span>
            <EstadoDeVacaciones estado={v.estado} />
          </p>
          <p className="text-sm text-muted-foreground">
            {enDias(v.dias)} · código {v.codigo}
          </p>
        </div>

        {paso >= 0 && (
          <ol className="flex gap-1" aria-label="En qué va">
            {PASOS.map((p, i) => (
              <li
                key={p.estado}
                aria-current={i === paso ? 'step' : undefined}
                className="min-w-0 flex-1"
              >
                <span
                  className={cn(
                    'block h-1.5 rounded-full',
                    i <= paso ? 'bg-primary' : 'bg-muted-foreground/20',
                  )}
                />
                <span
                  className={cn(
                    'mt-1 block text-[11px] text-pretty',
                    i === paso ? 'font-medium' : 'text-muted-foreground',
                  )}
                >
                  {p.titulo}
                </span>
              </li>
            ))}
          </ol>
        )}

        {d.motivo && (v.estado === 'creado' || v.estado === 'anulado') && (
          <p className="rounded-lg bg-amber-500/10 px-3 py-2 text-sm text-pretty text-amber-900 dark:text-amber-200">
            <strong className="font-medium">
              {v.estado === 'creado' ? 'Observación: ' : 'Motivo: '}
            </strong>
            {d.motivo}
          </p>
        )}
        {v.estado === 'por_revisar' && !apruebo && d.aprueba && (
          <p className="text-sm text-muted-foreground">La aprueba {d.aprueba}.</p>
        )}
        {(apruebo || corregible) && (
          <AvisoDeCruce
            inicio={v.fechaInicio}
            fin={v.fechaFin}
            userId={v.userId}
            nota={apruebo ? 'Puedes aprobarlas igual.' : 'Quien aprueba también lo verá.'}
          />
        )}
        {v.observaciones && (
          <p className="text-sm text-pretty">
            <span className="block text-xs text-muted-foreground">Observaciones</span>
            {v.observaciones}
          </p>
        )}

        <section aria-label="Formato" className="rounded-lg border p-3">
          <h3 className="text-sm font-medium">Formato OSF-RH-FT-34</h3>
          <p className="text-xs text-pretty text-muted-foreground">
            {v.firmado
              ? `Firmado por ${d.firmadoPor ?? 'quien aprobó'} el ${fechaHora(d.firmadoAt)}`
              : v.tieneFormato
                ? `${d.formatoNombre ?? 'Formato'}, del ${fechaHora(d.formatoSubidoAt)}`
                : 'Todavía no tiene formato.'}
          </p>
          <div className="mt-2 flex flex-wrap gap-2">
            {v.tieneFormato && (
              <Button
                type="button"
                variant="outline"
                size="sm"
                onClick={() => setDocumento(formatoDe(v))}
              >
                <Eye aria-hidden />
                {v.firmado ? 'Ver firmado' : 'Ver formato'}
              </Button>
            )}
            {v.firmado && (
              <Button
                type="button"
                variant="ghost"
                size="sm"
                onClick={() => setDocumento(formatoDe(v, true))}
              >
                Ver original
              </Button>
            )}
            {sinAprobar && (d.esMia || edita) && (
              <Button
                type="button"
                variant="ghost"
                size="sm"
                disabled={guardando}
                onClick={() => entrada.current?.click()}
              >
                <Upload aria-hidden />
                {v.tieneFormato ? 'Reemplazar Excel' : 'Subir Excel'}
              </Button>
            )}
            <input
              ref={entrada}
              type="file"
              accept=".xlsx"
              className="hidden"
              aria-label="Elegir el formato en Excel"
              onChange={(e) => {
                const archivo = e.target.files?.[0]
                e.target.value = ''
                if (archivo) subirFormato(archivo)
              }}
            />
          </div>
        </section>

        {(corregible || anulable) && (
          <div className="flex flex-wrap gap-2">
            <Button
              type="button"
              variant="outline"
              size="sm"
              disabled={guardando}
              onClick={() => setAccion('fechas')}
            >
              <CalendarRange aria-hidden />
              {corregible ? 'Corregir solicitud' : 'Cambiar fechas'}
            </Button>
            <Button
              type="button"
              variant="ghost"
              size="sm"
              className="text-destructive"
              disabled={guardando}
              onClick={() => (corregible ? void retirar() : setAccion('anular'))}
            >
              <Ban aria-hidden />
              {corregible ? 'Retirar solicitud' : 'Anular'}
            </Button>
          </div>
        )}
      </FormularioDePanel>
      <VisorDocumento documento={documento} alCerrar={() => setDocumento(null)} />
      {dialogo}
    </>
  )
}

const Pie = ({
  texto,
  guardando,
  peligroso,
  alCancelar,
}: {
  texto: string
  guardando: boolean
  peligroso?: boolean
  alCancelar: () => void
}) => (
  <>
    <Button
      type="button"
      variant="outline"
      className="flex-1"
      disabled={guardando}
      onClick={alCancelar}
    >
      Volver
    </Button>
    <Button
      type="submit"
      variant={peligroso ? 'destructive' : 'default'}
      className="flex-1"
      disabled={guardando}
    >
      {guardando ? 'Guardando…' : texto}
    </Button>
  </>
)

type ModoDeFirma = 'registrada' | 'dibujar' | 'archivo'

/** Aprobar firmando: con la firma registrada, dibujándola o con el Excel ya firmado */
function Aprobar({
  detalle: d,
  alTerminar,
  alVer,
}: {
  detalle: DetalleVacacion
  alTerminar: () => void
  alVer: () => void
}) {
  const v = d.vacacion
  const [modo, setModo] = useState<ModoDeFirma>(d.tengoFirma ? 'registrada' : 'dibujar')
  const [firma, setFirma] = useState<string | null>(null)
  const [archivo, setArchivo] = useState<File | null>(null)
  const { guardando, errores, setErrores, guardar } = useGuardar('vacaciones')

  const enviar = async () => {
    if (modo === 'dibujar' && !firma) return setErrores({ firma: 'Dibuja tu firma.' })
    if (modo === 'archivo' && !archivo) return setErrores({ firmado: 'Elige el Excel firmado.' })
    const envio = new FormData()
    if (modo === 'dibujar' && firma) envio.append('firma', firma)
    if (modo === 'archivo' && archivo) envio.append('firmado', archivo)
    const listo = await guardar(
      () => api.post(`${API_VACACIONES}/${v.id}/aprobar`, envio),
      `Vacaciones de ${v.colaborador} aprobadas.`,
    )
    if (listo) alTerminar()
  }

  return (
    <FormularioDePanel
      titulo="Aprobar y firmar"
      descripcion={`${v.colaborador}: ${fecha(v.fechaInicio)} al ${fecha(v.fechaFin)}, ${enDias(v.dias)}. Recibirá el aviso.`}
      alEnviar={() => void enviar()}
      pie={<Pie texto="Aprobar y firmar" guardando={guardando} alCancelar={alTerminar} />}
    >
      <AvisoDeCruce
        inicio={v.fechaInicio}
        fin={v.fechaFin}
        userId={v.userId}
        nota="Puedes aprobarlas igual."
      />
      {v.tieneFormato && (
        <Button type="button" variant="outline" size="sm" className="self-start" onClick={alVer}>
          <Eye aria-hidden />
          Ver formato
        </Button>
      )}
      <Campo etiqueta="Tu firma" error={errores.firma ?? errores.firmado}>
        <Opciones<ModoDeFirma>
          nombre="modo-firma"
          columnas={1}
          valor={modo}
          opciones={[
            ...(d.tengoFirma
              ? [
                  {
                    valor: 'registrada' as const,
                    titulo: 'Con mi firma registrada',
                    detalle: 'Se pone sola en el formato.',
                  },
                ]
              : []),
            { valor: 'dibujar', titulo: 'Dibujarla ahora' },
            {
              valor: 'archivo',
              titulo: 'Subir el formato ya firmado',
              detalle: 'Excel .xlsx de hasta 10 MB.',
            },
          ]}
          alElegir={(nuevo) => {
            setModo(nuevo)
            setFirma(null)
            setErrores({})
          }}
        />
      </Campo>
      {modo === 'dibujar' && <LienzoFirma alCambiar={setFirma} invalido={!!errores.firma} />}
      {modo === 'archivo' && (
        <input
          type="file"
          accept=".xlsx"
          aria-label="Formato firmado"
          className="text-sm file:mr-3 file:rounded-md file:border file:bg-background file:px-3 file:py-1.5 file:text-sm"
          onChange={(e) => setArchivo(e.target.files?.[0] ?? null)}
        />
      )}
    </FormularioDePanel>
  )
}

/** Devolver para corregir o anular: las dos piden decir por qué */
function ConMotivo({
  vacacion: v,
  accion,
  alTerminar,
}: {
  vacacion: FilaVacacion
  accion: 'observar' | 'anular'
  alTerminar: () => void
}) {
  const observar = accion === 'observar'
  const [motivo, setMotivo] = useState('')
  const { guardando, errores, setErrores, guardar } = useGuardar('vacaciones')

  const enviar = async () => {
    if (!motivo.trim()) return setErrores({ motivo: 'Escribe el motivo.' })
    const listo = await guardar(
      () => api.post(`${API_VACACIONES}/${v.id}/${accion}`, { motivo: motivo.trim() }),
      observar ? 'Devuelta con la observación.' : 'Vacaciones anuladas.',
    )
    if (listo) alTerminar()
  }

  return (
    <FormularioDePanel
      titulo={observar ? 'Observar la solicitud' : 'Anular las vacaciones'}
      descripcion={
        observar
          ? `Vuelve a ${v.colaborador} para que la corrija.`
          : `${v.colaborador}: ${fecha(v.fechaInicio)} al ${fecha(v.fechaFin)}.`
      }
      alEnviar={() => void enviar()}
      pie={
        <Pie
          texto={observar ? 'Devolver' : 'Anular'}
          peligroso={!observar}
          guardando={guardando}
          alCancelar={alTerminar}
        />
      }
    >
      <Campo
        etiqueta="Motivo"
        htmlFor="vacacion-motivo"
        error={errores.motivo}
        ayuda="El colaborador lo verá."
      >
        <Textarea
          id="vacacion-motivo"
          rows={3}
          maxLength={500}
          value={motivo}
          aria-invalid={!!errores.motivo || undefined}
          onChange={(e) => setMotivo(e.target.value)}
        />
      </Campo>
    </FormularioDePanel>
  )
}

/** Quien gestiona cambia las fechas de otro */
function CambiarFechas({
  vacacion: v,
  alTerminar,
}: {
  vacacion: FilaVacacion
  alTerminar: () => void
}) {
  const [datos, setDatos] = useState({
    inicio: v.fechaInicio,
    fin: v.fechaFin,
    observaciones: v.observaciones ?? '',
  })
  const { guardando, errores, setErrores, guardar } = useGuardar('vacaciones')

  const enviar = async () => {
    if (diasDelPeriodo(datos.inicio, datos.fin) === null) {
      return setErrores({ fechaFin: 'Revisa las fechas.' })
    }
    const listo = await guardar(
      () =>
        api.put(`${API_VACACIONES}/${v.id}`, {
          userId: v.userId,
          fechaInicio: datos.inicio,
          fechaFin: datos.fin,
          observaciones: datos.observaciones,
        }),
      'Fechas actualizadas.',
    )
    if (listo) alTerminar()
  }

  return (
    <FormularioDePanel
      titulo="Cambiar fechas"
      descripcion={v.colaborador}
      alEnviar={() => void enviar()}
      pie={<Pie texto="Guardar" guardando={guardando} alCancelar={alTerminar} />}
    >
      <FechasDelPeriodo
        inicio={datos.inicio}
        fin={datos.fin}
        errores={errores}
        alCambiar={(cambios) => setDatos({ ...datos, ...cambios })}
      />
      <AvisoDeCruce
        inicio={datos.inicio}
        fin={datos.fin}
        userId={v.userId}
        nota="Puedes guardarlas igual."
      />
      <Campo
        etiqueta="Observaciones (opcional)"
        htmlFor="cambio-observaciones"
        error={errores.observaciones}
      >
        <Textarea
          id="cambio-observaciones"
          rows={2}
          maxLength={500}
          value={datos.observaciones}
          onChange={(e) => setDatos({ ...datos, observaciones: e.target.value })}
        />
      </Campo>
    </FormularioDePanel>
  )
}
