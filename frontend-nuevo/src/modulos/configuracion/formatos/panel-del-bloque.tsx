import { useRef, useState } from 'react'
import {
  ArrowDown,
  ArrowUp,
  Bold,
  Camera,
  Heading,
  ImageUp,
  ListChecks,
  Loader2,
  MessageSquareText,
  PenLine,
  Pilcrow,
  Plus,
  Scissors,
  Table2,
  TableProperties,
  Trash2,
} from 'lucide-react'
import { toast } from 'sonner'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { Switch } from '@/components/ui/switch'
import { Textarea } from '@/components/ui/textarea'
import { Campo } from '@/compartido/panel'
import { Seleccion } from '@/compartido/seleccion'
import { cn } from '@/lib/utils'
import { api, ErrorApi } from '@/nucleo/api'
import type { AlCambiar, Arrastre } from './hoja-editable'
import {
  API_FORMATOS,
  LUGARES,
  agregarFirma,
  bloquesPosibles,
  datosDe,
  llevarFirma,
  mover,
  puedeSerMedia,
  type Alineacion,
  type Bloque,
  type Borrador,
  type DetalleDeFormato,
  type Proceso,
  type TipoDeBloque,
} from './modelo'

const ICONOS: Record<TipoDeBloque, typeof Pilcrow> = {
  parrafo: Pilcrow,
  subtitulo: Heading,
  datos: Table2,
  lista: ListChecks,
  recuadro: MessageSquareText,
  sistema: TableProperties,
  fotos: Camera,
  firmas: PenLine,
  salto: Scissors,
}

const Nota = ({ children }: { children: React.ReactNode }) => (
  <p className="text-sm text-pretty text-muted-foreground">{children}</p>
)

/** Los bloques que se pueden agregar: con un clic o arrastrándolos a su sitio */
export function Paleta({
  proceso,
  arrastreRef,
  alAgregar,
}: {
  proceso: Proceso
  arrastreRef: React.RefObject<Arrastre | null>
  alAgregar: (bloque: Bloque) => void
}) {
  return (
    <>
      <Nota>
        Haz clic en un bloque o arrástralo hasta su sitio. Para cambiar un texto, escribe
        directamente en la hoja.
      </Nota>
      <div className="grid grid-cols-2 gap-2">
        {bloquesPosibles(proceso).map((b, i) => {
          const Icono = ICONOS[b.crear().tipo]
          return (
            <button
              key={b.nombre}
              type="button"
              draggable
              onDragStart={(e) => {
                e.dataTransfer.setData('text/plain', b.nombre)
                e.dataTransfer.effectAllowed = 'move'
                arrastreRef.current = { nuevo: i }
              }}
              onDragEnd={() => (arrastreRef.current = null)}
              onClick={() => alAgregar(b.crear())}
              className="flex cursor-grab flex-col gap-1.5 rounded-lg border p-3 text-left text-sm font-medium transition-colors hover:border-primary hover:bg-accent"
            >
              <Icono className="size-5 text-primary" aria-hidden />
              {b.nombre}
            </button>
          )
        })}
      </div>
    </>
  )
}

