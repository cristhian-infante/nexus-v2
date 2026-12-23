import { useEffect, useRef, useState } from 'react'
import { ArrowDown, ArrowUp, Copy, GripVertical, Plus, Trash2 } from 'lucide-react'
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
} from '@/components/ui/dropdown-menu'
import { cn } from '@/lib/utils'
import { fecha } from '@/nucleo/formato'
import { TextoEditable } from './editable'
import {
  LUGARES,
  agregarFirma,
  bloquesPosibles,
  datosDe,
  llevarFirma,
  mover,
  nombreDelBloque,
  type Bloque,
  type Borrador,
  type DetalleDeFormato,
  type Proceso,
} from './modelo'

/** Una hoja A4 en pantalla */
const ANCHO = 794
const ALTO = 1123

/** El encabezado de la hoja también se elige, pero no se mueve ni se quita */
export const ENCABEZADO = -1

/** Lo que se está arrastrando: un bloque de la hoja, uno nuevo o una firma */
export type Arrastre = { bloque: number } | { nuevo: number } | { firma: number }

/** @param donde el texto que se está escribiendo, para deshacerlo de una vez */
export type AlCambiar = (cambio: Partial<Borrador>, donde?: string) => void

const ALINEADO = {
  izquierda: 'text-left',
  justificado: 'text-justify',
  centro: 'text-center',
  derecha: 'text-right',
}
const TAMANO = { S: 'text-[10px]', M: 'text-[14px]', L: 'text-[17px]' }

