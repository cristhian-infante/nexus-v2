import { useCallback, useRef, useState, type KeyboardEvent, type PointerEvent } from 'react'
import { useQuery, useQueryClient } from '@tanstack/react-query'
import { ImageUp, Plus, Trash2, Type, X } from 'lucide-react'
import { Button } from '@/components/ui/button'
import { Dialog, DialogContent, DialogDescription, DialogTitle } from '@/components/ui/dialog'
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
} from '@/components/ui/dropdown-menu'
import { Input } from '@/components/ui/input'
import { Skeleton } from '@/components/ui/skeleton'
import { Textarea } from '@/components/ui/textarea'
import { BuscarPersona, type PersonaEncontrada } from '@/compartido/buscar-persona'
import { useConfirmar } from '@/compartido/confirmar'
import { useGuardar } from '@/compartido/guardar'
import { Campo } from '@/compartido/panel'
import { Seleccion } from '@/compartido/seleccion'
import { cn } from '@/lib/utils'
import { api, ErrorApi } from '@/nucleo/api'
import {
  alinear,
  API_FIRMAS,
  campoNuevo,
  chocaConOtro,
  consultaPlantilla,
  ICONOS_FIRMA,
  TIPOS_CAMPO,
  type CajaCampo,
  type CampoFirma,
  type DatosFirma,
  type FormatoTexto,
  type IconoFirma,
  type PlantillaFirma,
  type TipoCampo,
  type UbicacionFirma,
} from './firma'
import { LienzoDeFirma, useFondo } from './lienzo'

/** Lo que se edita de la plantilla (el fondo y las letras se guardan al subirlos) */
type Borrador = Pick<PlantillaFirma, 'campos' | 'anchoFinal' | 'ubicaciones' | 'limiteTexto'>
type CambiarBorrador = (cambio: (previo: Borrador) => Partial<Borrador>) => void

const nombreDelTipo = (tipo: TipoCampo) => TIPOS_CAMPO.find((t) => t.tipo === tipo)?.nombre ?? tipo

/** Editar la plantilla de una empresa, en un modal amplio: arrastrar cada dato sobre el fondo y darle su letra */
export function EditorDePlantilla({
  empresaId,
  alCerrar,
}: {
  empresaId: number | null
  alCerrar: () => void
}) {
  const [borrador, setBorrador] = useState<Borrador | null>(null)
  const [confirmar, dialogo] = useConfirmar()

  const cerrar = async () => {
    if (
      borrador &&
      !(await confirmar({
        titulo: 'Cerrar sin guardar',
        mensaje: 'Los cambios de esta plantilla se perderán.',
        textoConfirmar: 'Cerrar sin guardar',
        peligroso: true,
      }))
    ) {
      return
    }
    alCerrar()
  }

  return (
    <>
      <Dialog open={!!empresaId} onOpenChange={(abierto) => !abierto && void cerrar()}>
        <DialogContent className="flex h-[94dvh] max-w-[calc(100%-1rem)] flex-col gap-0 overflow-hidden p-0 sm:max-w-[min(96rem,96vw)]">
          {empresaId && (
            <Contenido
              empresaId={empresaId}
              borrador={borrador}
              setBorrador={setBorrador}
              alCerrar={() => void cerrar()}
            />
          )}
        </DialogContent>
      </Dialog>
      {dialogo}
    </>
  )
}