/** Las opciones del bloque elegido */
export function OpcionesDelBloque({
  proceso,
  bloque: b,
  alCambiar,
  alInsertar,
  alPonerNegrita,
}: {
  proceso: Proceso
  bloque: Bloque
  alCambiar: (cambio: Partial<Bloque>, donde?: string) => void
  alInsertar: (dato: string) => void
  alPonerNegrita: () => void
}) {
  const nombres = datosDe(proceso)
  const datos = Object.entries(nombres).map(([valor, titulo]) => ({ valor, titulo }))

  return (
    <>
      {b.tipo === 'parrafo' && (
        <>
          <Campo
            etiqueta="Insertar un dato"
            ayuda="Pon el cursor en el texto y elige. Se llena solo en cada documento."
          >
            {proceso.datos.map((g) => (
              <div key={g.nombre} role="group" aria-label={g.nombre} className="pt-1">
                <p className="pb-1.5 text-xs text-muted-foreground">{g.nombre}</p>
                <div className="flex flex-wrap gap-1.5">
                  {Object.entries(g.datos).map(([dato, nombre]) => (
                    <button
                      key={dato}
                      type="button"
                      // Sin esto, el clic le quitaría el cursor al texto
                      onMouseDown={(e) => e.preventDefault()}
                      onClick={() => alInsertar(dato)}
                      className="rounded-md bg-accent px-2 py-1 text-[13px] text-accent-foreground transition-colors hover:bg-accent/70"
                    >
                      {nombre}
                    </button>
                  ))}
                </div>
              </div>
            ))}
          </Campo>
          <Campo etiqueta="Texto">
            <div className="flex gap-2">
              <Button
                type="button"
                variant="outline"
                size="icon"
                aria-label="Negrita"
                title="Pone en negrita lo seleccionado"
                onMouseDown={(e) => e.preventDefault()}
                onClick={alPonerNegrita}
              >
                <Bold aria-hidden />
              </Button>
              <Alinear valor={b.alineacion ?? 'justificado'} alCambiar={alCambiar} />
              <Seleccion
                aria-label="Tamaño"
                valor={b.tamano ?? 'M'}
                alCambiar={(t) => alCambiar({ tamano: t as Bloque['tamano'] })}
                opciones={[
                  { valor: 'S', titulo: 'Pequeño' },
                  { valor: 'M', titulo: 'Normal' },
                  { valor: 'L', titulo: 'Grande' },
                ]}
              />
            </div>
          </Campo>
        </>
      )}
      {b.tipo === 'subtitulo' && (
        <Campo etiqueta="Alineación" ayuda="El subtítulo se escribe directamente en la hoja.">
          <Alinear valor={b.alineacion ?? 'izquierda'} alCambiar={alCambiar} />
        </Campo>
      )}
      {b.tipo === 'datos' && (
        <>
          <Campo etiqueta="Filas">
            <Lista
              elementos={b.filas ?? []}
              nombre="fila"
              alOrdenar={(filas) => alCambiar({ filas })}
            >
              {(fila, i) => (
                <>
                  <Input
                    aria-label={`Nombre de la fila ${i + 1} en el panel`}
                    value={fila.etiqueta}
                    maxLength={200}
                    onChange={(e) =>
                      alCambiar(
                        {
                          filas: b.filas?.map((x, j) =>
                            j === i ? { ...x, etiqueta: e.target.value } : x,
                          ),
                        },
                        `fila${i}`,
                      )
                    }
                  />
                  <Seleccion
                    aria-label={`Dato de la fila ${i + 1}`}
                    valor={fila.dato ?? ''}
                    alCambiar={(dato) =>
                      alCambiar({ filas: b.filas?.map((x, j) => (j === i ? { ...x, dato } : x)) })
                    }
                    opciones={[{ valor: '', titulo: 'Se llena a mano' }, ...datos]}
                  />
                </>
              )}
            </Lista>
            <Agregar
              alAgregar={() =>
                alCambiar({ filas: [...(b.filas ?? []), { etiqueta: 'Nueva fila:', dato: '' }] })
              }
            >
              Agregar fila
            </Agregar>
          </Campo>
          <Interruptor
            activo={!!b.ocultarVacio}
            alCambiar={(ocultarVacio) => alCambiar({ ocultarVacio })}
          >
            Ocultar las filas que salgan vacías
          </Interruptor>
        </>
      )}
      {b.tipo === 'lista' && (
        <Campo etiqueta="Puntos">
          <Nota>
            TI marca cada punto al entregar el equipo. Los que agregues aparecen ahí también.
          </Nota>
          <Lista
            elementos={b.puntos ?? []}
            nombre="punto"
            alOrdenar={(puntos) => alCambiar({ puntos })}
          >
            {(punto, i) => (
              <Input
                aria-label={`Punto ${i + 1} en el panel`}
                value={punto}
                maxLength={200}
                onChange={(e) =>
                  alCambiar(
                    { puntos: b.puntos?.map((x, j) => (j === i ? e.target.value : x)) },
                    `punto${i}`,
                  )
                }
              />
            )}
          </Lista>
          <Agregar alAgregar={() => alCambiar({ puntos: [...(b.puntos ?? []), ''] })}>
            Agregar punto
          </Agregar>
        </Campo>
      )}
      {b.tipo === 'recuadro' && (
        <>
          <Campo etiqueta="Qué va dentro">
            <Seleccion
              aria-label="Qué va dentro del recuadro"
              valor={b.dato ?? ''}
              alCambiar={(dato) => alCambiar({ dato })}
              opciones={datos}
            />
          </Campo>
          <Interruptor
            activo={!!b.ocultarVacio}
            alCambiar={(ocultarVacio) => alCambiar({ ocultarVacio })}
          >
            Ocultarlo si sale vacío
          </Interruptor>
        </>
      )}
      {b.tipo === 'sistema' && (
        <Nota>Se llena sola en cada documento. Puedes moverla, cambiar su ancho o quitarla.</Nota>
      )}
      {b.tipo === 'fotos' && (
        <Campo
          etiqueta="Fotos por fila"
          ayuda="Salen las fotos que se suban al hacer el documento. Si no hay, el bloque no aparece."
        >
          <Seleccion
            aria-label="Fotos por fila"
            valor={String(b.porFila ?? 2)}
            alCambiar={(n) => alCambiar({ porFila: Number(n) })}
            opciones={['1', '2', '3', '4'].map((n) => ({ valor: n, titulo: n }))}
          />
        </Campo>
      )}
      {b.tipo === 'firmas' && (
        <OpcionesDeFirmas proceso={proceso} bloque={b} alCambiar={alCambiar} />
      )}
      {b.tipo === 'salto' && <Nota>Lo que sigue empieza en una hoja nueva.</Nota>}
      {puedeSerMedia(b) && (
        <Campo
          etiqueta="Ancho"
          ayuda={
            b.media
              ? 'Se pone al lado del siguiente bloque que también sea de media hoja.'
              : undefined
          }
        >
          <Botones
            nombre="Ancho"
            valor={b.media ? 'media' : 'toda'}
            opciones={[
              { valor: 'toda', titulo: 'Toda la hoja' },
              { valor: 'media', titulo: 'Media hoja' },
            ]}
            alElegir={(v) => alCambiar({ media: v === 'media' })}
          />
        </Campo>
      )}
    </>
  )
}

