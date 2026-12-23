import { useState } from 'react'
import { keepPreviousData, useQuery } from '@tanstack/react-query'
import { ChevronLeft, ChevronRight, Ellipsis, FileText } from 'lucide-react'
import { toast } from 'sonner'
import { Button } from '@/components/ui/button'
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
} from '@/components/ui/dropdown-menu'
import { Input } from '@/components/ui/input'
import { Textarea } from '@/components/ui/textarea'
import { hoyLocal } from '@/compartido/formulario'
import { Campo, FormularioDePanel, Opciones, PanelLateral } from '@/compartido/panel'
import { Seleccion } from '@/compartido/seleccion'
import { VisorDocumento, type DocumentoAbierto } from '@/compartido/visor-documento'
import { api } from '@/nucleo/api'
import { fecha } from '@/nucleo/formato'
import type { Pagina } from '@/nucleo/pagina'
import { useSesion } from '@/nucleo/sesion'
import { API_ACTAS } from '@/modulos/inventario/actas/modelo'
import { puntosDelChecklist } from '@/modulos/inventario/equipos/modelo'
import {
  API_SIN_ACTA,
  conCompraDudosa,
  propuestaDeActa,
  sinPrecioEnBloque,
  TIPOS_DE_ENTREGA,
  type Moneda,
  type PrecioEnBloque,
  type SinActa,
} from './modelo'
import { CLAVE_CALIDAD, cuantos, unirTexto, useGuardar } from './guardar'
import { Estado, EtiquetaDeEquipo, Fila, SinFilas } from './piezas'

type Accion =
  { tipo: 'generar'; fila: SinActa } | { tipo: 'subir'; fila: SinActa } | { tipo: 'varias' }

/** Lo que le pasa a su acta: nunca se hizo, la rechazaron o espera la firma */
const situacion = (f: SinActa) =>
  f.acta === 'PENDIENTE'
    ? 'Por firmar'
    : f.acta === 'RECHAZADO'
      ? 'La rechazaron'
      : 'Nunca tuvo acta'