function Contenido({
  empresaId,
  borrador,
  setBorrador,
  alCerrar,
}: {
  empresaId: number
  borrador: Borrador | null
  setBorrador: React.Dispatch<React.SetStateAction<Borrador | null>>
  alCerrar: () => void
}) {
  const queryClient = useQueryClient()
  const consulta = consultaPlantilla(empresaId)
  const { data: plantilla, error } = useQuery(consulta)
  const fondo = useFondo(plantilla)
  const [elegido, setElegido] = useState<string | null>(null)
  const [cajas, setCajas] = useState<CajaCampo[]>([])
  // Solo si cambió algo: cada dibujo trae cajas nuevas y volvería a dibujar sin fin
  const ponerCajas = useCallback(
    (nuevas: CajaCampo[]) =>
      setCajas((previas) =>
        JSON.stringify(previas) === JSON.stringify(nuevas) ? previas : nuevas,
      ),
    [],
  )
  const [persona, setPersona] = useState<PersonaEncontrada | null>(null)
  const datos = useQuery({
    queryKey: ['firmas', 'datos', persona?.id],
    queryFn: () => api.get<DatosFirma>(`${API_FIRMAS}/datos/${persona!.id}`),
    enabled: !!persona,
  })
  const subidaFondo = useRef<HTMLInputElement>(null)
  const subidaFuente = useRef<HTMLInputElement>(null)
  const { guardando, errores, guardar } = useGuardar('firmas', 'mi-firma')

  if (!plantilla) {
    return (
      <div className="p-5">
        <DialogTitle>Plantilla</DialogTitle>
        <DialogDescription className="mt-2">
          {error ? ErrorApi.desde(error).message : 'Cargando…'}
        </DialogDescription>
      </div>
    )
  }

  const actual: Borrador = borrador ?? plantilla
  // Un dato con una letra que ya se quitó pasa a Arial
  const campos = actual.campos.map((c) =>
    c.fuenteId && !plantilla.fuentes.some((f) => f.id === c.fuenteId)
      ? { ...c, fuenteId: null }
      : c,
  )
  const campo = campos.find((c) => c.id === elegido)
  const tamanoFondo = {
    ancho: fondo.data?.naturalWidth ?? 1,
    alto: fondo.data?.naturalHeight ?? 1,
  }

  const cambiar: CambiarBorrador = (cambio) =>
    setBorrador((previo) => {
      const base = previo ?? {
        campos: plantilla.campos,
        anchoFinal: plantilla.anchoFinal,
        ubicaciones: plantilla.ubicaciones,
        limiteTexto: plantilla.limiteTexto,
      }
      return { ...base, ...cambio(base) }
    })
  const cambiarCampo = (id: string, cambio: Partial<CampoFirma>) =>
    cambiar((b) => ({ campos: b.campos.map((c) => (c.id === id ? { ...c, ...cambio } : c)) }))
  const quitarCampo = (id: string) => {
    cambiar((b) => ({ campos: b.campos.filter((c) => c.id !== id) }))
    setElegido(null)
  }
  const agregar = (tipo: TipoCampo) => {
    const nuevo = campoNuevo(tipo, tamanoFondo, cajas, plantilla.fuentes[0]?.id ?? null)
    cambiar((b) => ({ campos: [...b.campos, nuevo] }))
    setElegido(nuevo.id)
  }

  /** Lo que devuelve el servidor pasa a ser la plantilla; los cambios sin guardar siguen en el borrador */
  const aplicar = async (pedido: () => Promise<PlantillaFirma>, aviso: string) => {
    const listo = await guardar(pedido, aviso)
    if (listo) queryClient.setQueryData(consulta.queryKey, listo.respuesta)
    return !!listo
  }
  const subir = (que: 'fondo' | 'fuente', archivo: File) => {
    const envio = new FormData()
    envio.append(que, archivo)
    void aplicar(
      () =>
        api.post(
          `${API_FIRMAS}/plantillas/${empresaId}/${que === 'fondo' ? 'fondo' : 'fuentes'}`,
          envio,
        ),
      que === 'fondo' ? 'Fondo actualizado.' : 'Letra agregada: elígela en cada dato.',
    )
  }
  const guardarTodo = async () => {
    const listo = await aplicar(
      () =>
        api.put(`${API_FIRMAS}/plantillas/${empresaId}`, {
          campos,
          anchoFinal: actual.anchoFinal,
          limiteTexto: actual.limiteTexto,
          // Las que quedaron vacías no se guardan
          ubicaciones: actual.ubicaciones.filter((u) =>
            [u.direccion, u.telefono, u.web].some((v) => v?.trim()),
          ),
        }),
      'Plantilla guardada: su gente ya ve su firma en Inicio.',
    )
    if (listo) setBorrador(null)
  }

  return (
    <>
      <header className="flex flex-wrap items-center gap-2 border-b p-3 pr-14">
        <div className="min-w-0 flex-1 basis-60">
          <DialogTitle className="text-base">Plantilla de {plantilla.empresa}</DialogTitle>
          <DialogDescription className="text-xs">
            Arrastra cada dato a su lugar; con las flechas se mueve de a poco.
          </DialogDescription>
        </div>
        <Button variant="outline" onClick={alCerrar}>
          Cerrar
        </Button>
        <Button disabled={guardando || !borrador} onClick={() => void guardarTodo()}>
          {guardando ? 'Guardando…' : 'Guardar plantilla'}
        </Button>
      </header>
      {Object.values(errores).length > 0 && (
        <p role="alert" className="border-b bg-destructive/10 px-4 py-2 text-sm text-destructive">
          {Object.values(errores).join(' ')}
        </p>
      )}

      <div className="grid min-h-0 flex-1 overflow-y-auto lg:grid-cols-[minmax(0,1fr)_23rem] lg:overflow-hidden">
        <div className="flex min-w-0 flex-col gap-4 p-4 lg:overflow-y-auto">
          <div className="flex flex-wrap gap-2">
            <DropdownMenu>
              <DropdownMenuTrigger asChild>
                <Button size="sm" disabled={!fondo.data}>
                  <Plus aria-hidden />
                  Agregar dato
                </Button>
              </DropdownMenuTrigger>
              <DropdownMenuContent align="start">
                {TIPOS_CAMPO.map((t) => (
                  <DropdownMenuItem key={t.tipo} onSelect={() => agregar(t.tipo)}>
                    {t.nombre}
                  </DropdownMenuItem>
                ))}
              </DropdownMenuContent>
            </DropdownMenu>
            <Button
              variant="outline"
              size="sm"
              disabled={guardando}
              onClick={() => subidaFondo.current?.click()}
            >
              <ImageUp aria-hidden />
              {plantilla.fondoUrl ? 'Cambiar fondo' : 'Subir fondo'}
            </Button>
            <Button
              variant="outline"
              size="sm"
              disabled={guardando}
              onClick={() => subidaFuente.current?.click()}
            >
              <Type aria-hidden />
              Agregar letra
            </Button>
            <Archivo
              ref={subidaFondo}
              etiqueta="Elegir el fondo"
              acepta="image/png,image/jpeg"
              alElegir={(a) => subir('fondo', a)}
            />
            <Archivo
              ref={subidaFuente}
              etiqueta="Elegir la letra"
              acepta=".ttf,.otf,.woff,.woff2"
              alElegir={(a) => subir('fuente', a)}
            />
          </div>

          {fondo.isError ? (
            <p role="alert" className="text-sm text-muted-foreground">
              {ErrorApi.desde(fondo.error).message}
            </p>
          ) : fondo.isPending ? (
            <Skeleton className="aspect-[3/1] w-full" />
          ) : !fondo.data ? (
            <p className="rounded-lg border border-dashed p-10 text-center text-sm text-muted-foreground">
              Sube el fondo para empezar.
            </p>
          ) : (
            <Mesa
              fondo={fondo.data}
              campos={campos}
              cajas={cajas}
              alDibujar={ponerCajas}
              datos={persona ? (datos.data ?? null) : null}
              ubicaciones={actual.ubicaciones}
              limiteTexto={actual.limiteTexto}
              elegido={elegido}
              alElegir={setElegido}
              alMover={cambiarCampo}
              alMoverLimite={(limiteTexto) => cambiar(() => ({ limiteTexto }))}
              alQuitar={quitarCampo}
            />
          )}

          <Campo
            etiqueta="Probar con los datos de"
            htmlFor={persona ? undefined : 'plantilla-persona'}
          >
            <div className="max-w-md">
              <BuscarPersona id="plantilla-persona" elegida={persona} alElegir={setPersona} />
            </div>
          </Campo>

          {plantilla.fuentes.length > 0 && (
            <div className="flex flex-wrap items-center gap-2 text-sm">
              <span className="text-muted-foreground">Letras:</span>
              {plantilla.fuentes.map((f) => (
                <span
                  key={f.id}
                  className="inline-flex items-center gap-1 rounded-full border py-0.5 pr-1 pl-3"
                >
                  {f.nombre}
                  <Button
                    variant="ghost"
                    size="icon"
                    className="size-6 rounded-full"
                    aria-label={`Quitar la letra ${f.nombre}`}
                    disabled={guardando}
                    onClick={() =>
                      void aplicar(
                        () => api.delete(`${API_FIRMAS}/plantillas/${empresaId}/fuentes/${f.id}`),
                        'Letra quitada: lo que la usaba pasa a Arial.',
                      )
                    }
                  >
                    <X aria-hidden />
                  </Button>
                </span>
              ))}
            </div>
          )}
        </div>

        <aside className="flex flex-col gap-5 border-t p-4 lg:overflow-y-auto lg:border-t-0 lg:border-l">
          {campo ? (
            <PropiedadesDelDato
              key={campo.id}
              campo={campo}
              plantilla={plantilla}
              alCambiar={(cambio) => cambiarCampo(campo.id, cambio)}
              alQuitar={() => quitarCampo(campo.id)}
              alCerrar={() => setElegido(null)}
            />
          ) : (
            <PropiedadesDeLaPlantilla
              borrador={actual}
              sedes={plantilla.sedes}
              anchoDelFondo={tamanoFondo.ancho}
              alCambiar={cambiar}
            />
          )}
        </aside>
      </div>
    </>
  )
}