function OpcionesDeFirmas({
  proceso,
  bloque,
  alCambiar,
}: {
  proceso: Proceso
  bloque: Bloque
  alCambiar: (cambio: Partial<Bloque>, donde?: string) => void
}) {
  const firmas = bloque.firmas ?? []
  const quienes = Object.entries(proceso.firmas).map(([valor, titulo]) => ({ valor, titulo }))
  return (
    <>
      <Nota>
        Arrastra cada firma a su sitio en la hoja o elige aquí la posición. Si ya hay otra ahí, se
        intercambian.
      </Nota>
      {firmas.map((f, i) => (
        <div key={i} className="flex flex-col gap-2 border-b pb-4">
          <div className="flex items-center gap-1">
            <Seleccion
              className="min-w-0 flex-1"
              aria-label={`Quién firma ${i + 1}`}
              valor={f.quien}
              alCambiar={(quien) =>
                alCambiar({ firmas: firmas.map((x, j) => (j === i ? { ...x, quien } : x)) })
              }
              opciones={quienes}
            />
            <Button
              type="button"
              size="icon"
              variant="ghost"
              aria-label={`Quitar la firma ${i + 1}`}
              onClick={() => alCambiar({ firmas: firmas.toSpliced(i, 1) })}
            >
              <Trash2 aria-hidden />
            </Button>
          </div>
          {f.quien !== 'huella' && (
            <Input
              aria-label={`Texto de la firma ${i + 1}`}
              value={f.texto}
              maxLength={200}
              placeholder="Recibido por:"
              onChange={(e) =>
                alCambiar(
                  {
                    firmas: firmas.map((x, j) => (j === i ? { ...x, texto: e.target.value } : x)),
                  },
                  `firma${i}`,
                )
              }
            />
          )}
          <div
            role="group"
            aria-label={`Posición de la firma ${i + 1}`}
            className="grid grid-cols-3 gap-1"
          >
            {LUGARES.map((nombre, lugar) => (
              <button
                key={nombre}
                type="button"
                aria-pressed={f.lugar === lugar}
                onClick={() =>
                  f.lugar !== lugar && alCambiar({ firmas: llevarFirma(firmas, i, lugar) })
                }
                className="min-h-9 rounded-md border px-1 py-1 text-xs leading-tight text-muted-foreground transition-colors hover:border-primary aria-pressed:border-primary aria-pressed:bg-primary aria-pressed:text-primary-foreground"
              >
                {nombre}
              </button>
            ))}
          </div>
        </div>
      ))}
      {firmas.length < LUGARES.length && (
        <Agregar alAgregar={() => alCambiar({ firmas: agregarFirma(proceso, firmas) })}>
          Agregar firma
        </Agregar>
      )}
    </>
  )
}

