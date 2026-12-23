import { useCallback, useEffect, useRef, useState } from 'react'
import { useQuery, useQueryClient } from '@tanstack/react-query'
import { getRouteApi, useBlocker } from '@tanstack/react-router'
import { ImageUp, Loader2 } from 'lucide-react'
import { toast } from 'sonner'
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
import {
  Select,
  SelectContent,
  SelectGroup,
  SelectItem,
  SelectLabel,
  SelectTrigger,
  SelectValue,
} from '@/components/ui/select'
import { Skeleton } from '@/components/ui/skeleton'
import { Textarea } from '@/components/ui/textarea'
import { useConfirmar } from '@/compartido/confirmar'
import { useGuardar } from '@/compartido/guardar'
import { Campo } from '@/compartido/panel'
import { usePantallaAncha } from '@/compartido/pantalla'
import { Encabezado } from '@/diseno/encabezado'
import { cn } from '@/lib/utils'
import { api, ErrorApi } from '@/nucleo/api'
import { useTituloDePantalla } from '@/nucleo/camino'
import { FormatoEnExcel } from './excel'
import { Hoja } from './hoja'
import {
  API_FORMATOS,
  borradorDe,
  errorDeTexto,
  hayCambios,
  nombreDelDato,
  porCorregir,
  textosCambiados,
  type Borrador,
  type BusquedaFormatos,
  type DetalleDeFormato,
  type ResumenDeFormato,
  type RevisionDeExcel,
  type TextoEditable,
} from './modelo'
import { PublicarVersion, type DatosDePublicacion } from './publicar'
import { Versiones } from './versiones'

const ruta = getRouteApi('/con-sesion/configuracion/formatos')

/** Administración › Formatos: qué dicen los documentos que genera el sistema */
export function Formatos() {
  useTituloDePantalla('Formatos')
  const busqueda = ruta.useSearch() as BusquedaFormatos
  const navigate = ruta.useNavigate()
  const [pendientes, setPendientes] = useState<string[]>([])
  const [confirmar, dialogo] = useConfirmar()

  // Cambiar de formato no pierde nada (cada uno guarda lo suyo); salir de la pantalla, sí
  useBlocker({
    shouldBlockFn: async ({ current, next }) =>
      current.pathname !== next.pathname &&
      !(await confirmar({
        titulo: 'Hay cambios sin publicar',
        mensaje: 'Lo que cambiaste en los formatos se perderá.',
        textoConfirmar: 'Descartar cambios',
        peligroso: true,
      })),
    enableBeforeUnload: pendientes.length > 0,
    disabled: !pendientes.length,
  })

  return (
    <>
      <EditorDeFormatos
        elegido={busqueda.f}
        alElegir={(f) => void navigate({ search: { f } })}
        alCambiarPendientes={setPendientes}
      />
      {dialogo}
    </>
  )
}