function Archivo({
  ref,
  etiqueta,
  acepta,
  alElegir,
}: {
  ref: React.RefObject<HTMLInputElement | null>
  etiqueta: string
  acepta: string
  alElegir: (archivo: File) => void
}) {
  return (
    <input
      ref={ref}
      type="file"
      accept={acepta}
      className="hidden"
      aria-label={etiqueta}
      onChange={(e) => {
        const archivo = e.target.files?.[0]
        e.target.value = ''
        if (archivo) alElegir(archivo)
      }}
    />
  )
}

const FLECHAS: Record<string, [number, number]> = {
  ArrowLeft: [-1, 0],
  ArrowRight: [1, 0],
  ArrowUp: [0, -1],
  ArrowDown: [0, 1],
}

type Arrastre = { que: 'dato'; id: string; dx: number; dy: number } | { que: 'limite' }

/** La firma con cada dato encima, para elegirlo y arrastrarlo. Las medidas son en píxeles del fondo */
function Mesa({
  fondo,
  campos,
  cajas,
  alDibujar,
  datos,
  ubicaciones,
  limiteTexto,
  elegido,
  alElegir,
  alMover,
  alMoverLimite,
  alQuitar,
}: {
  fondo: HTMLImageElement
  campos: CampoFirma[]
  cajas: CajaCampo[]
  alDibujar: (cajas: CajaCampo[]) => void
  datos: DatosFirma | null
  ubicaciones: UbicacionFirma[]
  limiteTexto: number | null
  elegido: string | null
  alElegir: (id: string | null) => void
  alMover: (id: string, lugar: { x: number; y: number }) => void
  alMoverLimite: (x: number) => void
  alQuitar: (id: string) => void
}) {
  const lienzo = useRef<HTMLCanvasElement>(null)
  const mesa = useRef<HTMLDivElement>(null)
  const arrastre = useRef<Arrastre | null>(null)
  const [guias, setGuias] = useState<{ x: number | null; y: number | null }>({ x: null, y: null })
  const ancho = fondo.naturalWidth
  const alto = fondo.naturalHeight
  const enX = (x: number) => `${(x / ancho) * 100}%`
  const enY = (y: number) => `${(y / alto) * 100}%`

  /** Dónde está el puntero, y cuántos píxeles del fondo vale uno de la pantalla */
  const puntero = (e: PointerEvent) => {
    const caja = mesa.current!.getBoundingClientRect()
    const escala = ancho / caja.width
    return { x: (e.clientX - caja.left) * escala, y: (e.clientY - caja.top) * escala, escala }
  }
  const tomar = (e: PointerEvent, nuevo: Arrastre) => {
    arrastre.current = nuevo
    // El arrastre sigue aunque el puntero salga de la firma
    mesa.current!.setPointerCapture(e.pointerId)
  }
  const mover = (e: PointerEvent) => {
    const a = arrastre.current
    if (!a) return
    const p = puntero(e)
    if (a.que === 'limite') {
      alMoverLimite(Math.round(Math.max(1, Math.min(ancho, p.x))))
      return
    }
    const campo = campos.find((c) => c.id === a.id)
    if (!campo) return
    const x = Math.max(0, Math.min(ancho - 4, p.x - a.dx))
    const y = Math.max(0, Math.min(alto - 4, p.y - a.dy))
    const lugar = alinear(cajas, a.id, x, y, 8 * p.escala)
    // Encima de otro no se pone: se queda en el último lugar libre (si ya estaba encima, sí se deja sacar)
    if (
      chocaConOtro(cajas, a.id, lugar.x, lugar.y) &&
      !chocaConOtro(cajas, a.id, campo.x, campo.y)
    ) {
      return
    }
    setGuias({ x: lugar.guiaX, y: lugar.guiaY })
    const nuevo = { x: Math.round(lugar.x), y: Math.round(lugar.y) }
    if (nuevo.x !== campo.x || nuevo.y !== campo.y) alMover(a.id, nuevo)
  }
  const soltar = () => {
    arrastre.current = null
    setGuias({ x: null, y: null })
  }
  const teclado = (e: KeyboardEvent, campo: CampoFirma) => {
    if (e.key === 'Delete') {
      e.preventDefault()
      alQuitar(campo.id)
      return
    }
    const paso = FLECHAS[e.key]
    if (!paso) return
    e.preventDefault()
    const salto = e.shiftKey ? 10 : 1
    const x = Math.max(0, campo.x + paso[0] * salto)
    const y = Math.max(0, campo.y + paso[1] * salto)
    if (!chocaConOtro(cajas, campo.id, x, y) || chocaConOtro(cajas, campo.id, campo.x, campo.y)) {
      alMover(campo.id, { x, y })
    }
  }

  return (
    <div
      ref={mesa}
      className="relative shrink-0 touch-none overflow-hidden rounded-lg border bg-white select-none"
      onPointerMove={mover}
      onPointerUp={soltar}
      onPointerCancel={soltar}
      onPointerDown={(e) => {
        if (e.target === lienzo.current) alElegir(null)
      }}
    >
      <LienzoDeFirma
        ref={lienzo}
        fondo={fondo}
        campos={campos}
        datos={datos}
        ubicaciones={ubicaciones}
        limiteTexto={limiteTexto}
        titulo="Vista previa de la plantilla"
        alDibujar={alDibujar}
      />
      {cajas.map((caja) => {
        const campo = campos.find((c) => c.id === caja.id)
        if (!campo) return null
        return (
          <button
            key={caja.id}
            type="button"
            aria-label={nombreDelTipo(campo.tipo)}
            aria-pressed={elegido === caja.id}
            title={nombreDelTipo(campo.tipo)}
            className={cn(
              'absolute cursor-move rounded-sm outline-offset-2',
              elegido === caja.id
                ? 'outline-2 outline-sky-600'
                : 'outline-1 outline-sky-600/40 outline-dashed hover:outline-sky-600',
            )}
            style={{
              left: enX(caja.x),
              top: enY(caja.y),
              width: enX(caja.ancho),
              height: enY(caja.alto),
            }}
            onFocus={() => alElegir(caja.id)}
            onKeyDown={(e) => teclado(e, campo)}
            onPointerDown={(e) => {
              alElegir(caja.id)
              const p = puntero(e)
              tomar(e, { que: 'dato', id: caja.id, dx: p.x - campo.x, dy: p.y - campo.y })
            }}
          />
        )
      })}
      {guias.x !== null && (
        <span
          className="pointer-events-none absolute inset-y-0 w-px bg-pink-600"
          style={{ left: enX(guias.x) }}
        />
      )}
      {guias.y !== null && (
        <span
          className="pointer-events-none absolute inset-x-0 h-px bg-pink-600"
          style={{ top: enY(guias.y) }}
        />
      )}
      {limiteTexto !== null && (
        <span
          title="Hasta aquí llegan los textos: arrástralo"
          className="absolute inset-y-0 w-3 -translate-x-1/2 cursor-ew-resize border-l-2 border-dashed border-amber-600"
          style={{ left: `calc(${enX(limiteTexto)} + 0.375rem)` }}
          onPointerDown={(e) => tomar(e, { que: 'limite' })}
        />
      )}
    </div>
  )
}

