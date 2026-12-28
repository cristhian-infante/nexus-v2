import { useEffect, useRef, useState } from 'react'
import { useQuery, useQueryClient } from '@tanstack/react-query'
import {
  Archive,
  ArchiveRestore,
  CircleCheck,
  Circle,
  Copy,
  EllipsisVertical,
  History,
  Pencil,
  Plus,
  Redo2,
  RotateCcw,
  SlidersHorizontal,
  Trash2,
  Undo2,
} from 'lucide-react'
import { toast } from 'sonner'
import { Button } from '@/components/ui/button'
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog'
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from '@/components/ui/dropdown-menu'
import { SheetDescription, SheetHeader, SheetTitle } from '@/components/ui/sheet'
import { Skeleton } from '@/components/ui/skeleton'
import { useConfirmar } from '@/compartido/confirmar'
import { useGuardar } from '@/compartido/guardar'
import { PanelLateral } from '@/compartido/panel'
import { Encabezado } from '@/diseno/encabezado'
import { api, ErrorApi } from '@/nucleo/api'
import { FormatoEnExcel } from './excel'
import { avanzar, deshacer, iniciar, rehacer, type Historial } from './historial'
import { Hoja } from './hoja'
import { ENCABEZADO, HojaEditable, type AlCambiar, type Arrastre } from './hoja-editable'
import {
  API_FORMATOS,
  EQUIPOS,
  borradorDe,
  datosDe,
  iguales,
  nombreDelBloque,
  paraEnviar,
  porCompletar,
  requisitos,
  type Bloque,
  type Borrador,
  type DetalleDeFormato,
  type Proceso,
  type RevisionDeExcel,
} from './modelo'
import { CambiarNombre } from './nuevo'
import { Botones, OpcionesDelBloque, OpcionesDelEncabezado, Paleta } from './panel-del-bloque'
import { PublicarVersion, type DatosDePublicacion } from './publicar'
import { insertarDato } from './texto'
import { Versiones } from './versiones'

interface Props {
  clave: string
  ancha: boolean
  historial?: Historial<Borrador>
  alCambiar: (
    clave: string,
    cambio: ((previo?: Historial<Borrador>) => Historial<Borrador>) | null,
  ) => void
  alMarcar: (clave: string, pendiente: boolean) => void
  alDuplicar: (formato: DetalleDeFormato) => void
  alEliminar: () => void
  /** El botón de crear otro: va en la franja, con los de este formato */
  nuevo: React.ReactNode
}

export function EditorDelFormato(props: Props) {
  const { clave, historial, nuevo } = props
  const { data: formato, error } = useQuery({
    queryKey: ['formato', clave],
    queryFn: () => api.get<DetalleDeFormato>(`${API_FORMATOS}/${clave}`),
    // Mientras se edita no se cambia por debajo: si alguien publicó otra, el servidor lo dice al publicar
    enabled: (consulta) => !historial || !consulta.state.data,
  })

  if (formato?.excel) return <EditorDelExcel formato={formato} ancha={props.ancha} nuevo={nuevo} />
  if (formato?.proceso)
    return <EditorPorBloques {...props} formato={formato} proceso={formato.proceso} />
  return (
    <>
      <Encabezado titulo="Formatos">{nuevo}</Encabezado>
      {error ? (
        <p role="alert">{ErrorApi.desde(error).message}</p>
      ) : (
        <Skeleton className="h-96 rounded-xl" />
      )}
    </>
  )
}

/** Vacaciones: lo manda RR.HH. en Excel, no se arma aquí */
function EditorDelExcel({
  formato,
  ancha,
  nuevo,
}: {
  formato: DetalleDeFormato
  ancha: boolean
  nuevo: React.ReactNode
}) {
  const [revision, setRevision] = useState<RevisionDeExcel | null>(null)
  return (
    <div className="grid min-h-0 gap-3 lg:grid-cols-[minmax(20rem,1fr)_minmax(0,1.4fr)]">
      <Encabezado titulo="Formatos">{nuevo}</Encabezado>
      <section className="min-h-0 overflow-y-auto rounded-xl border bg-card">
        <FormatoEnExcel formato={formato} revision={revision} alRevisar={setRevision} />
      </section>
      <section
        aria-label="Así saldrá el documento"
        className={ancha ? 'min-h-0 overflow-y-auto rounded-xl border bg-muted/60' : undefined}
      >
        <VistaPrevia
          formato={formato}
          borrador={borradorDe(formato)}
          excel={revision?.html}
          pie={
            revision?.html
              ? 'Así queda el Excel que subiste, con datos de ejemplo.'
              : 'El Excel que se usa hoy, con datos de ejemplo.'
          }
        />
      </section>
    </div>
  )
}