/** La lista, el editor y la hoja. Lo que se escribe de cada formato se conserva mientras la pantalla esté abierta. */
export function EditorDeFormatos({
  elegido,
  alElegir,
  alCambiarPendientes,
}: {
  elegido?: string
  alElegir: (clave: string) => void
  alCambiarPendientes?: (claves: string[]) => void
}) {
  const ancha = usePantallaAncha()
  const { data: lista, error } = useQuery({
    queryKey: ['formatos'],
    queryFn: () => api.get<ResumenDeFormato[]>(API_FORMATOS),
  })
  const [borradores, setBorradores] = useState<Record<string, Borrador>>({})
  const clave = lista?.find((f) => f.clave === elegido)?.clave ?? lista?.[0]?.clave

  const poner = useCallback((de: string, borrador: Borrador | null) => {
    setBorradores((previos) => {
      const nuevos = { ...previos }
      if (borrador) nuevos[de] = borrador
      else delete nuevos[de]
      return nuevos
    })
  }, [])
  const pendientes = Object.keys(borradores).join(' ')
  useEffect(
    () => alCambiarPendientes?.(pendientes ? pendientes.split(' ') : []),
    [pendientes, alCambiarPendientes],
  )

  if (error)
    return (
      <>
        <Encabezado titulo="Formatos" />
        <p role="alert">{ErrorApi.desde(error).message}</p>
      </>
    )
  if (!lista || !clave)
    return (
      <>
        <Encabezado titulo="Formatos" />
        <Skeleton className="h-96 rounded-xl" />
      </>
    )

  const grupos = [...new Set(lista.map((f) => f.grupo))]
  const punto = (f: ResumenDeFormato) =>
    borradores[f.clave] && (
      <span className="size-2 shrink-0 rounded-full bg-amber-500" title="Cambios sin publicar">
        <span className="sr-only">Cambios sin publicar</span>
      </span>
    )

  return (
    <div className="flex flex-col gap-3 lg:grid lg:h-[calc(100dvh-var(--alto-armazon))] lg:grid-cols-[14rem_minmax(0,1fr)] xl:grid-cols-[15.5rem_minmax(0,1fr)]">
      {ancha ? (
        <nav
          aria-label="Formatos"
          className="flex min-h-0 flex-col gap-3 overflow-y-auto rounded-xl border bg-card p-2"
        >
          {grupos.map((g) => (
            <div key={g}>
              <h2 className="px-2.5 pt-1.5 pb-1 text-xs text-muted-foreground">{g}</h2>
              {lista
                .filter((f) => f.grupo === g)
                .map((f) => (
                  <button
                    key={f.clave}
                    type="button"
                    aria-current={f.clave === clave ? 'page' : undefined}
                    onClick={() => alElegir(f.clave)}
                    className={cn(
                      'flex w-full items-center gap-2 rounded-lg px-2.5 py-2 text-left text-sm transition-colors',
                      f.clave === clave ? 'bg-accent text-accent-foreground' : 'hover:bg-muted',
                    )}
                  >
                    <span className="min-w-0 flex-1">
                      <span className="block font-medium">{f.nombre}</span>
                      <span className="block text-xs text-muted-foreground">
                        {[f.codigo, `versión ${f.version}`].filter(Boolean).join(', ')}
                      </span>
                    </span>
                    {punto(f)}
                  </button>
                ))}
            </div>
          ))}
        </nav>
      ) : (
        <Select value={clave} onValueChange={alElegir}>
          <SelectTrigger aria-label="Formato" className="h-11 w-full">
            <SelectValue />
          </SelectTrigger>
          <SelectContent>
            {grupos.map((g) => (
              <SelectGroup key={g}>
                <SelectLabel>{g}</SelectLabel>
                {lista
                  .filter((f) => f.grupo === g)
                  .map((f) => (
                    <SelectItem key={f.clave} value={f.clave}>
                      {f.nombre}
                      {punto(f)}
                    </SelectItem>
                  ))}
              </SelectGroup>
            ))}
          </SelectContent>
        </Select>
      )}
      <Formato
        key={clave}
        clave={clave}
        ancha={ancha}
        borrador={borradores[clave]}
        alCambiar={poner}
      />
    </div>
  )
}

type Pestana = 'textos' | 'encabezado' | 'versiones' | 'hoja'