/** Los asignados sin acta firmada: generarla para firmar (una o varias) o subir la que ya se firmó en papel */
export function SinActaFirmada({
  buscado,
  pagina,
  irAPagina,
}: {
  buscado: string | undefined
  pagina: number
  irAPagina: (pagina: number) => void
}) {
  const { puede } = useSesion()
  const puedeHacer = puede('inventario.asignaciones.asignar')
  const [marcadas, setMarcadas] = useState<SinActa[]>([])
  const [accion, setAccion] = useState<Accion | null>(null)
  const [documento, setDocumento] = useState<DocumentoAbierto | null>(null)
  const lista = useQuery({
    queryKey: [...CLAVE_CALIDAD, 'sin-acta', buscado, pagina],
    queryFn: () => api.get<Pagina<SinActa>>(API_SIN_ACTA, { busqueda: buscado, pagina }),
    placeholderData: keepPreviousData,
  })
  const b = lista.data
  if (!b) return <Estado error={lista.error} />

  const elegibles = b.datos.filter((f) => f.acta !== 'PENDIENTE')
  const marcada = (f: SinActa) => marcadas.some((m) => m.id === f.id)
  const todas = elegibles.length > 0 && elegibles.every(marcada)
  const marcarPagina = () =>
    setMarcadas(
      todas
        ? marcadas.filter((m) => !elegibles.some((f) => f.id === m.id))
        : [...marcadas, ...elegibles.filter((f) => !marcada(f))],
    )
  const cerrar = () => setAccion(null)

  return (
    <>
      {puedeHacer && b.datos.length > 0 && (
        <div className="sticky top-0 z-10 flex min-h-12 flex-wrap items-center gap-3 border-b bg-card px-4 py-2">
          <label className="flex flex-1 items-center gap-3 text-sm">
            <input
              type="checkbox"
              className="size-4 accent-primary"
              checked={todas}
              disabled={!elegibles.length}
              onChange={marcarPagina}
            />
            {marcadas.length ? cuantos(marcadas.length, 'marcada', 'marcadas') : 'Marcar la página'}
          </label>
          {marcadas.length > 0 && (
            <>
              <Button variant="ghost" size="sm" onClick={() => setMarcadas([])}>
                Quitar marcas
              </Button>
              <Button size="sm" onClick={() => setAccion({ tipo: 'varias' })}>
                Generar {cuantos(marcadas.length, 'acta', 'actas')}
              </Button>
            </>
          )}
        </div>
      )}

      {b.datos.length === 0 ? (
        <SinFilas buscado={buscado} />
      ) : (
        <ul className="divide-y">
          {b.datos.map((f) => (
            <li key={f.id} className="flex items-center gap-3 px-4 py-3">
              {puedeHacer && (
                <input
                  type="checkbox"
                  className="size-4 shrink-0 accent-primary"
                  aria-label={`Marcar ${f.equipo}`}
                  checked={marcada(f)}
                  disabled={f.acta === 'PENDIENTE'}
                  onChange={() =>
                    setMarcadas(
                      marcada(f) ? marcadas.filter((m) => m.id !== f.id) : [...marcadas, f],
                    )
                  }
                />
              )}
              <div className="min-w-0 flex-1">
                <Fila
                  titulo={
                    <>
                      <EtiquetaDeEquipo etiqueta={f.equipo} /> · {f.persona ?? 'Sin persona'}
                    </>
                  }
                  detalle={unirTexto(
                    f.tipo,
                    `asignado el ${fecha(f.fechaAsignacion)}`,
                    situacion(f),
                  )}
                >
                  <div className="flex items-center gap-1">
                    {f.actaId && (
                      <Button
                        variant="ghost"
                        size="sm"
                        onClick={() =>
                          setDocumento({
                            ruta: `${API_ACTAS}/${f.actaId}/pdf`,
                            titulo: `Acta ${f.codigoActa ?? ''} de ${f.equipo}`,
                          })
                        }
                      >
                        <FileText aria-hidden />
                        Ver acta
                      </Button>
                    )}
                    {puedeHacer && f.acta !== 'PENDIENTE' && (
                      <Button
                        variant="outline"
                        size="sm"
                        onClick={() => setAccion({ tipo: 'generar', fila: f })}
                      >
                        Generar
                      </Button>
                    )}
                    {puedeHacer && (
                      <DropdownMenu>
                        <DropdownMenuTrigger asChild>
                          <Button variant="ghost" size="icon-sm" aria-label={`Más de ${f.equipo}`}>
                            <Ellipsis aria-hidden />
                          </Button>
                        </DropdownMenuTrigger>
                        <DropdownMenuContent align="end" className="w-56">
                          <DropdownMenuItem onSelect={() => setAccion({ tipo: 'subir', fila: f })}>
                            Subir la firmada en papel
                          </DropdownMenuItem>
                        </DropdownMenuContent>
                      </DropdownMenu>
                    )}
                  </div>
                </Fila>
              </div>
            </li>
          ))}
        </ul>
      )}

      {b.ultimaPagina > 1 && (
        <footer className="flex items-center justify-end gap-1 border-t px-3 py-1.5 text-xs text-muted-foreground">
          <span className="tabular-nums">
            Página {b.pagina} de {b.ultimaPagina}
          </span>
          <Button
            variant="ghost"
            size="icon-sm"
            aria-label="Página anterior"
            disabled={b.pagina <= 1}
            onClick={() => irAPagina(b.pagina - 1)}
          >
            <ChevronLeft aria-hidden />
          </Button>
          <Button
            variant="ghost"
            size="icon-sm"
            aria-label="Página siguiente"
            disabled={b.pagina >= b.ultimaPagina}
            onClick={() => irAPagina(b.pagina + 1)}
          >
            <ChevronRight aria-hidden />
          </Button>
        </footer>
      )}

      <PanelLateral abierto={!!accion} alCerrar={cerrar} ancho="lg">
        {accion?.tipo === 'generar' && <CargarParaGenerar fila={accion.fila} alTerminar={cerrar} />}
        {accion?.tipo === 'subir' && <SubirFirmada fila={accion.fila} alTerminar={cerrar} />}
        {accion?.tipo === 'varias' && (
          <GenerarVarias
            filas={marcadas}
            alCancelar={cerrar}
            alTerminar={() => {
              setMarcadas([])
              cerrar()
            }}
          />
        )}
      </PanelLateral>
      <VisorDocumento documento={documento} alCerrar={() => setDocumento(null)} />
    </>
  )
}