const enTexto = (e: EventTarget) =>
  e instanceof HTMLElement && !!e.closest('input, textarea, [contenteditable="true"]')

function EditorPorBloques({
  clave,
  formato,
  proceso,
  ancha,
  historial,
  alCambiar: ponerHistorial,
  alMarcar,
  alDuplicar,
  alEliminar,
  nuevo,
}: Props & { formato: DetalleDeFormato; proceso: Proceso }) {
  const cliente = useQueryClient()
  const { guardando, errores, setErrores, guardar } = useGuardar('formatos')
  const [confirmar, dialogo] = useConfirmar()
  const [modo, setModo] = useState('editar')
  const [elegido, setElegido] = useState<number | null>(null)
  const [hojas, setHojas] = useState(1)
  const [aviso, setAviso] = useState<string | null>(null)
  const [abierto, setAbierto] = useState<'publicar' | 'nombre' | 'versiones' | 'panel' | null>(null)
  const arrastreRef = useRef<Arrastre | null>(null)
  const mesa = useRef<HTMLDivElement>(null)
  const cursor = useRef<Range | null>(null)

  const guardado = borradorDe(formato)
  const borrador = historial?.presente ?? guardado
  const bloques = borrador.contenido.bloques
  const sinGuardar = !iguales(borrador, guardado)
  const porPublicar =
    formato.estado === 'BORRADOR' ||
    !iguales(borrador, { ...formato, contenido: formato.contenido })
  const bloque = elegido !== null && elegido >= 0 ? bloques[elegido] : undefined
  const nombres = datosDe(proceso)

  useEffect(() => alMarcar(clave, sinGuardar), [clave, sinGuardar, alMarcar])

  // Al elegir un dato en el panel, el cursor ya no está en el texto: se recuerda dónde quedó
  useEffect(() => {
    const recordar = () => {
      const seleccion = window.getSelection()
      if (seleccion?.rangeCount && mesa.current?.contains(seleccion.anchorNode))
        cursor.current = seleccion.getRangeAt(0).cloneRange()
    }
    document.addEventListener('selectionchange', recordar)
    return () => document.removeEventListener('selectionchange', recordar)
  }, [])

  const cambiar: AlCambiar = (cambio, donde) => {
    setAviso(null)
    ponerHistorial(clave, (previo) => {
      const h = previo ?? iniciar(guardado)
      return avanzar(h, { ...h.presente, ...cambio }, donde)
    })
  }
  const ponerBloques = (nuevos: Bloque[], donde?: string) =>
    cambiar({ contenido: { ...borrador.contenido, bloques: nuevos } }, donde)
  const cambiarBloque = (cambio: Partial<Bloque>, donde?: string) =>
    ponerBloques(
      bloques.map((b, i) => (i === elegido ? { ...b, ...cambio } : b)),
      donde && `${elegido}.${donde}`,
    )
  /** Después del elegido o, si no hay, antes de las firmas del final */
  const agregar = (b: Bloque) => {
    const donde =
      elegido !== null
        ? elegido + 1
        : bloques.at(-1)?.tipo === 'firmas'
          ? bloques.length - 1
          : bloques.length
    ponerBloques(bloques.toSpliced(donde, 0, b))
    setElegido(donde)
    setAbierto(null)
  }
  const quitar = () => {
    if (!bloque || elegido === null) return
    ponerBloques(bloques.toSpliced(elegido, 1))
    setElegido(null)
  }
  const volver = (paso: typeof deshacer<Borrador>) => {
    if (!historial) return
    setElegido(null)
    setAviso(null)
    ponerHistorial(clave, (previo) => paso(previo ?? iniciar(guardado)))
  }

  const cajaDelParrafo = () =>
    mesa.current?.querySelector<HTMLElement>('[data-elegido] [data-con-datos]')
  const insertar = (dato: string) => {
    const caja = cajaDelParrafo()
    if (caja) insertarDato(caja, dato, nombres, cursor.current)
    setAbierto(null)
  }
  const negrita = () => {
    if (!cajaDelParrafo()?.contains(document.activeElement)) return
    document.execCommand('styleWithCSS', false, 'false')
    document.execCommand('bold')
  }

  // ── Lo que se hace con el formato ──────────────────────────────────────────

  const recibir = (f: DetalleDeFormato) => cliente.setQueryData(['formato', clave], f)
  const ruta = `${API_FORMATOS}/${clave}`

  const guardarBorrador = async () => {
    const r = await guardar(
      () =>
        api.put<DetalleDeFormato>(`${ruta}/borrador`, {
          desde: formato.borrador?.desde ?? formato.versionId,
          ...paraEnviar(borrador),
        }),
      'Borrador guardado. Aún se usa lo publicado.',
    )
    if (r) recibir(r.respuesta)
  }

  const pedirPublicar = () => {
    setErrores({})
    const pendiente = porCompletar(borrador.contenido)
    const faltan = requisitos(proceso, borrador.contenido).filter((r) => !r.listo)
    if (!borrador.titulo.trim() || (formato.codigoObligatorio && !borrador.codigo.trim())) {
      setModo('editar')
      setElegido(ENCABEZADO)
      setAviso(borrador.titulo.trim() ? 'Escribe el código.' : 'Escribe el título.')
    } else if (pendiente) {
      setModo('editar')
      setElegido(pendiente.indice)
      setAviso(pendiente.motivo)
    } else if (faltan.length) {
      setModo('editar')
      setElegido(null)
      setAviso(`A la hoja le falta: ${faltan.map((f) => f.nombre).join(', ')}.`)
    } else setAbierto('publicar')
  }

  const publicar = async ({ version, aprobacion, nota }: DatosDePublicacion) => {
    const r = await guardar(
      () =>
        api.post<DetalleDeFormato>(`${ruta}/versiones`, {
          ...paraEnviar(borrador),
          desde: formato.borrador?.desde ?? formato.versionId,
          version: version.trim(),
          aprobacion,
          nota: nota.trim(),
        }),
      (d) => `Versión ${d.version} publicada`,
    )
    if (!r) return
    recibir(r.respuesta)
    ponerHistorial(clave, null)
    setElegido(null)
    setAbierto(null)
    // El que se usaba quedó archivado
    void cliente.invalidateQueries({ queryKey: ['formato'] })
  }

  const descartar = async () => {
    const si = await confirmar({
      titulo: 'Descartar los cambios',
      mensaje: `${formato.nombre} vuelve a como está publicado.`,
      textoConfirmar: 'Descartar',
      peligroso: true,
    })
    if (!si) return
    const r = await guardar(
      // Se vuelve a pedir: si otra persona publicó mientras tanto, se parte de esa versión
      () =>
        formato.borrador
          ? api.delete<DetalleDeFormato>(`${ruta}/borrador`)
          : api.get<DetalleDeFormato>(ruta),
      'Cambios descartados',
    )
    if (!r) return
    recibir(r.respuesta)
    ponerHistorial(clave, null)
    setElegido(null)
    setAviso(null)
  }

  const cambiarUso = async (accion: 'archivar' | 'usar') => {
    if (accion === 'archivar') {
      if (!formato.archivable) {
        toast.info(
          'Publica primero el formato que lo va a reemplazar: este se archiva solo en ese momento.',
        )
        return
      }
      const si = await confirmar({
        titulo: `Archivar ${formato.nombre}`,
        mensaje:
          'Esos equipos vuelven al formato de siempre. Los documentos ya hechos no cambian y puedes volver a usarlo cuando quieras.',
        textoConfirmar: 'Archivar',
      })
      if (!si) return
    } else {
      const si = await confirmar({
        titulo: `Volver a usar ${formato.nombre}`,
        mensaje: formato.reemplaza
          ? `Reemplaza a ${formato.reemplaza}, que queda archivado.`
          : 'Vale para los documentos que se creen desde ahora.',
        textoConfirmar: 'Volver a usar',
      })
      if (!si) return
    }
    const r = await guardar(
      () => api.post<DetalleDeFormato>(`${ruta}/${accion}`),
      accion === 'archivar' ? 'Formato archivado' : 'El formato está en uso otra vez',
    )
    if (r) {
      recibir(r.respuesta)
      void cliente.invalidateQueries({ queryKey: ['formato'] })
    }
  }

  const eliminar = async () => {
    const si = await confirmar({
      titulo: `Eliminar ${formato.nombre}`,
      mensaje: 'Nunca se publicó, así que no hay documentos hechos con él. No se puede deshacer.',
      textoConfirmar: 'Eliminar',
      peligroso: true,
    })
    if (!si) return
    if (await guardar(() => api.delete(ruta), 'Borrador eliminado')) {
      ponerHistorial(clave, null)
      alMarcar(clave, false)
      alEliminar()
    }
  }

  const problema = aviso ?? (abierto === 'publicar' ? null : Object.values(errores)[0])
  const porDescartar = formato.estado === 'BORRADOR' ? sinGuardar : porPublicar || sinGuardar

  const panel = bloque ? (
    <OpcionesDelBloque
      proceso={proceso}
      bloque={bloque}
      alCambiar={cambiarBloque}
      alInsertar={insertar}
      alPonerNegrita={negrita}
    />
  ) : elegido === ENCABEZADO ? (
    <OpcionesDelEncabezado formato={formato} borrador={borrador} alCambiar={cambiar} />
  ) : (
    <Paleta proceso={proceso} arrastreRef={arrastreRef} alAgregar={agregar} />
  )
  const tituloDelPanel = bloque
    ? nombreDelBloque(proceso, bloque)
    : elegido === ENCABEZADO
      ? 'Encabezado'
      : 'Agregar a la hoja'

  return (
    <>
      <Encabezado titulo="Formatos">
        {nuevo}
        {sinGuardar && (
          <Button variant="outline" disabled={guardando} onClick={() => void guardarBorrador()}>
            Guardar borrador
          </Button>
        )}
        <Button disabled={!porPublicar || guardando} onClick={pedirPublicar}>
          Publicar versión
        </Button>
      </Encabezado>

      <div
        className="flex min-h-0 min-w-0 flex-col rounded-xl border bg-card"
        onKeyDown={(e) => {
          const tecla = e.key.toLowerCase()
          if ((e.ctrlKey || e.metaKey) && (tecla === 'z' || tecla === 'y')) {
            e.preventDefault()
            volver(tecla === 'y' || e.shiftKey ? rehacer : deshacer)
          } else if (
            e.key === 'Delete' &&
            !enTexto(e.target) &&
            mesa.current?.contains(e.target as Node)
          )
            quitar()
          else if (e.key === 'Escape' && !e.defaultPrevented) setElegido(null)
        }}
      >
        <div className="flex flex-wrap items-center gap-2 border-b px-3 py-2">
          <div className="min-w-40 flex-1">
            <h2 className="font-medium">{formato.nombre}</h2>
            <p className="text-xs text-pretty text-muted-foreground">
              {proceso.nombre}. {EQUIPOS[formato.equipos]}.
            </p>
          </div>
          <Botones
            nombre="Cómo verlo"
            valor={modo}
            alElegir={setModo}
            opciones={[
              { valor: 'editar', titulo: 'Editar' },
              ...(formato.equipos === 'MOVIL'
                ? []
                : [{ valor: 'laptop', titulo: ancha ? 'Ver con laptop' : 'Laptop' }]),
              ...(formato.equipos === 'MOVIL' || formato.equipos === 'TODOS'
                ? [{ valor: 'celular', titulo: ancha ? 'Ver con celular' : 'Celular' }]
                : []),
            ]}
          />
          <div className="flex">
            <Button
              size="icon"
              variant="ghost"
              aria-label="Deshacer"
              title="Deshacer (Ctrl+Z)"
              disabled={!historial?.pasado.length}
              onClick={() => volver(deshacer)}
            >
              <Undo2 aria-hidden />
            </Button>
            <Button
              size="icon"
              variant="ghost"
              aria-label="Rehacer"
              title="Rehacer (Ctrl+Y)"
              disabled={!historial?.futuro.length}
              onClick={() => volver(rehacer)}
            >
              <Redo2 aria-hidden />
            </Button>
            <DropdownMenu>
              <DropdownMenuTrigger asChild>
                <Button size="icon" variant="ghost" aria-label="Más opciones del formato">
                  <EllipsisVertical aria-hidden />
                </Button>
              </DropdownMenuTrigger>
              <DropdownMenuContent align="end" className="w-56">
                {formato.versiones.length > 0 && (
                  <DropdownMenuItem onSelect={() => setAbierto('versiones')}>
                    <History aria-hidden />
                    Versiones
                  </DropdownMenuItem>
                )}
                <DropdownMenuItem onSelect={() => alDuplicar(formato)}>
                  <Copy aria-hidden />
                  Duplicar
                </DropdownMenuItem>
                {formato.propio && (
                  <DropdownMenuItem onSelect={() => setAbierto('nombre')}>
                    <Pencil aria-hidden />
                    Cambiar nombre
                  </DropdownMenuItem>
                )}
                {porDescartar && (
                  <DropdownMenuItem onSelect={() => void descartar()}>
                    <RotateCcw aria-hidden />
                    Descartar los cambios
                  </DropdownMenuItem>
                )}
                {(formato.propio || formato.estado === 'ARCHIVADO') && <DropdownMenuSeparator />}
                {formato.estado === 'ARCHIVADO' ? (
                  <DropdownMenuItem onSelect={() => void cambiarUso('usar')}>
                    <ArchiveRestore aria-hidden />
                    Volver a usar
                  </DropdownMenuItem>
                ) : !formato.propio ? null : formato.estado === 'BORRADOR' ? (
                  <DropdownMenuItem variant="destructive" onSelect={() => void eliminar()}>
                    <Trash2 aria-hidden />
                    Eliminar borrador
                  </DropdownMenuItem>
                ) : (
                  <DropdownMenuItem onSelect={() => void cambiarUso('archivar')}>
                    <Archive aria-hidden />
                    Archivar
                  </DropdownMenuItem>
                )}
              </DropdownMenuContent>
            </DropdownMenu>
          </div>
        </div>

        {problema && (
          <p
            role="alert"
            className="border-b bg-destructive/10 px-4 py-2 text-sm text-pretty text-destructive"
          >
            {problema}
          </p>
        )}

        {modo === 'editar' ? (
          <div className="grid min-h-0 flex-1 lg:grid-cols-[minmax(0,1fr)_18rem] xl:grid-cols-[minmax(0,1fr)_20rem]">
            <div
              ref={mesa}
              tabIndex={-1}
              className="min-h-0 overflow-y-auto bg-muted/60 px-2 pt-12 pb-8 outline-none sm:px-6 lg:pt-12"
              onClick={(e) => e.target === e.currentTarget && setElegido(null)}
            >
              <HojaEditable
                formato={formato}
                proceso={proceso}
                borrador={borrador}
                elegido={elegido}
                arrastreRef={arrastreRef}
                alElegir={setElegido}
                alCambiar={cambiar}
                alMedir={setHojas}
              />
            </div>
            {ancha ? (
              <aside
                aria-label={tituloDelPanel}
                className="flex min-h-0 flex-col overflow-y-auto border-l"
              >
                <div className="flex flex-1 flex-col gap-4 p-4">
                  <div className="flex items-center justify-between gap-2">
                    <h3 className="font-medium">{tituloDelPanel}</h3>
                    {elegido !== null && (
                      <Button size="sm" variant="ghost" onClick={() => setElegido(null)}>
                        <Plus aria-hidden />
                        Otro bloque
                      </Button>
                    )}
                  </div>
                  {panel}
                </div>
                <Requisitos proceso={proceso} borrador={borrador} hojas={hojas} />
              </aside>
            ) : (
              <>
                <Requisitos proceso={proceso} borrador={borrador} hojas={hojas} />
                <div className="sticky bottom-[calc(5.25rem+env(safe-area-inset-bottom))] z-10 flex gap-2 rounded-xl border bg-card p-3 md:bottom-4">
                  <Button
                    variant="outline"
                    className="flex-1"
                    onClick={() => {
                      setElegido(null)
                      setAbierto('panel')
                    }}
                  >
                    <Plus aria-hidden />
                    Agregar
                  </Button>
                  {elegido !== null && (
                    <Button className="min-w-0 flex-1" onClick={() => setAbierto('panel')}>
                      <SlidersHorizontal aria-hidden />
                      <span className="truncate">{tituloDelPanel}</span>
                    </Button>
                  )}
                </div>
                <PanelLateral abierto={abierto === 'panel'} alCerrar={() => setAbierto(null)}>
                  <SheetHeader className="border-b pr-14">
                    <SheetTitle>{tituloDelPanel}</SheetTitle>
                    <SheetDescription className="sr-only">{formato.nombre}</SheetDescription>
                  </SheetHeader>
                  <div className="flex flex-1 flex-col gap-4 overflow-y-auto p-4">{panel}</div>
                </PanelLateral>
              </>
            )}
          </div>
        ) : (
          <div className="min-h-0 flex-1 overflow-y-auto bg-muted/60">
            <VistaPrevia
              formato={formato}
              borrador={borrador}
              celular={modo === 'celular'}
              pie="Así sale el documento, con datos de ejemplo."
            />
          </div>
        )}
      </div>

      {abierto === 'publicar' && (
        <PublicarVersion
          nombre={formato.nombre}
          versionActual={formato.versiones.length ? formato.version : ''}
          aviso={
            formato.reemplaza
              ? `Reemplaza a ${formato.reemplaza}, que queda archivado.`
              : formato.equipos !== 'TODOS'
                ? `${EQUIPOS[formato.equipos]}: los demás equipos siguen con el formato de siempre.`
                : undefined
          }
          guardando={guardando}
          errores={errores}
          alPublicar={(d) => void publicar(d)}
          alCerrar={() => {
            setErrores({})
            setAbierto(null)
          }}
        />
      )}
      {abierto === 'nombre' && (
        <CambiarNombre
          formato={formato}
          alCambiar={(f) => {
            recibir(f)
            setAbierto(null)
          }}
          alCerrar={() => setAbierto(null)}
        />
      )}
      <Dialog open={abierto === 'versiones'} onOpenChange={(a) => !a && setAbierto(null)}>
        <DialogContent className="flex max-h-[85dvh] flex-col sm:max-w-xl">
          <DialogHeader>
            <DialogTitle>Versiones</DialogTitle>
            <DialogDescription>{formato.nombre}</DialogDescription>
          </DialogHeader>
          <div className="min-h-0 overflow-y-auto">
            <Versiones formato={formato} />
          </div>
        </DialogContent>
      </Dialog>
      {dialogo}
    </>
  )
}