/** La hoja que se arma: se escribe directamente en ella y sus bloques se mueven, se agregan y se quitan */
export function HojaEditable({
  formato,
  proceso,
  borrador,
  elegido,
  arrastreRef,
  alElegir,
  alCambiar,
  alMedir,
}: {
  formato: DetalleDeFormato
  proceso: Proceso
  borrador: Borrador
  elegido: number | null
  arrastreRef: React.RefObject<Arrastre | null>
  alElegir: (indice: number | null) => void
  alCambiar: AlCambiar
  alMedir: (hojas: number) => void
}) {
  const mesa = useRef<HTMLDivElement>(null)
  const hoja = useRef<HTMLDivElement>(null)
  const [escala, setEscala] = useState(1)
  const [alto, setAlto] = useState(ALTO)
  const [hueco, setHueco] = useState<number | null>(null)
  const bloques = borrador.contenido.bloques
  const saltos = bloques.filter((b) => b.tipo === 'salto').length

  useEffect(() => {
    if (!mesa.current || !hoja.current) return
    const contenido = hoja.current.firstElementChild as HTMLElement
    const medir = () => {
      if (mesa.current) setEscala(Math.min(1, mesa.current.clientWidth / ANCHO) || 1)
      // Los lugares libres de las firmas solo se ven al editarlas: no ocupan hoja
      const libres = contenido.querySelector<HTMLElement>('[data-libres]')?.offsetHeight ?? 0
      setAlto(contenido.offsetHeight - libres + 90)
    }
    const observador = new ResizeObserver(medir)
    observador.observe(mesa.current)
    observador.observe(contenido)
    medir()
    return () => observador.disconnect()
  }, [])

  const cortes = Math.max(0, Math.ceil(alto / ALTO) - 1)
  useEffect(() => alMedir(cortes + 1 + saltos), [cortes, saltos, alMedir])

  const poner = (nuevos: Bloque[], donde?: string) =>
    alCambiar({ contenido: { ...borrador.contenido, bloques: nuevos } }, donde)
  const cambiar = (indice: number, cambio: Partial<Bloque>, donde?: string) =>
    poner(
      bloques.map((b, i) => (i === indice ? { ...b, ...cambio } : b)),
      donde && `${indice}.${donde}`,
    )
  const agregar = (cual: number, donde: number) => {
    poner(bloques.toSpliced(donde, 0, bloquesPosibles(proceso)[cual].crear()))
    alElegir(donde)
  }
  const llevar = (desde: number, hasta: number) => {
    if (hasta === desde || hasta === desde + 1) return
    poner(mover(bloques, desde, hasta))
    alElegir(hasta > desde ? hasta - 1 : hasta)
  }

  /** El hueco más cercano a donde está el cursor */
  const huecoCerca = (y: number): number | null => {
    let cerca: { distancia: number; hueco: number } | null = null
    hoja.current?.querySelectorAll<HTMLElement>('[data-hueco]').forEach((e) => {
      const caja = e.getBoundingClientRect()
      const distancia = Math.abs(caja.top + caja.height / 2 - y)
      if (!cerca || distancia < cerca.distancia)
        cerca = { distancia, hueco: Number(e.dataset.hueco) }
    })
    return (cerca as { hueco: number } | null)?.hueco ?? null
  }

  const pintar = (indice: number) => (
    <EnHoja
      key={indice}
      nombre={nombreDelBloque(proceso, bloques[indice])}
      elegido={elegido === indice}
      alElegir={() => alElegir(indice)}
      className={bloques[indice].media ? 'min-w-0 flex-1' : undefined}
      barra={
        <Barra
          nombre={nombreDelBloque(proceso, bloques[indice])}
          escala={escala}
          primero={indice === 0}
          ultimo={indice === bloques.length - 1}
          alArrastrar={() => (arrastreRef.current = { bloque: indice })}
          alSubir={() => llevar(indice, indice - 1)}
          alBajar={() => llevar(indice, indice + 2)}
          alDuplicar={() => {
            poner(bloques.toSpliced(indice + 1, 0, structuredClone(bloques[indice])))
            alElegir(indice + 1)
          }}
          alQuitar={() => {
            poner(bloques.toSpliced(indice, 1))
            alElegir(null)
          }}
        />
      }
    >
      <Cuerpo
        proceso={proceso}
        bloque={bloques[indice]}
        elegido={elegido === indice}
        arrastreRef={arrastreRef}
        alCambiar={(cambio, donde) => cambiar(indice, cambio, donde)}
      />
    </EnHoja>
  )

  const partes: React.ReactNode[] = []
  for (let i = 0; i < bloques.length; i++) {
    if (bloques[i].media && bloques[i + 1]?.media) {
      partes.push(
        <div key={i} className="flex items-start gap-3.5">
          {pintar(i)}
          {pintar(i + 1)}
        </div>,
      )
      i++
    } else partes.push(pintar(i))
    partes.push(
      <Hueco
        key={`h${i + 1}`}
        indice={i + 1}
        marcado={hueco === i + 1}
        proceso={proceso}
        alAgregar={agregar}
      />,
    )
  }

  return (
    <div
      ref={mesa}
      className="w-full"
      onDragOver={(e) => {
        const que = arrastreRef.current
        if (!que || 'firma' in que) return
        e.preventDefault()
        setHueco(huecoCerca(e.clientY))
      }}
      onDragLeave={(e) => {
        if (!e.currentTarget.contains(e.relatedTarget as Node | null)) setHueco(null)
      }}
      onDrop={(e) => {
        const que = arrastreRef.current
        if (!que || 'firma' in que) return
        e.preventDefault()
        arrastreRef.current = null
        setHueco(null)
        const donde = huecoCerca(e.clientY)
        if (donde === null) return
        if ('nuevo' in que) agregar(que.nuevo, donde)
        else llevar(que.bloque, donde)
      }}
      onDragEnd={() => {
        arrastreRef.current = null
        setHueco(null)
      }}
    >
      {/* El papel es blanco también con el sistema en oscuro */}
      <div
        ref={hoja}
        className="relative mx-auto bg-white px-14 pt-12 pb-10 font-[Arial,Helvetica,sans-serif] text-[14px] leading-[1.35] text-black shadow-md [color-scheme:light]"
        style={{ width: ANCHO, minHeight: ALTO, zoom: escala }}
      >
        <div>
          <EnHoja
            nombre="Encabezado"
            elegido={elegido === ENCABEZADO}
            alElegir={() => alElegir(ENCABEZADO)}
          >
            <table className="w-full table-fixed border-collapse text-[11.5px] [&_td]:border [&_td]:border-black [&_td]:px-2 [&_td]:py-1">
              <tbody>
                <tr>
                  <td rowSpan={3} className="w-1/5 text-center">
                    <img src={borrador.logoImagen} alt="Logo" className="mx-auto max-h-10" />
                  </td>
                  <td rowSpan={3} className="text-center text-[13.5px] font-bold">
                    <TextoEditable
                      etiqueta="Título del formato"
                      valor={borrador.titulo}
                      alEscribir={(titulo) => alCambiar({ titulo }, 'titulo')}
                    />
                  </td>
                  <td className="w-[36%]">
                    <b>Código:</b> {borrador.codigo || 'Sin código'}
                  </td>
                </tr>
                <tr>
                  <td>
                    <b>Versión:</b> {formato.version || 'Se pone al publicar'}
                  </td>
                </tr>
                <tr>
                  <td>
                    <b>Fecha de aprobación:</b>{' '}
                    {formato.aprobacion ? fecha(formato.aprobacion) : 'Se pone al publicar'}
                  </td>
                </tr>
              </tbody>
            </table>
          </EnHoja>
          <Hueco indice={0} marcado={hueco === 0} proceso={proceso} alAgregar={agregar} />
          {partes}
        </div>
        {Array.from({ length: cortes }, (_, i) => (
          <div
            key={i}
            aria-hidden
            className="pointer-events-none absolute inset-x-0 border-t-2 border-dashed border-amber-600"
            style={{ top: ALTO * (i + 1) }}
          >
            <span className="absolute right-2 bottom-0.5 rounded bg-amber-100 px-2 text-xs text-amber-900">
              Hoja {i + 2}
            </span>
          </div>
        ))}
      </div>
    </div>
  )
}