function Pie({
  texto,
  ocupado,
  alCancelar,
}: {
  texto: string
  ocupado: boolean
  alCancelar: () => void
}) {
  return (
    <>
      <Button type="button" variant="outline" className="flex-1" onClick={alCancelar}>
        Cancelar
      </Button>
      <Button className="flex-1" disabled={ocupado}>
        {ocupado ? 'Un momento…' : texto}
      </Button>
    </>
  )
}

function CampoPrecio({
  monto,
  moneda,
  alCambiar,
  etiqueta = 'Precio si se pierde (opcional)',
  ayuda,
  error,
}: {
  monto: string
  moneda: Moneda
  alCambiar: (monto: string, moneda: Moneda) => void
  etiqueta?: string
  ayuda?: string
  error?: string
}) {
  return (
    <Campo etiqueta={etiqueta} htmlFor="acta-precio" ayuda={ayuda} error={error}>
      <div className="flex gap-2">
        <Seleccion
          aria-label="Moneda"
          className="w-20"
          valor={moneda}
          alCambiar={(m) => alCambiar(monto, m as Moneda)}
          opciones={[
            { valor: 'PEN', titulo: 'S/' },
            { valor: 'USD', titulo: 'US$' },
          ]}
        />
        <Input
          id="acta-precio"
          type="number"
          min="0"
          step="0.01"
          className="flex-1 tabular-nums"
          value={monto}
          aria-invalid={!!error || undefined}
          onChange={(e) => alCambiar(e.target.value, moneda)}
        />
      </div>
    </Campo>
  )
}

const comoNumero = (monto: string) => (monto.trim() === '' ? null : Number(monto))

interface ParaGenerar {
  datos: {
    fechaAsignacion: string
    fechaDevolucionEstimada: string | null
    condicionEquipo: 'NUEVO' | 'USADO' | null
    accesorios: string | null
    nombrePc: string | null
    nombreUsuarioPc: string | null
    esComputo: boolean
  }
  checklist: Record<string, boolean> | null
}

interface PropsDeUna {
  fila: SinActa
  alTerminar: () => void
}

function CargarParaGenerar(props: PropsDeUna) {
  const consulta = useQuery({
    queryKey: [...CLAVE_CALIDAD, 'para-generar', props.fila.id],
    queryFn: () => api.get<ParaGenerar>(`${API_SIN_ACTA}/${props.fila.id}/para-generar`),
    // Se corrige en el formulario: que no quede de una vez anterior
    gcTime: 0,
  })
  return consulta.data ? (
    <GenerarActa {...props} inicial={consulta.data} />
  ) : (
    <Estado error={consulta.error} />
  )
}