/** Título, código y logo: van en todos los formatos */
export function OpcionesDelEncabezado({
  formato,
  borrador,
  alCambiar,
}: {
  formato: DetalleDeFormato
  borrador: Borrador
  alCambiar: AlCambiar
}) {
  const elegir = useRef<HTMLInputElement>(null)
  const [subiendo, setSubiendo] = useState(false)

  const subir = async (archivo: File) => {
    const envio = new FormData()
    envio.append('archivo', archivo, archivo.name)
    setSubiendo(true)
    try {
      const r = await api.post<{ logo: string; imagen: string }>(`${API_FORMATOS}/logos`, envio)
      alCambiar({ logo: r.logo, logoImagen: r.imagen })
    } catch (e) {
      const fallo = ErrorApi.desde(e)
      toast.error(fallo.errores.logo ?? fallo.message)
    } finally {
      setSubiendo(false)
    }
  }

  return (
    <>
      <Campo etiqueta="Título" htmlFor="formato-titulo">
        <Textarea
          id="formato-titulo"
          value={borrador.titulo}
          maxLength={200}
          onChange={(e) => alCambiar({ titulo: e.target.value }, 'titulo')}
        />
      </Campo>
      <Campo
        etiqueta="Código"
        htmlFor="formato-codigo"
        ayuda={
          formato.codigoObligatorio
            ? undefined
            : 'Este informe puede ir sin código. Si le pones uno, saldrá en el encabezado.'
        }
      >
        <Input
          id="formato-codigo"
          value={borrador.codigo}
          maxLength={40}
          onChange={(e) => alCambiar({ codigo: e.target.value }, 'codigo')}
        />
      </Campo>
      <Campo etiqueta="Logo" ayuda="PNG o JPG, hasta 1 MB.">
        <div className="flex flex-wrap items-center gap-3">
          <img
            src={borrador.logoImagen}
            alt="Logo del formato"
            className="h-14 max-w-40 rounded-lg border bg-white object-contain p-2"
          />
          <Button variant="outline" disabled={subiendo} onClick={() => elegir.current?.click()}>
            {subiendo ? <Loader2 className="animate-spin" aria-hidden /> : <ImageUp aria-hidden />}
            Cambiar
          </Button>
        </div>
        <input
          ref={elegir}
          type="file"
          aria-label="Logo nuevo"
          accept="image/png,image/jpeg"
          className="sr-only"
          tabIndex={-1}
          onChange={(e) => {
            const archivo = e.target.files?.[0]
            e.target.value = ''
            if (archivo) void subir(archivo)
          }}
        />
      </Campo>
      <Interruptor
        activo={borrador.contenido.encabezadoEnCadaHoja}
        alCambiar={(encabezadoEnCadaHoja) =>
          alCambiar({ contenido: { ...borrador.contenido, encabezadoEnCadaHoja } })
        }
      >
        Repetirlo en cada hoja
      </Interruptor>
      <Nota>La versión y la fecha de aprobación se ponen al publicar.</Nota>
    </>
  )
}