function Formato({
  clave,
  ancha,
  borrador: propio,
  alCambiar,
}: {
  clave: string
  ancha: boolean
  borrador?: Borrador
  alCambiar: (clave: string, borrador: Borrador | null) => void
}) {
  const cliente = useQueryClient()
  const { data: formato, error } = useQuery({
    queryKey: ['formato', clave],
    queryFn: () => api.get<DetalleDeFormato>(`${API_FORMATOS}/${clave}`),
    // Mientras se edita no se cambia por debajo: si alguien publicó otra, el servidor lo dice al publicar
    enabled: (consulta) => !propio || !consulta.state.data,
  })
  const [pestana, setPestana] = useState<Pestana>('textos')
  const [activo, setActivo] = useState<string | null>(null)
  const [revision, setRevision] = useState<RevisionDeExcel | null>(null)
  const [dialogoAbierto, setDialogoAbierto] = useState<'publicar' | 'corregir' | null>(null)
  const { guardando, errores, setErrores, guardar } = useGuardar('formatos')
  const irAlCampo = useRef<string | null>(null)

  const elegirTexto = useCallback((texto: string) => {
    irAlCampo.current = texto
    setActivo(texto)
    setPestana('textos')
  }, [])

  // El campo existe recién cuando se muestra la pestaña de textos
  useEffect(() => {
    if (!irAlCampo.current || pestana !== 'textos') return
    document.getElementById(`texto-${irAlCampo.current}`)?.focus()
    irAlCampo.current = null
  }, [activo, pestana])

  if (error) return <p role="alert">{ErrorApi.desde(error).message}</p>
  if (!formato)
    return (
      <>
        <Encabezado titulo="Formatos" />
        <Skeleton className="h-96 rounded-xl" />
      </>
    )

  const borrador = propio ?? borradorDe(formato)
  const cambiados = textosCambiados(formato, borrador)
  const editar = (cambio: Partial<Borrador>) => {
    const nuevo = { ...borrador, ...cambio }
    alCambiar(clave, hayCambios(formato, nuevo) ? nuevo : null)
  }
  const faltan = porCorregir(formato, borrador)

  /** Se vuelve a pedir: si otra persona publicó mientras tanto, se parte de esa versión */
  const descartar = () => {
    alCambiar(clave, null)
    void cliente.invalidateQueries({ queryKey: ['formato', clave] })
  }

  const publicar = async (datos: DatosDePublicacion) => {
    const r = await guardar(
      () =>
        api.post<DetalleDeFormato>(`${API_FORMATOS}/${clave}/versiones`, {
          desde: formato.versionId,
          version: datos.version.trim(),
          aprobacion: datos.aprobacion,
          nota: datos.nota.trim(),
          codigo: borrador.codigo,
          titulo: borrador.titulo,
          logo: borrador.logo,
          textos: borrador.textos,
        }),
      (d) => `Versión ${d.version} publicada`,
    )
    if (r) {
      cliente.setQueryData(['formato', clave], r.respuesta)
      alCambiar(clave, null)
      setDialogoAbierto(null)
      setPestana('versiones')
    }
  }

  const pestanas: { id: Pestana; titulo: string }[] = [
    { id: 'textos', titulo: formato.excel ? 'Excel' : 'Textos' },
    ...(formato.excel
      ? []
      : ([
          { id: 'encabezado', titulo: 'Encabezado' },
          { id: 'versiones', titulo: 'Versiones' },
        ] as const)),
    ...(ancha ? [] : [{ id: 'hoja' as const, titulo: 'Ver la hoja' }]),
  ]
  const visible = pestanas.some((p) => p.id === pestana) ? pestana : 'textos'

  return (
    <>
      <Encabezado titulo="Formatos">
        {propio && (
          <>
            <span className="text-sm max-md:text-muted-foreground">Cambios sin publicar</span>
            <Button variant="outline" onClick={descartar}>
              Descartar
            </Button>
          </>
        )}
        {!formato.excel && (
          <Button
            disabled={!propio}
            onClick={() => {
              setErrores({})
              setDialogoAbierto(faltan.length ? 'corregir' : 'publicar')
            }}
          >
            Publicar versión
          </Button>
        )}
      </Encabezado>

      <div className="grid min-h-0 gap-3 lg:grid-cols-[minmax(20rem,1fr)_minmax(0,1.15fr)]">
        <section className="flex min-h-0 min-w-0 flex-col rounded-xl border bg-card">
          {pestanas.length > 1 && (
            <nav
              aria-label={`Partes de ${formato.nombre}`}
              className="flex gap-1 overflow-x-auto border-b p-2"
            >
              {pestanas.map((p) => (
                <button
                  key={p.id}
                  type="button"
                  aria-current={visible === p.id ? 'page' : undefined}
                  onClick={() => setPestana(p.id)}
                  className={cn(
                    'shrink-0 rounded-md px-3 py-1.5 text-sm whitespace-nowrap transition-colors',
                    visible === p.id
                      ? 'bg-accent font-medium text-accent-foreground'
                      : 'text-muted-foreground hover:bg-muted hover:text-foreground',
                  )}
                >
                  {p.titulo}
                </button>
              ))}
            </nav>
          )}
          <div className="min-h-0 flex-1 overflow-y-auto">
            {visible === 'textos' &&
              (formato.excel ? (
                <FormatoEnExcel formato={formato} revision={revision} alRevisar={setRevision} />
              ) : (
                <div className="flex flex-col gap-5 p-4">
                  {formato.textos.map((t) => (
                    <CampoDeTexto
                      key={t.clave}
                      texto={t}
                      valor={borrador.textos[t.clave]}
                      cambiado={cambiados.includes(t.clave)}
                      alEnfocar={() => setActivo(t.clave)}
                      alEscribir={(valor) =>
                        editar({ textos: { ...borrador.textos, [t.clave]: valor } })
                      }
                    />
                  ))}
                </div>
              ))}
            {visible === 'encabezado' && (
              <EncabezadoDelFormato formato={formato} borrador={borrador} alCambiar={editar} />
            )}
            {visible === 'versiones' && (
              <div className="p-4">
                <Versiones formato={formato} />
              </div>
            )}
            {visible === 'hoja' && (
              <VistaPrevia
                formato={formato}
                borrador={borrador}
                excel={revision?.html}
                activo={activo}
                alElegir={elegirTexto}
              />
            )}
          </div>
        </section>
        {ancha && (
          <section
            aria-label="Así saldrá el documento"
            className="min-h-0 overflow-y-auto rounded-xl border bg-muted/60"
          >
            <VistaPrevia
              formato={formato}
              borrador={borrador}
              excel={revision?.html}
              activo={activo}
              alElegir={elegirTexto}
            />
          </section>
        )}
      </div>

      {dialogoAbierto === 'publicar' && (
        <PublicarVersion
          nombre={formato.nombre}
          versionActual={formato.version}
          guardando={guardando}
          errores={errores}
          alPublicar={(d) => void publicar(d)}
          alCerrar={() => setDialogoAbierto(null)}
        />
      )}
      <Dialog
        open={dialogoAbierto === 'corregir'}
        onOpenChange={(a) => !a && setDialogoAbierto(null)}
      >
        <DialogContent>
          <DialogHeader>
            <DialogTitle>Falta corregir</DialogTitle>
            <DialogDescription>Así como está, el documento saldría incompleto.</DialogDescription>
          </DialogHeader>
          <ul className="flex flex-col gap-2 text-sm">
            {faltan.map((f) => (
              <li key={f.campo}>
                <span className="font-medium">{f.campo}:</span> {f.motivo}
              </li>
            ))}
          </ul>
          <DialogFooter>
            <Button
              onClick={() => {
                setDialogoAbierto(null)
                const texto = faltan.find((f) => f.clave)?.clave
                if (faltan[0]?.clave && texto) elegirTexto(texto)
                else setPestana('encabezado')
              }}
            >
              Corregir
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </>
  )
}