function GenerarActa({ fila, alTerminar, inicial }: PropsDeUna & { inicial: ParaGenerar }) {
  const propuesta = propuestaDeActa(fila)
  const { guardando, errores, guardar } = useGuardar()
  const [d, setD] = useState({
    tipo: propuesta.tipo,
    monto: propuesta.precio === null ? '' : String(propuesta.precio),
    moneda: propuesta.moneda,
    fechaAsignacion: inicial.datos.fechaAsignacion.slice(0, 16),
    devolucion: inicial.datos.fechaDevolucionEstimada ?? '',
    condicion: inicial.datos.condicionEquipo ?? ('USADO' as const),
    accesorios: inicial.datos.accesorios ?? '',
    nombrePc: inicial.datos.nombrePc ?? '',
    nombreUsuarioPc: inicial.datos.nombreUsuarioPc ?? '',
    observaciones: '',
  })
  const [checklist, setChecklist] = useState(inicial.checklist ?? {})
  const poner = (cambios: Partial<typeof d>) => setD((previo) => ({ ...previo, ...cambios }))

  const enviar = async () => {
    const listo = await guardar(
      () =>
        api.post(`${API_SIN_ACTA}/${fila.id}/generar-acta`, {
          tipoAsignacion: d.tipo,
          precioReposicion: comoNumero(d.monto),
          monedaReposicion: d.moneda,
          fechaAsignacion: `${d.fechaAsignacion}:00`,
          fechaDevolucionEstimada: d.devolucion || null,
          condicionEquipo: d.condicion,
          accesoriosEntregados: d.accesorios.trim(),
          ...(inicial.datos.esComputo
            ? { nombrePc: d.nombrePc.trim(), nombreUsuarioPc: d.nombreUsuarioPc.trim() }
            : {}),
          checklist,
          observacionesAdmin: d.observaciones.trim(),
        }),
      `Acta de ${fila.equipo} enviada para firmar.`,
    )
    if (listo) alTerminar()
  }

  return (
    <FormularioDePanel
      titulo={`Generar acta de ${fila.equipo}`}
      descripcion={`Le llegará a ${fila.persona ?? 'la persona'} para que la firme.`}
      alEnviar={() => void enviar()}
      pie={<Pie texto="Generar y enviar" ocupado={guardando} alCancelar={alTerminar} />}
    >
      {errores.general && <p className="text-sm text-destructive">{errores.general}</p>}
      <Campo etiqueta="Tipo de entrega" htmlFor="acta-tipo" error={errores.tipoAsignacion}>
        <Seleccion
          id="acta-tipo"
          valor={d.tipo}
          alCambiar={(tipo) => poner({ tipo })}
          opciones={TIPOS_DE_ENTREGA}
        />
      </Campo>
      <CampoPrecio
        monto={d.monto}
        moneda={d.moneda}
        ayuda={propuesta.origen}
        error={errores.precioReposicion}
        alCambiar={(monto, moneda) => poner({ monto, moneda })}
      />
      <div className="grid gap-4 sm:grid-cols-2">
        <Campo etiqueta="Entregado el" htmlFor="acta-fecha" error={errores.fechaAsignacion}>
          <Input
            id="acta-fecha"
            type="datetime-local"
            value={d.fechaAsignacion}
            onChange={(e) => poner({ fechaAsignacion: e.target.value })}
          />
        </Campo>
        <Campo
          etiqueta="Lo devolverá el (opcional)"
          htmlFor="acta-devolucion"
          error={errores.fechaDevolucionEstimada}
        >
          <Input
            id="acta-devolucion"
            type="date"
            value={d.devolucion}
            onChange={(e) => poner({ devolucion: e.target.value })}
          />
        </Campo>
      </div>
      <Campo etiqueta="Se entregó" error={errores.condicionEquipo}>
        <Opciones
          nombre="acta-condicion"
          valor={d.condicion}
          alElegir={(condicion) => poner({ condicion })}
          opciones={[
            { valor: 'NUEVO', titulo: 'Nuevo' },
            { valor: 'USADO', titulo: 'Usado' },
          ]}
        />
      </Campo>
      <Campo
        etiqueta="Accesorios"
        htmlFor="acta-accesorios"
        ayuda="Separados por comas"
        error={errores.accesoriosEntregados}
      >
        <Input
          id="acta-accesorios"
          value={d.accesorios}
          placeholder="Cargador, mouse"
          onChange={(e) => poner({ accesorios: e.target.value })}
        />
      </Campo>
      {inicial.datos.esComputo && (
        <>
          <div className="grid gap-4 sm:grid-cols-2">
            <Campo etiqueta="Nombre de la PC" htmlFor="acta-pc" error={errores.nombrePc}>
              <Input
                id="acta-pc"
                value={d.nombrePc}
                onChange={(e) => poner({ nombrePc: e.target.value })}
              />
            </Campo>
            <Campo
              etiqueta="Usuario de la PC"
              htmlFor="acta-usuario-pc"
              error={errores.nombreUsuarioPc}
            >
              <Input
                id="acta-usuario-pc"
                value={d.nombreUsuarioPc}
                onChange={(e) => poner({ nombreUsuarioPc: e.target.value })}
              />
            </Campo>
          </div>
          <Campo etiqueta="Se entregó configurado con" error={errores.checklist}>
            <div className="grid gap-1.5 sm:grid-cols-2">
              {puntosDelChecklist(inicial.checklist).map(({ clave, etiqueta }) => (
                <label key={clave} className="flex items-center gap-2 text-sm">
                  <input
                    type="checkbox"
                    className="size-4 accent-primary"
                    checked={!!checklist[clave]}
                    onChange={(e) => setChecklist({ ...checklist, [clave]: e.target.checked })}
                  />
                  {etiqueta}
                </label>
              ))}
            </div>
          </Campo>
        </>
      )}
      <Campo
        etiqueta="Observaciones de TI"
        htmlFor="acta-observaciones"
        error={errores.observacionesAdmin}
      >
        <Textarea
          id="acta-observaciones"
          rows={3}
          maxLength={1000}
          value={d.observaciones}
          onChange={(e) => poner({ observaciones: e.target.value })}
        />
      </Campo>
    </FormularioDePanel>
  )
}