function Alinear({
  valor,
  alCambiar,
}: {
  valor: Alineacion
  alCambiar: (cambio: Partial<Bloque>) => void
}) {
  return (
    <Seleccion
      className="min-w-0 flex-1"
      aria-label="Alineación"
      valor={valor}
      alCambiar={(a) => alCambiar({ alineacion: a as Alineacion })}
      opciones={[
        { valor: 'izquierda', titulo: 'Izquierda' },
        { valor: 'justificado', titulo: 'Justificado' },
        { valor: 'centro', titulo: 'Centrado' },
        { valor: 'derecha', titulo: 'Derecha' },
      ]}
    />
  )
}

/** Filas que se suben, se bajan y se quitan */
function Lista<T>({
  elementos,
  nombre,
  alOrdenar,
  children,
}: {
  elementos: T[]
  nombre: string
  alOrdenar: (elementos: T[]) => void
  children: (elemento: T, indice: number) => React.ReactNode
}) {
  const boton = (titulo: string, icono: React.ReactNode, accion: () => void, apagado = false) => (
    <Button
      type="button"
      size="icon-sm"
      variant="ghost"
      aria-label={titulo}
      disabled={apagado}
      onClick={accion}
      className="text-muted-foreground"
    >
      {icono}
    </Button>
  )
  return (
    <ul className="flex flex-col divide-y">
      {elementos.map((elemento, i) => (
        <li key={i} className="flex items-start gap-1 py-2">
          <div className="flex min-w-0 flex-1 flex-col gap-1.5">{children(elemento, i)}</div>
          <div className="flex shrink-0">
            {boton(
              `Subir ${nombre} ${i + 1}`,
              <ArrowUp aria-hidden />,
              () => alOrdenar(mover(elementos, i, i - 1)),
              i === 0,
            )}
            {boton(
              `Bajar ${nombre} ${i + 1}`,
              <ArrowDown aria-hidden />,
              () => alOrdenar(mover(elementos, i, i + 2)),
              i === elementos.length - 1,
            )}
            {boton(`Quitar ${nombre} ${i + 1}`, <Trash2 aria-hidden />, () =>
              alOrdenar(elementos.toSpliced(i, 1)),
            )}
          </div>
        </li>
      ))}
    </ul>
  )
}

function Agregar({ alAgregar, children }: { alAgregar: () => void; children: React.ReactNode }) {
  return (
    <Button type="button" variant="outline" className="self-start" onClick={alAgregar}>
      <Plus aria-hidden />
      {children}
    </Button>
  )
}

function Interruptor({
  activo,
  alCambiar,
  children,
}: {
  activo: boolean
  alCambiar: (activo: boolean) => void
  children: React.ReactNode
}) {
  return (
    <label className="flex items-center gap-2.5 text-sm">
      <Switch checked={activo} onCheckedChange={alCambiar} />
      {children}
    </label>
  )
}

/** Elegir entre dos o tres opciones cortas */
export function Botones({
  nombre,
  valor,
  opciones,
  alElegir,
  className,
}: {
  nombre: string
  valor: string
  opciones: { valor: string; titulo: string }[]
  alElegir: (valor: string) => void
  className?: string
}) {
  return (
    <div
      role="group"
      aria-label={nombre}
      className={cn('flex w-max max-w-full rounded-lg bg-muted p-0.5', className)}
    >
      {opciones.map((o) => (
        <button
          key={o.valor}
          type="button"
          aria-pressed={valor === o.valor}
          onClick={() => alElegir(o.valor)}
          className="rounded-md px-2.5 py-1.5 text-sm text-muted-foreground transition-colors hover:text-foreground aria-pressed:bg-card aria-pressed:font-medium aria-pressed:text-foreground aria-pressed:shadow-xs"
        >
          {o.titulo}
        </button>
      ))}
    </div>
  )
}