function EnHoja({
  nombre,
  elegido,
  alElegir,
  barra,
  className,
  children,
}: {
  nombre: string
  elegido: boolean
  alElegir: () => void
  barra?: React.ReactNode
  className?: string
  children: React.ReactNode
}) {
  const elegir = () => !elegido && alElegir()
  return (
    <section
      aria-label={nombre}
      data-elegido={elegido || undefined}
      className={cn(
        'relative rounded-xs outline-[1.5px] outline-offset-4 outline-transparent hover:outline-blue-300 data-elegido:outline-blue-700',
        className,
      )}
      onMouseDown={elegir}
      onFocus={elegir}
    >
      {children}
      {elegido && barra}
    </section>
  )
}

/** Lo que se hace con el bloque elegido */
function Barra({
  nombre,
  escala,
  primero,
  ultimo,
  alArrastrar,
  alSubir,
  alBajar,
  alDuplicar,
  alQuitar,
}: {
  nombre: string
  /** La de la hoja: la barra no se achica con ella */
  escala: number
  primero: boolean
  ultimo: boolean
  alArrastrar: () => void
  alSubir: () => void
  alBajar: () => void
  alDuplicar: () => void
  alQuitar: () => void
}) {
  const boton = (titulo: string, icono: React.ReactNode, accion: () => void, apagado = false) => (
    <button
      type="button"
      aria-label={titulo}
      title={titulo}
      disabled={apagado}
      onClick={accion}
      className="rounded-md p-1.5 hover:bg-white/20 disabled:opacity-30 [&_svg]:size-4"
    >
      {icono}
    </button>
  )
  return (
    <div
      role="toolbar"
      aria-label={`Acciones de ${nombre}`}
      className="absolute -top-11 right-0 z-10 flex items-center rounded-lg bg-slate-800 p-0.5 font-sans text-[13px] whitespace-nowrap text-white shadow-lg"
      style={{ zoom: 1 / escala }}
    >
      <span
        draggable
        title="Arrastra para mover"
        className="flex cursor-grab items-center gap-1 px-1.5 [&_svg]:size-4"
        onDragStart={(e) => {
          e.dataTransfer.setData('text/plain', nombre)
          e.dataTransfer.effectAllowed = 'move'
          alArrastrar()
        }}
      >
        <GripVertical aria-hidden />
        {nombre}
      </span>
      {boton('Subir', <ArrowUp />, alSubir, primero)}
      {boton('Bajar', <ArrowDown />, alBajar, ultimo)}
      {boton('Duplicar', <Copy />, alDuplicar)}
      {boton('Quitar', <Trash2 />, alQuitar)}
    </div>
  )
}

/** Entre dos bloques: el + para agregar otro ahí */
function Hueco({
  indice,
  marcado,
  proceso,
  alAgregar,
}: {
  indice: number
  marcado: boolean
  proceso: Proceso
  alAgregar: (cual: number, donde: number) => void
}) {
  return (
    <div data-hueco={indice} className="group/hueco relative h-3.5">
      <DropdownMenu>
        <DropdownMenuTrigger asChild>
          <button
            type="button"
            aria-label={`Agregar un bloque en el lugar ${indice + 1}`}
            className={cn(
              'absolute inset-0 flex w-full items-center justify-center opacity-0 transition-opacity outline-none group-hover/hueco:opacity-100 focus-visible:opacity-100 data-[state=open]:opacity-100',
              marcado && 'opacity-100',
            )}
          >
            <span aria-hidden className="absolute inset-x-0 h-0.5 rounded bg-blue-700" />
            {!marcado && (
              <span className="relative z-1 rounded-full bg-blue-700 p-0.5 text-white">
                <Plus className="size-4" aria-hidden />
              </span>
            )}
          </button>
        </DropdownMenuTrigger>
        <DropdownMenuContent align="center">
          {bloquesPosibles(proceso).map((b, i) => (
            <DropdownMenuItem key={b.nombre} onSelect={() => alAgregar(i, indice)}>
              {b.nombre}
            </DropdownMenuItem>
          ))}
        </DropdownMenuContent>
      </DropdownMenu>
    </div>
  )
}