function SubirFirmada({ fila, alTerminar }: PropsDeUna) {
  const propuesta = propuestaDeActa(fila)
  const { guardando, errores, guardar, setErrores } = useGuardar()
  const [archivo, setArchivo] = useState<File | null>(null)
  const [firma, setFirma] = useState(hoyLocal())
  const [tipo, setTipo] = useState(propuesta.tipo)
  const [monto, setMonto] = useState(propuesta.precio === null ? '' : String(propuesta.precio))
  const [moneda, setMoneda] = useState(propuesta.moneda)

  const enviar = async () => {
    if (!archivo) return setErrores({ archivo: 'Elige el PDF escaneado.' })
    const envio = new FormData()
    envio.append('archivo', archivo)
    envio.append('fechaFirma', firma)
    envio.append('tipoAsignacion', tipo)
    if (monto.trim()) envio.append('precioReposicion', monto)
    envio.append('monedaReposicion', moneda)
    const listo = await guardar(
      () => api.post(`${API_SIN_ACTA}/${fila.id}/acta-firmada`, envio),
      `Acta firmada de ${fila.equipo} guardada.`,
    )
    if (listo) alTerminar()
  }

  return (
    <FormularioDePanel
      titulo={`Acta firmada de ${fila.equipo}`}
      descripcion={`La que ${fila.persona ?? 'la persona'} ya firmó en papel. Queda aprobada; no se le envía nada para firmar.`}
      alEnviar={() => void enviar()}
      pie={<Pie texto="Guardar" ocupado={guardando} alCancelar={alTerminar} />}
    >
      {errores.general && <p className="text-sm text-destructive">{errores.general}</p>}
      <Campo
        etiqueta="PDF escaneado"
        htmlFor="acta-archivo"
        ayuda="Hasta 10 MB"
        error={errores.archivo}
      >
        <Input
          id="acta-archivo"
          type="file"
          accept="application/pdf"
          onChange={(e) => setArchivo(e.target.files?.[0] ?? null)}
        />
      </Campo>
      <Campo etiqueta="Fecha de la firma" htmlFor="acta-firma" error={errores.fechaFirma}>
        <Input
          id="acta-firma"
          type="date"
          max={hoyLocal()}
          value={firma}
          onChange={(e) => setFirma(e.target.value)}
        />
      </Campo>
      <Campo etiqueta="Tipo de entrega" htmlFor="acta-tipo" error={errores.tipoAsignacion}>
        <Seleccion id="acta-tipo" valor={tipo} alCambiar={setTipo} opciones={TIPOS_DE_ENTREGA} />
      </Campo>
      <CampoPrecio
        monto={monto}
        moneda={moneda}
        ayuda={propuesta.origen}
        error={errores.precioReposicion}
        alCambiar={(m, x) => {
          setMonto(m)
          setMoneda(x)
        }}
      />
    </FormularioDePanel>
  )
}

interface ResultadoBloque {
  generadas: { asignacionId: number }[]
  omitidas: { asignacionId: number; equipo: string; motivo: string }[]
}