/** Lo que no puede faltar para publicar, y cuántas hojas ocupa */
function Requisitos({
  proceso,
  borrador,
  hojas,
}: {
  proceso: Proceso
  borrador: Borrador
  hojas: number
}) {
  return (
    <section aria-label="Este formato debe llevar" className="border-t p-4 text-sm">
      <h3 className="pb-2 font-medium">Este formato debe llevar</h3>
      <ul className="flex flex-col gap-1.5">
        {requisitos(proceso, borrador.contenido).map((r) => (
          <li key={r.nombre} className="flex items-start gap-2">
            {r.listo ? (
              <CircleCheck
                className="mt-0.5 size-4 shrink-0 text-emerald-600 dark:text-emerald-400"
                aria-label="Listo:"
              />
            ) : (
              <Circle className="mt-0.5 size-4 shrink-0 text-amber-600" aria-label="Falta:" />
            )}
            <span className={r.listo ? 'text-muted-foreground' : 'font-medium'}>{r.nombre}</span>
          </li>
        ))}
      </ul>
      <p className="pt-3 text-muted-foreground">
        Ocupa {hojas === 1 ? 'una hoja' : `unas ${hojas} hojas`}.
      </p>
    </section>
  )
}

/** El documento lleno con datos de ejemplo. Lo arma el servidor con la misma plantilla del PDF. */
function VistaPrevia({
  formato,
  borrador,
  excel,
  celular = false,
  pie,
}: {
  formato: DetalleDeFormato
  borrador: Borrador
  excel?: string | null
  celular?: boolean
  pie: string
}) {
  const enviado = paraEnviar(borrador)
  const { data, error } = useQuery({
    queryKey: ['formato-vista', formato.clave, formato.versionId, celular, enviado],
    queryFn: () =>
      formato.excel
        ? api.get<{ html: string }>(
            `${API_FORMATOS}/${formato.clave}/versiones/${formato.versionId}/vista`,
          )
        : api.post<{ html: string }>(
            `${API_FORMATOS}/${formato.clave}/vista?celular=${celular}`,
            enviado,
          ),
    placeholderData: (previo) => previo,
    gcTime: 60_000,
  })
  const html = excel ?? data?.html

  return (
    <div className="flex flex-col gap-3 p-3 sm:p-4">
      {html ? (
        <Hoja html={html} titulo={`Vista previa de ${formato.nombre}`} />
      ) : (
        !error && <Skeleton className="aspect-[210/297] w-full" />
      )}
      {error && (
        <p role="alert" className="text-center text-sm text-destructive">
          No se pudo mostrar la vista previa. {ErrorApi.desde(error).message}
        </p>
      )}
      <p className="text-center text-xs text-pretty text-muted-foreground">{pie}</p>
    </div>
  )
}