function Dato({ nombre }: { nombre?: string }) {
  return nombre ? (
    <span className="rounded bg-sky-100 px-1 text-sky-900">{nombre}</span>
  ) : (
    <span className="font-sans text-[11px] text-slate-400">Se llena a mano</span>
  )
}

const TABLA =
  'w-full border-collapse text-[12px] [&_td]:border [&_td]:border-black [&_td]:px-1.5 [&_td]:py-0.5 [&_th]:border [&_th]:border-black [&_th]:bg-neutral-200 [&_th]:px-1.5 [&_th]:py-1'

/** El bloque como se ve en la hoja, con sus textos listos para escribir */
function Cuerpo({
  proceso,
  bloque: b,
  elegido,
  arrastreRef,
  alCambiar,
}: {
  proceso: Proceso
  bloque: Bloque
  elegido: boolean
  arrastreRef: React.RefObject<Arrastre | null>
  alCambiar: (cambio: Partial<Bloque>, donde?: string) => void
}) {
  const [nombres] = useState(() => datosDe(proceso))
  const titulo = (etiqueta: string) => (
    <TextoEditable
      etiqueta={etiqueta}
      valor={b.texto ?? ''}
      alEscribir={(texto) => alCambiar({ texto }, 'texto')}
    />
  )

  switch (b.tipo) {
    case 'parrafo':
      return (
        <div className={cn(ALINEADO[b.alineacion ?? 'justificado'], TAMANO[b.tamano ?? 'M'])}>
          <TextoEditable
            etiqueta="Párrafo"
            nombres={nombres}
            valor={b.texto ?? ''}
            alEscribir={(texto) => alCambiar({ texto }, 'texto')}
          />
        </div>
      )
    case 'subtitulo':
      return (
        <div className={cn('pt-1 font-bold', ALINEADO[b.alineacion ?? 'izquierda'])}>
          {titulo('Subtítulo')}
        </div>
      )
    case 'datos':
      return (
        <table className={TABLA}>
          <tbody>
            {/* Sin título, la tabla sale sin su franja */}
            {(b.texto || elegido) && (
              <tr>
                <th colSpan={2}>{titulo('Título de la tabla')}</th>
              </tr>
            )}
            {b.filas?.map((f, i) => (
              <tr key={i}>
                <td className="w-2/5 font-bold">
                  <TextoEditable
                    etiqueta={`Nombre de la fila ${i + 1}`}
                    valor={f.etiqueta}
                    alEscribir={(etiqueta) =>
                      alCambiar(
                        { filas: b.filas?.map((x, j) => (j === i ? { ...x, etiqueta } : x)) },
                        `fila${i}`,
                      )
                    }
                  />
                </td>
                <td>
                  <Dato nombre={nombres[f.dato]} />
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      )
    case 'lista':
      return (
        <table className={TABLA}>
          <tbody>
            <tr>
              <th colSpan={2}>{titulo('Título del check list')}</th>
            </tr>
            {b.puntos?.map((punto, i) => (
              <tr key={i}>
                <td className="font-bold">
                  <span className="flex gap-1">
                    {i + 1}.
                    <TextoEditable
                      className="flex-1"
                      etiqueta={`Punto ${i + 1}`}
                      valor={punto}
                      alEscribir={(texto) =>
                        alCambiar(
                          { puntos: b.puntos?.map((x, j) => (j === i ? texto : x)) },
                          `punto${i}`,
                        )
                      }
                      alDarEnter={() => alCambiar({ puntos: b.puntos?.toSpliced(i + 1, 0, '') })}
                    />
                  </span>
                </td>
                <td className="w-9" />
              </tr>
            ))}
          </tbody>
        </table>
      )
    case 'recuadro':
      return (
        <div className="min-h-14 border border-black px-2 py-1.5">
          {(b.texto || elegido) && <b className="block">{titulo('Título del recuadro')}</b>}
          <Dato nombre={b.dato && nombres[b.dato]} />
        </div>
      )
    case 'sistema':
      return (
        <div className="border border-dashed border-slate-400 bg-slate-50 px-2 py-3 text-center text-[12px] text-slate-600">
          <b className="block text-black">{b.dato && proceso.tablas[b.dato]}</b>
          La arma el sistema con los datos de cada documento
        </div>
      )
    case 'fotos':
      return (
        <div>
          {(b.texto || elegido) && <b className="mb-1.5 block">{titulo('Título de las fotos')}</b>}
          <div
            className="grid gap-2.5"
            style={{ gridTemplateColumns: `repeat(${b.porFila ?? 2}, minmax(0, 1fr))` }}
          >
            {Array.from({ length: b.porFila ?? 2 }, (_, i) => (
              <div
                key={i}
                className="grid aspect-4/3 place-items-center border border-neutral-400 bg-neutral-100 text-[12px] text-neutral-500"
              >
                Foto
              </div>
            ))}
          </div>
        </div>
      )
    case 'firmas':
      return (
        <Firmas
          proceso={proceso}
          bloque={b}
          elegido={elegido}
          arrastreRef={arrastreRef}
          alCambiar={alCambiar}
        />
      )
    case 'salto':
      return (
        <div className="border-t-2 border-dashed border-slate-400 text-center font-sans text-[12px] text-slate-500">
          Aquí empieza otra hoja
        </div>
      )
  }
}

/** Seis lugares: tres arriba y tres abajo. Cada firma se arrastra al suyo. */
function Firmas({
  proceso,
  bloque,
  elegido,
  arrastreRef,
  alCambiar,
}: {
  proceso: Proceso
  bloque: Bloque
  elegido: boolean
  arrastreRef: React.RefObject<Arrastre | null>
  alCambiar: (cambio: Partial<Bloque>, donde?: string) => void
}) {
  const firmas = bloque.firmas ?? []
  const [encima, setEncima] = useState<number | null>(null)
  const hayAbajo = firmas.some((f) => f.lugar > 2)
  const abajo = elegido || hayAbajo

  return (
    <div className="grid grid-cols-3 gap-x-6 gap-y-2.5 pt-2">
      {LUGARES.slice(0, abajo ? 6 : 3).map((nombre, lugar) => {
        const i = firmas.findIndex((f) => f.lugar === lugar)
        const firma = firmas[i]
        const arrastrable = {
          draggable: elegido,
          onDragStart: (e: React.DragEvent) => {
            e.dataTransfer.setData('text/plain', firma.texto || 'Firma')
            e.dataTransfer.effectAllowed = 'move'
            arrastreRef.current = { firma: i }
          },
        }
        return (
          <div
            key={lugar}
            data-lugar={lugar}
            data-libres={(lugar === 3 && !hayAbajo) || undefined}
            className={cn(
              'min-w-0 rounded text-center',
              encima === lugar && 'bg-blue-50 outline-2 outline-offset-2 outline-blue-700',
            )}
            onDragOver={(e) => {
              if (!arrastreRef.current || !('firma' in arrastreRef.current)) return
              e.preventDefault()
              setEncima(lugar)
            }}
            onDragLeave={() => setEncima(null)}
            onDrop={(e) => {
              const que = arrastreRef.current
              if (!que || !('firma' in que)) return
              e.preventDefault()
              arrastreRef.current = null
              setEncima(null)
              alCambiar({ firmas: llevarFirma(firmas, que.firma, lugar) })
            }}
          >
            {!firma ? (
              elegido && (
                <button
                  type="button"
                  aria-label={`Agregar una firma: ${nombre.toLowerCase()}`}
                  onClick={() => alCambiar({ firmas: agregarFirma(proceso, firmas, lugar) })}
                  className="min-h-20 w-full rounded-md border-[1.5px] border-dashed border-blue-300 font-sans text-[12px] text-blue-700 hover:bg-blue-50"
                >
                  Agregar aquí
                </button>
              )
            ) : firma.quien === 'huella' ? (
              <div
                {...arrastrable}
                className={cn(
                  'mx-auto grid h-24 w-20 place-items-end justify-center border border-black pb-1 text-[10px] text-neutral-500',
                  elegido && 'cursor-grab bg-blue-50',
                )}
              >
                Huella
              </div>
            ) : (
              <>
                <div
                  {...arrastrable}
                  className={cn(
                    'grid h-16 place-items-center font-sans text-[12px] text-slate-400',
                    elegido && 'cursor-grab bg-blue-50 text-blue-900',
                  )}
                >
                  Aquí va la firma
                </div>
                <div className="border-t border-black pt-1 text-[12px]">
                  <b>
                    <TextoEditable
                      etiqueta={`Texto de la firma ${nombre.toLowerCase()}`}
                      valor={firma.texto}
                      alEscribir={(texto) =>
                        alCambiar(
                          { firmas: firmas.map((f, j) => (j === i ? { ...f, texto } : f)) },
                          `firma${i}`,
                        )
                      }
                    />
                  </b>
                  <Dato nombre={proceso.firmas[firma.quien]} />
                </div>
              </>
            )}
          </div>
        )
      })}
    </div>
  )
}