/** Un número que puede quedar vacío mientras se escribe */
function Numero({
  id,
  valor,
  alCambiar,
  min = 0,
  paso = 1,
  ejemplo,
}: {
  id: string
  valor: number | null | undefined
  /** Null si se dejó vacío */
  alCambiar: (valor: number | null) => void
  min?: number
  paso?: number
  ejemplo?: string
}) {
  const [texto, setTexto] = useState<string | null>(null)
  return (
    <Input
      id={id}
      type="number"
      className="h-8"
      min={min}
      step={paso}
      placeholder={ejemplo}
      value={texto ?? valor ?? ''}
      onChange={(e) => {
        setTexto(e.target.value)
        const numero = e.target.value === '' ? null : Number(e.target.value)
        if (numero === null || (Number.isFinite(numero) && numero >= min)) alCambiar(numero)
      }}
      onBlur={() => setTexto(null)}
    />
  )
}

function Marcar({
  etiqueta,
  marcado,
  disabled,
  alCambiar,
}: {
  etiqueta: string
  marcado: boolean
  disabled?: boolean
  alCambiar: (marcado: boolean) => void
}) {
  return (
    <label className={cn('flex items-center gap-2 text-sm', disabled && 'opacity-50')}>
      <input
        type="checkbox"
        className="size-4 shrink-0 accent-primary"
        checked={marcado}
        disabled={disabled}
        onChange={(e) => alCambiar(e.target.checked)}
      />
      {etiqueta}
    </label>
  )
}