function CampoDeTexto({
  texto,
  valor,
  cambiado,
  alEnfocar,
  alEscribir,
}: {
  texto: TextoEditable
  valor: string
  cambiado: boolean
  alEnfocar: () => void
  alEscribir: (valor: string) => void
}) {
  const campo = useRef<HTMLTextAreaElement>(null)
  const id = `texto-${texto.clave}`
  const error = errorDeTexto(texto, valor)

  /** El dato va donde está el cursor */
  const agregar = (dato: string) => {
    const e = campo.current
    const desde = e?.selectionStart ?? valor.length
    const hasta = e?.selectionEnd ?? desde
    const marca = `{${dato}}`
    alEscribir(valor.slice(0, desde) + marca + valor.slice(hasta))
    requestAnimationFrame(() => {
      e?.focus()
      e?.setSelectionRange(desde + marca.length, desde + marca.length)
    })
  }

  return (
    <Campo
      htmlFor={id}
      error={error ?? undefined}
      etiqueta={
        <>
          {texto.etiqueta}
          {cambiado && (
            <span className="ml-2 text-xs font-normal text-emerald-700 dark:text-emerald-400">
              Cambiado
            </span>
          )}
        </>
      }
    >
      {texto.corto ? (
        <Input
          id={id}
          value={valor}
          maxLength={200}
          aria-invalid={!!error}
          onFocus={alEnfocar}
          onChange={(e) => alEscribir(e.target.value)}
        />
      ) : (
        <Textarea
          ref={campo}
          id={id}
          value={valor}
          maxLength={4000}
          aria-invalid={!!error}
          onFocus={alEnfocar}
          onChange={(e) => alEscribir(e.target.value)}
          className="leading-relaxed"
        />
      )}
      {texto.datos.length > 0 && (
        <div
          role="group"
          aria-label={`Agregar un dato a ${texto.etiqueta}`}
          className="flex flex-wrap gap-1.5"
        >
          {texto.datos.map((d) => (
            <button
              key={d}
              type="button"
              title={`Agrega {${d}}: lo pone el sistema en cada documento`}
              onClick={() => agregar(d)}
              className="rounded-full bg-accent px-2.5 py-1 text-xs text-accent-foreground transition-colors hover:bg-accent/70"
            >
              + {nombreDelDato(d)}
            </button>
          ))}
        </div>
      )}
    </Campo>
  )
}