/** Varias a la vez, con el mismo tipo. Las que saldrían con un precio de compra dudoso no se envían */
export function GenerarVarias({
  filas,
  alCancelar,
  alTerminar,
}: {
  filas: SinActa[]
  alCancelar: () => void
  alTerminar: () => void
}) {
  const { guardando, errores, guardar } = useGuardar()
  const [tipo, setTipo] = useState('ASIGNACION_DIRECTA')
  const [precio, setPrecio] = useState<PrecioEnBloque>('MODELO')
  const [monto, setMonto] = useState('')
  const [moneda, setMoneda] = useState<Moneda>('PEN')
  const [omitidas, setOmitidas] = useState<ResultadoBloque['omitidas'] | null>(null)
  const dudosas = conCompraDudosa(filas, precio)
  const van = filas.filter((f) => !dudosas.includes(f))
  // El servidor acepta hasta 100 por pedido
  const sinPrecio = sinPrecioEnBloque(van, precio)
  const demasiadas = van.length > 100

  const enviar = async () => {
    let r: ResultadoBloque | null = null
    const listo = await guardar(async () => {
      r = await api.post<ResultadoBloque>(`${API_SIN_ACTA}/generar-actas`, {
        asignacionIds: van.map((f) => f.id),
        tipoAsignacion: tipo,
        precio,
        monto: precio === 'FIJO' ? comoNumero(monto) : null,
        moneda,
      })
    }, null)
    const resultado = r as ResultadoBloque | null
    if (!listo || !resultado) return
    if (resultado.generadas.length) {
      toast.success(
        `${cuantos(resultado.generadas.length, 'acta enviada', 'actas enviadas')} para firmar.`,
      )
    }
    if (resultado.omitidas.length) setOmitidas(resultado.omitidas)
    else alTerminar()
  }

  if (omitidas) {
    return (
      <FormularioDePanel
        titulo={`${cuantos(omitidas.length, 'acta no se generó', 'actas no se generaron')}`}
        descripcion="Este es el motivo de cada una."
        alEnviar={alTerminar}
        pie={<Button className="flex-1">Entendido</Button>}
      >
        <ul className="divide-y rounded-lg border text-sm">
          {omitidas.map((o) => (
            <li key={o.asignacionId} className="px-3 py-2">
              {o.equipo}
              <span className="block text-xs text-muted-foreground">{o.motivo}</span>
            </li>
          ))}
        </ul>
      </FormularioDePanel>
    )
  }

  return (
    <FormularioDePanel
      titulo={`Generar ${cuantos(van.length, 'acta', 'actas')}`}
      descripcion="A cada persona le llega la suya para que la firme."
      alEnviar={() => void enviar()}
      pie={
        <Pie
          texto="Generar y enviar"
          ocupado={guardando || !van.length || demasiadas}
          alCancelar={alCancelar}
        />
      }
    >
      <Campo etiqueta="Tipo de entrega" htmlFor="varias-tipo" error={errores.tipoAsignacion}>
        <Seleccion id="varias-tipo" valor={tipo} alCambiar={setTipo} opciones={TIPOS_DE_ENTREGA} />
      </Campo>
      <Campo etiqueta="Precio si se pierde" error={errores.precio}>
        <Opciones<PrecioEnBloque>
          nombre="varias-precio"
          valor={precio}
          columnas={1}
          alElegir={setPrecio}
          opciones={[
            {
              valor: 'MODELO',
              titulo: 'El de su modelo',
              detalle: 'Si el modelo no tiene, el de su compra.',
            },
            { valor: 'COMPRA', titulo: 'El de su compra', detalle: 'Si no hay compra, va vacío.' },
            { valor: 'FIJO', titulo: 'El mismo para todas' },
          ]}
        />
      </Campo>
      {precio === 'FIJO' && (
        <CampoPrecio
          etiqueta="Monto"
          monto={monto}
          moneda={moneda}
          error={errores.monto}
          alCambiar={(m, x) => {
            setMonto(m)
            setMoneda(x)
          }}
        />
      )}
      {demasiadas && (
        <p className="text-sm text-destructive">Se pueden generar hasta 100 a la vez.</p>
      )}
      {errores.asignacionIds && <p className="text-sm text-destructive">{errores.asignacionIds}</p>}
      {sinPrecio.length > 0 && (
        <p className="text-sm text-pretty text-muted-foreground">
          {cuantos(sinPrecio.length, 'irá sin precio', 'irán sin precio')} porque no lo tienen
          registrado: {sinPrecio.map((f) => f.equipo).join(', ')}.
        </p>
      )}
      {dudosas.length > 0 && (
        <div className="rounded-lg border border-amber-500/30 bg-amber-500/10 p-3 text-sm text-amber-900 dark:text-amber-200">
          <p>
            {cuantos(dudosas.length, 'no se generará', 'no se generarán')} porque su precio de
            compra parece un error. Genera cada una aparte y escribe el precio:
          </p>
          <p className="mt-1 text-xs">{dudosas.map((f) => f.equipo).join(', ')}</p>
        </div>
      )}
    </FormularioDePanel>
  )
}