const Color = ({
  id,
  valor,
  alCambiar,
}: {
  id: string
  valor: string
  alCambiar: (color: string) => void
}) => (
  <input
    id={id}
    type="color"
    className="h-8 w-full cursor-pointer rounded-md border bg-background p-1"
    value={valor}
    onChange={(e) => alCambiar(e.target.value.toUpperCase())}
  />
)

function PropiedadesDelDato({
  campo: c,
  plantilla,
  alCambiar,
  alQuitar,
  alCerrar,
}: {
  campo: CampoFirma
  plantilla: PlantillaFirma
  alCambiar: (cambio: Partial<CampoFirma>) => void
  alQuitar: () => void
  alCerrar: () => void
}) {
  const conTexto = c.tipo !== 'icono'
  return (
    <div className="flex flex-col gap-4">
      <div className="flex items-center gap-1">
        <h3 className="flex-1 text-sm font-medium">{nombreDelTipo(c.tipo)}</h3>
        <Button
          variant="ghost"
          size="icon"
          className="size-8 text-destructive"
          aria-label="Quitar este dato"
          title="Quitar"
          onClick={alQuitar}
        >
          <Trash2 aria-hidden />
        </Button>
        <Button
          variant="ghost"
          size="icon"
          className="size-8"
          aria-label="Volver a la plantilla"
          title="Volver a la plantilla"
          onClick={alCerrar}
        >
          <X aria-hidden />
        </Button>
      </div>
      <Campo etiqueta="Muestra" htmlFor="dato-tipo">
        <Seleccion
          id="dato-tipo"
          valor={c.tipo}
          alCambiar={(tipo) =>
            alCambiar({
              tipo: tipo as TipoCampo,
              ...(tipo === 'texto' && { texto: c.texto || 'Texto' }),
              ...(tipo === 'icono' && { icono: c.icono ?? 'linkedin' }),
            })
          }
          opciones={TIPOS_CAMPO.map((t) => ({ valor: t.tipo, titulo: t.nombre }))}
        />
      </Campo>
      {c.tipo === 'texto' && (
        <Campo etiqueta="Texto" htmlFor="dato-texto">
          <Textarea
            id="dato-texto"
            rows={2}
            maxLength={300}
            value={c.texto ?? ''}
            onChange={(e) => alCambiar({ texto: e.target.value })}
          />
        </Campo>
      )}
      {conTexto && (
        <Campo etiqueta="Letra" htmlFor="dato-letra">
          <Seleccion
            id="dato-letra"
            valor={String(c.fuenteId ?? '')}
            alCambiar={(id) => alCambiar({ fuenteId: id ? Number(id) : null })}
            opciones={[
              { valor: '', titulo: 'Arial' },
              ...plantilla.fuentes.map((f) => ({ valor: String(f.id), titulo: f.nombre })),
            ]}
          />
        </Campo>
      )}
      <div className="grid grid-cols-2 gap-3">
        <Campo etiqueta="Tamaño (px)" htmlFor="dato-tamano">
          <Numero
            id="dato-tamano"
            min={4}
            valor={c.tamano}
            alCambiar={(tamano) => tamano && alCambiar({ tamano })}
          />
        </Campo>
        {conTexto && (
          <Campo etiqueta="Color" htmlFor="dato-color">
            <Color id="dato-color" valor={c.color} alCambiar={(color) => alCambiar({ color })} />
          </Campo>
        )}
        <Campo etiqueta="Desde la izquierda" htmlFor="dato-x">
          <Numero id="dato-x" valor={c.x} alCambiar={(x) => x !== null && alCambiar({ x })} />
        </Campo>
        <Campo etiqueta="Desde arriba" htmlFor="dato-y">
          <Numero id="dato-y" valor={c.y} alCambiar={(y) => y !== null && alCambiar({ y })} />
        </Campo>
      </div>
      {conTexto && (
        <>
          {c.tipo !== 'correo' && c.tipo !== 'celular' && (
            <Campo etiqueta="Mayúsculas" htmlFor="dato-formato">
              <Seleccion
                id="dato-formato"
                valor={c.formato ?? 'tal-cual'}
                alCambiar={(formato) => alCambiar({ formato: formato as FormatoTexto })}
                opciones={[
                  { valor: 'tal-cual', titulo: 'Como está escrito' },
                  { valor: 'titulo', titulo: 'Primera Letra de Cada Palabra' },
                  { valor: 'mayusculas', titulo: 'TODO EN MAYÚSCULAS' },
                ]}
              />
            </Campo>
          )}
          <div className="grid grid-cols-2 gap-2">
            <Marcar
              etiqueta="Negrita"
              marcado={!!c.negrita}
              alCambiar={(negrita) => alCambiar({ negrita })}
            />
            <Marcar
              etiqueta="Subrayado"
              marcado={!!c.subrayado}
              alCambiar={(subrayado) => alCambiar({ subrayado })}
            />
            {c.tipo === 'nombre' && (
              <>
                <Marcar
                  etiqueta="Solo primer nombre"
                  marcado={!!c.soloPrimerNombre}
                  alCambiar={(soloPrimerNombre) => alCambiar({ soloPrimerNombre })}
                />
                <Marcar
                  etiqueta="Solo primer apellido"
                  marcado={!!c.soloPrimerApellido}
                  alCambiar={(soloPrimerApellido) => alCambiar({ soloPrimerApellido })}
                />
              </>
            )}
            <Marcar
              etiqueta="Resaltado"
              marcado={!!c.fondo}
              alCambiar={(si) => alCambiar({ fondo: si ? '#FBD9DC' : null })}
            />
            {c.fondo && (
              <Color
                id="dato-resaltado"
                valor={c.fondo}
                alCambiar={(color) => alCambiar({ fondo: color })}
              />
            )}
          </div>
          <div className="grid grid-cols-2 gap-3">
            <Campo etiqueta="Ancho máximo" htmlFor="dato-ancho" ayuda="Si no entra, se achica.">
              <Numero
                id="dato-ancho"
                min={1}
                ejemplo="Sin límite"
                valor={c.anchoMaximo}
                alCambiar={(anchoMaximo) => alCambiar({ anchoMaximo })}
              />
            </Campo>
            <Campo etiqueta="Entre líneas" htmlFor="dato-lineas">
              <Numero
                id="dato-lineas"
                min={0.5}
                paso={0.05}
                ejemplo="1.25"
                valor={c.interlineado}
                alCambiar={(interlineado) => alCambiar({ interlineado })}
              />
            </Campo>
          </div>
        </>
      )}
      <div className="grid grid-cols-2 gap-3">
        <Campo etiqueta="Ícono" htmlFor="dato-icono">
          <Seleccion
            id="dato-icono"
            valor={c.icono ?? ''}
            alCambiar={(icono) => alCambiar({ icono: (icono || null) as IconoFirma | null })}
            opciones={[
              ...(conTexto ? [{ valor: '', titulo: 'Ninguno' }] : []),
              ...ICONOS_FIRMA.map((i) => ({ valor: i.id, titulo: i.nombre })),
            ]}
          />
        </Campo>
        {c.icono && (
          <Campo etiqueta="Color del ícono" htmlFor="dato-icono-color">
            <Color
              id="dato-icono-color"
              valor={c.iconoColor || c.color}
              alCambiar={(iconoColor) => alCambiar({ iconoColor })}
            />
          </Campo>
        )}
      </div>
    </div>
  )
}