function EncabezadoDelFormato({
  formato,
  borrador,
  alCambiar,
}: {
  formato: DetalleDeFormato
  borrador: Borrador
  alCambiar: (cambio: Partial<Borrador>) => void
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
    <div className="flex flex-col gap-5 p-4">
      <Campo
        etiqueta="Título"
        htmlFor="formato-titulo"
        error={borrador.titulo.trim() ? undefined : 'No puede quedar vacío.'}
      >
        <Textarea
          id="formato-titulo"
          value={borrador.titulo}
          maxLength={200}
          onChange={(e) => alCambiar({ titulo: e.target.value })}
        />
      </Campo>
      <Campo
        etiqueta="Código"
        htmlFor="formato-codigo"
        error={
          formato.codigoObligatorio && !borrador.codigo.trim()
            ? 'No puede quedar vacío.'
            : undefined
        }
        ayuda={
          formato.codigoObligatorio
            ? undefined
            : 'Este informe no lleva código de formato. Si le pones uno, saldrá con su versión.'
        }
      >
        <Input
          id="formato-codigo"
          value={borrador.codigo}
          maxLength={40}
          onChange={(e) => alCambiar({ codigo: e.target.value })}
        />
      </Campo>
      <Campo etiqueta="Logo" ayuda="PNG o JPG, hasta 1 MB.">
        <div className="flex flex-wrap items-center gap-3">
          <img
            src={borrador.logoImagen}
            alt="Logo del formato"
            className="h-14 max-w-48 rounded-lg border bg-white object-contain p-2"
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
      <p className="text-sm text-pretty text-muted-foreground">
        La versión y la fecha de aprobación se ponen al publicar.
      </p>
    </div>
  )
}

/** La hoja con lo que se está escribiendo. La arma el servidor con la misma plantilla del PDF. */
function VistaPrevia({
  formato,
  borrador,
  excel,
  activo,
  alElegir,
}: {
  formato: DetalleDeFormato
  borrador: Borrador
  excel?: string | null
  activo: string | null
  alElegir: (clave: string) => void
}) {
  const { codigo, titulo, logo, textos } = borrador
  const escrito = JSON.stringify({ codigo, titulo, logo, textos })
  const [pedido, setPedido] = useState(escrito)
  // Se espera a que deje de escribir un momento
  useEffect(() => {
    const espera = window.setTimeout(() => setPedido(escrito), 300)
    return () => window.clearTimeout(espera)
  }, [escrito])
  const { data, error } = useQuery({
    queryKey: ['formato-vista', formato.clave, formato.versionId, pedido],
    queryFn: () =>
      api.post<{ html: string }>(`${API_FORMATOS}/${formato.clave}/vista`, JSON.parse(pedido)),
    placeholderData: (previo) => previo,
    gcTime: 60_000,
  })
  const html = excel ?? data?.html

  return (
    <div className="flex flex-col gap-3 p-3 sm:p-4">
      {html ? (
        <Hoja
          html={html}
          titulo={`Vista previa de ${formato.nombre}`}
          cambiados={textosCambiados(formato, borrador)}
          activo={activo}
          alElegir={alElegir}
        />
      ) : (
        !error && <Skeleton className="aspect-[210/297] w-full" />
      )}
      {error && (
        <p role="alert" className="text-center text-sm text-destructive">
          No se pudo actualizar la vista previa. {ErrorApi.desde(error).message}
        </p>
      )}
      <p className="text-center text-xs text-pretty text-muted-foreground">
        {formato.excel
          ? excel
            ? 'Así queda el Excel que subiste, con datos de ejemplo.'
            : 'El Excel que se usa hoy, con datos de ejemplo.'
          : 'Con datos de ejemplo. Lo amarillo lo pone el sistema y lo verde es lo que cambiaste. Haz clic en un texto para editarlo.'}
      </p>
    </div>
  )
}