function PropiedadesDeLaPlantilla({
  borrador: b,
  sedes,
  anchoDelFondo,
  alCambiar,
}: {
  borrador: Borrador
  sedes: { id: number; nombre: string }[]
  anchoDelFondo: number
  alCambiar: CambiarBorrador
}) {
  const cambiarUbicacion = (id: string, cambio: Partial<UbicacionFirma>) =>
    alCambiar((p) => ({
      ubicaciones: p.ubicaciones.map((u) => (u.id === id ? { ...u, ...cambio } : u)),
    }))
  return (
    <>
      <p className="text-sm text-pretty text-muted-foreground">
        Elige un dato en la firma para cambiar su letra, su color o su ícono.
      </p>
      <Campo
        etiqueta="Ancho en el correo (px)"
        htmlFor="plantilla-ancho"
        ayuda="Con este ancho se copia y se descarga; por ejemplo, 540."
      >
        <Numero
          id="plantilla-ancho"
          min={1}
          ejemplo={`${anchoDelFondo}, el del fondo`}
          valor={b.anchoFinal}
          alCambiar={(anchoFinal) => alCambiar(() => ({ anchoFinal }))}
        />
      </Campo>
      <div>
        <Marcar
          etiqueta="Límite para los textos"
          marcado={b.limiteTexto !== null}
          alCambiar={(si) =>
            alCambiar(() => ({ limiteTexto: si ? Math.round(anchoDelFondo * 0.66) : null }))
          }
        />
        <p className="mt-1 pl-6 text-xs text-pretty text-muted-foreground">
          Lo que pase de la línea naranja se achica. Arrástrala a su lugar.
        </p>
      </div>

      <section aria-label="Direcciones por sede" className="flex flex-col gap-3">
        <div className="flex items-center gap-2">
          <h3 className="flex-1 text-sm font-medium">Direcciones por sede</h3>
          <Button
            variant="outline"
            size="sm"
            onClick={() =>
              alCambiar((p) => ({
                ubicaciones: [
                  ...p.ubicaciones,
                  {
                    id: crypto.randomUUID(),
                    direccion: '',
                    telefono: '',
                    web: '',
                    sedeIds: [],
                  },
                ],
              }))
            }
          >
            <Plus aria-hidden />
            Dirección
          </Button>
        </div>
        <p className="text-xs text-pretty text-muted-foreground">
          Cada persona recibe la dirección, el teléfono y la web de su sede.
        </p>
        {b.ubicaciones.map((u, i) => (
          <fieldset key={u.id} className="flex flex-col gap-2 rounded-lg border p-3">
            <legend className="sr-only">Dirección {i + 1}</legend>
            <Textarea
              aria-label="Dirección"
              placeholder={'Dirección\nCiudad, País'}
              rows={2}
              maxLength={300}
              value={u.direccion ?? ''}
              onChange={(e) => cambiarUbicacion(u.id, { direccion: e.target.value })}
            />
            <div className="grid grid-cols-2 gap-2">
              <Input
                aria-label="Teléfono"
                placeholder="Teléfono"
                className="h-8"
                maxLength={100}
                value={u.telefono ?? ''}
                onChange={(e) => cambiarUbicacion(u.id, { telefono: e.target.value })}
              />
              <Input
                aria-label="Web"
                placeholder="Web"
                className="h-8"
                maxLength={150}
                value={u.web ?? ''}
                onChange={(e) => cambiarUbicacion(u.id, { web: e.target.value })}
              />
            </div>
            <details>
              <summary className="cursor-pointer text-xs text-muted-foreground">
                {u.sedeIds.length === 0
                  ? 'Elige sus sedes'
                  : sedes
                      .filter((s) => u.sedeIds.includes(s.id))
                      .map((s) => s.nombre)
                      .join(', ')}
              </summary>
              <div className="mt-2 flex max-h-48 flex-col gap-1.5 overflow-y-auto">
                {sedes.map((s) => (
                  <Marcar
                    key={s.id}
                    etiqueta={s.nombre}
                    marcado={u.sedeIds.includes(s.id)}
                    // Cada sede va en una sola dirección
                    disabled={b.ubicaciones.some(
                      (otra) => otra.id !== u.id && otra.sedeIds.includes(s.id),
                    )}
                    alCambiar={(si) =>
                      cambiarUbicacion(u.id, {
                        sedeIds: si ? [...u.sedeIds, s.id] : u.sedeIds.filter((id) => id !== s.id),
                      })
                    }
                  />
                ))}
              </div>
            </details>
            <Button
              variant="ghost"
              size="sm"
              className="self-start text-destructive"
              onClick={() =>
                alCambiar((p) => ({ ubicaciones: p.ubicaciones.filter((x) => x.id !== u.id) }))
              }
            >
              <Trash2 aria-hidden />
              Quitar
            </Button>
          </fieldset>
        ))}
      </section>
    </>
  )
}
