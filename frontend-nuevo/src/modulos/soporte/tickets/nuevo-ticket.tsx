import { useEffect, useRef, useState } from 'react'
import { useQuery, useQueryClient } from '@tanstack/react-query'
import {
  ArrowLeft,
  Check,
  Clock,
  Copy,
  ImagePlus,
  Laptop,
  Paperclip,
  Plus,
  ScreenShare,
  Trash2,
  X,
} from 'lucide-react'
import { Button } from '@/components/ui/button'
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@/components/ui/select'
import { Textarea } from '@/components/ui/textarea'
import { parteJson } from '@/compartido/formulario'
import { api, ErrorApi, urlApi } from '@/nucleo/api'
import { cn } from '@/lib/utils'
import { API_TICKETS, PRIORIDADES, consultaTicket, type ResumenTicket } from './modelo'
import { IconoCategoria } from './piezas'

interface CategoriaFormulario {
  id: number
  nombre: string
  descripcion: string | null
  grupo: 'soporte' | 'apps'
  pregunta: 'modulo_siga' | 'aplicacion' | null
  icono: string | null
  prioridad: string | null
}

interface Opcion {
  id: number
  nombre: string
  descripcion: string | null
}

interface AccesoRemoto {
  herramienta: string
  codigo: string
}

interface EquipoElegible {
  id: number
  etiqueta: string
  descripcion: string
  accesos: AccesoRemoto[]
  admiteRemoto: boolean
}

/** Lo que trae GET /formulario */
export interface FormularioTicket {
  categorias: CategoriaFormulario[]
  modulosSiga: Opcion[]
  aplicaciones: Opcion[]
  sedes: Opcion[]
  sedeUsuario: number | null
  misEquipos: EquipoElegible[]
  limitesAdjuntos: { extensiones: string[]; maxKb: number; maxArchivos: number }
  herramientasRemotas: Record<string, string>
  iconosHerramientas: Record<string, string>
  horasRespuesta: Record<string, number>
}

const GRUPOS = [
  { valor: 'soporte', titulo: 'Soporte técnico' },
  { valor: 'apps', titulo: 'SIGA y aplicaciones' },
] as const

type Paso = 1 | 2 | 3 | 4

/** Los campos de cada paso: un error del servidor lleva al paso donde está el campo */
const PASO_DEL_CAMPO: Record<string, Paso> = {
  categoriaId: 1,
  titulo: 2,
  descripcion: 2,
  moduloSigaId: 2,
  actualizacionSiga: 2,
  aplicacionInternaId: 2,
  equipoId: 2,
  adjuntos: 2,
  sedeId: 3,
  equipoAccesoId: 3,
  accesosRemotos: 3,
}

/**
 * Nuevo ticket en tres pasos cortos, sin salir de la bandeja: de qué se trata, qué pasa (solo lo que esa categoría
 * necesita) y revisar antes de enviar. Avisa si ya hay uno parecido abierto y dice cuánto tarda TI en responder.
 */
export function NuevoTicket({
  abierto,
  alCerrar,
  alVer,
  equipo,
}: {
  abierto: boolean
  /** El equipo por el que pide ayuda, si lo pide desde él */
  equipo?: number
  alCerrar: () => void
  /** Abre un ticket (el recién creado o uno parecido) */
  alVer: (id: number) => void
}) {
  const formulario = useQuery({
    queryKey: ['tickets', 'formulario'],
    queryFn: () => api.get<FormularioTicket>(`${API_TICKETS}/formulario`),
    enabled: abierto,
    staleTime: 5 * 60_000,
  })

  return (
    <Dialog open={abierto} onOpenChange={(a) => !a && alCerrar()}>
      <DialogContent className="max-h-[92dvh] gap-0 overflow-y-auto sm:max-w-xl">
        {formulario.data ? (
          <Formulario
            f={formulario.data}
            equipoInicial={equipo}
            alCerrar={alCerrar}
            alVer={alVer}
          />
        ) : (
          <DialogHeader>
            <DialogTitle>Nuevo ticket</DialogTitle>
            <DialogDescription>
              {formulario.isError ? ErrorApi.desde(formulario.error).message : 'Cargando…'}
            </DialogDescription>
          </DialogHeader>
        )}
      </DialogContent>
    </Dialog>
  )
}

function Formulario({
  f,
  equipoInicial,
  alCerrar,
  alVer,
}: {
  f: FormularioTicket
  equipoInicial?: number
  alCerrar: () => void
  alVer: (id: number) => void
}) {
  const queryClient = useQueryClient()
  const [paso, setPaso] = useState<Paso>(1)
  const [categoria, setCategoria] = useState<CategoriaFormulario | null>(null)
  const [titulo, setTitulo] = useState('')
  const [descripcion, setDescripcion] = useState('')
  const [moduloSigaId, setModuloSigaId] = useState<number | null>(null)
  const [actualizacionSiga, setActualizacionSiga] = useState<'erp' | 'test'>('erp')
  const [aplicacionId, setAplicacionId] = useState<number | null>(null)
  const [equipoId, setEquipoId] = useState<number | null>(
    (f.misEquipos.find((e) => e.id === equipoInicial) ?? f.misEquipos[0])?.id ?? null,
  )
  // Por su descripción; el código de inventario, solo para distinguir dos iguales
  const nombreDe = (e: EquipoElegible) =>
    f.misEquipos.some((o) => o.id !== e.id && o.descripcion === e.descripcion) || !e.descripcion
      ? `${e.descripcion} (${e.etiqueta})`.trim()
      : e.descripcion
  const [sedeId, setSedeId] = useState<number | null>(f.sedeUsuario)
  const [archivos, setArchivos] = useState<File[]>([])
  /** null: los accesos guardados del equipo están bien; una lista: los que escribió */
  const [accesos, setAccesos] = useState<AccesoRemoto[] | null>(null)
  const [errores, setErrores] = useState<Record<string, string>>({})
  const [enviando, setEnviando] = useState(false)
  const [creado, setCreado] = useState<{ id: number; codigo: string } | null>(null)
  const tituloRef = useRef<HTMLInputElement>(null)

  const deEquipo = categoria?.grupo === 'soporte' && f.misEquipos.length > 0
  const equipo = deEquipo ? f.misEquipos.find((e) => e.id === equipoId) : undefined
  const pideRemoto = !!equipo?.admiteRemoto
  const herramientas = Object.entries(f.herramientasRemotas)
  /** Los accesos que se envían: null deja los del equipo como están */
  const accesosAEnviar = !pideRemoto
    ? null
    : (accesos ??
      (equipo!.accesos.length ? null : [{ herramienta: herramientas[0]?.[0] ?? '', codigo: '' }]))

  const parecidos = useTituloParecido(paso === 2 ? titulo : '')

  useEffect(() => {
    if (paso === 2) tituloRef.current?.focus()
  }, [paso])

  const limpiarError = (campo: string) =>
    setErrores((previo) => {
      if (!previo[campo]) return previo
      const resto = { ...previo }
      delete resto[campo]
      return resto
    })

  const elegirCategoria = (c: CategoriaFormulario) => {
    setCategoria(c)
    setErrores({})
    setPaso(2)
  }

  const agregarArchivos = (nuevos: File[]) => {
    const { maxKb, maxArchivos } = f.limitesAdjuntos
    const pesado = nuevos.find((a) => a.size > maxKb * 1024)
    const validos = nuevos.filter((a) => a.size <= maxKb * 1024)
    setArchivos([...archivos, ...validos].slice(0, maxArchivos))
    if (pesado) {
      setErrores((e) => ({
        ...e,
        adjuntos: `${pesado.name} pesa más de ${Math.round(maxKb / 1024)} MB.`,
      }))
    } else if (archivos.length + validos.length > maxArchivos) {
      setErrores((e) => ({ ...e, adjuntos: `Hasta ${maxArchivos} archivos.` }))
    } else {
      limpiarError('adjuntos')
    }
  }

  /** Lo mismo que revisa el servidor, para no esperar su respuesta */
  const revisarPaso2 = () => {
    const faltan: Record<string, string> = {}
    const t = titulo.trim()
    const d = descripcion.trim()
    if (!t) faltan.titulo = 'Escribe un título corto para tu problema.'
    else if (t.length < 5) faltan.titulo = 'El título debe tener al menos 5 caracteres.'
    if (!d) faltan.descripcion = 'Cuéntanos qué pasa.'
    else if (d.length < 10) faltan.descripcion = 'Describe el problema con un poco más de detalle.'
    if (categoria?.pregunta === 'modulo_siga' && !moduloSigaId) {
      faltan.moduloSigaId = 'Elige el módulo de SIGA.'
    }
    if (categoria?.pregunta === 'aplicacion' && !aplicacionId) {
      faltan.aplicacionInternaId = 'Elige la aplicación.'
    }
    setErrores(faltan)
    return Object.keys(faltan).length === 0
  }

  const revisarRemoto = () => {
    if (!accesosAEnviar) return true
    let error: string | null = null
    if (accesosAEnviar.length === 0) error = 'Agrega al menos un programa para conectarnos.'
    else if (accesosAEnviar.some((a) => !a.codigo.trim())) error = 'Escribe el ID de cada programa.'
    else if (new Set(accesosAEnviar.map((a) => a.herramienta)).size !== accesosAEnviar.length) {
      error = 'Elegiste el mismo programa dos veces.'
    }
    if (error) setErrores({ accesosRemotos: error })
    return !error
  }

  const enviar = async () => {
    if (!categoria || !revisarRemoto()) return
    setEnviando(true)
    setErrores({})
    const datos = new FormData()
    datos.append(
      'datos',
      parteJson({
        categoriaId: categoria.id,
        titulo,
        descripcion,
        moduloSigaId: categoria.pregunta === 'modulo_siga' ? moduloSigaId : null,
        actualizacionSiga: categoria.pregunta === 'modulo_siga' ? actualizacionSiga : null,
        aplicacionInternaId: categoria.pregunta === 'aplicacion' ? aplicacionId : null,
        sedeId,
        equipoId: equipo?.id ?? null,
        equipoAccesoId: accesosAEnviar ? equipo!.id : null,
        accesosRemotos: accesosAEnviar?.map((a) => ({
          herramienta: a.herramienta,
          codigo: a.codigo.trim(),
        })),
      }),
    )
    archivos.forEach((a) => datos.append('adjuntos', a, a.name))
    try {
      const nuevo = await api.post<{ id: number; codigo: string }>(API_TICKETS, datos)
      setCreado(nuevo)
      setPaso(4)
      void queryClient.invalidateQueries({ queryKey: ['tickets', 'bandeja'] })
      void queryClient.invalidateQueries({ queryKey: ['tickets', 'formulario'] })
      void queryClient.invalidateQueries({ queryKey: ['equipos'] })
    } catch (e) {
      const error = ErrorApi.desde(e)
      if (Object.keys(error.errores).length) {
        setErrores(error.errores)
        const pasos = Object.keys(error.errores).map((c) => PASO_DEL_CAMPO[c] ?? 3)
        setPaso(Math.min(...pasos) as Paso)
      } else {
        setErrores({ general: error.message })
      }
    } finally {
      setEnviando(false)
    }
  }

  const otro = () => {
    setCategoria(null)
    setTitulo('')
    setDescripcion('')
    setModuloSigaId(null)
    setAplicacionId(null)
    setArchivos([])
    setAccesos(null)
    setErrores({})
    setCreado(null)
    setPaso(1)
  }

  const siguiente = () => {
    if (paso === 2 && revisarPaso2()) setPaso(3)
    else if (paso === 3) void enviar()
  }

  return (
    <div
      className="flex flex-col"
      onKeyDown={(e) => {
        if (e.key === 'Enter' && (e.ctrlKey || e.metaKey) && (paso === 2 || paso === 3)) {
          e.preventDefault()
          siguiente()
        }
      }}
    >
      <DialogHeader className="flex-row items-center justify-between gap-2 space-y-0 pr-8">
        <DialogTitle>Nuevo ticket</DialogTitle>
        <DialogDescription className="text-xs tabular-nums">
          {paso < 4 ? `Paso ${paso} de 3` : 'Listo'}
        </DialogDescription>
      </DialogHeader>
      <div className="mt-3 mb-4 flex gap-1.5" aria-hidden>
        {[1, 2, 3].map((n) => (
          <span
            key={n}
            className={cn(
              'h-1 flex-1 rounded-full transition-colors',
              n <= paso ? 'bg-primary' : 'bg-muted',
            )}
          />
        ))}
      </div>

      {paso === 1 && (
        <div className="flex flex-col gap-4">
          <p className="text-sm text-muted-foreground">¿De qué se trata?</p>
          {errores.categoriaId && <p className="text-sm text-destructive">{errores.categoriaId}</p>}
          {GRUPOS.map((g) => {
            const lista = f.categorias.filter((c) => c.grupo === g.valor)
            if (!lista.length) return null
            return (
              <section key={g.valor} aria-label={g.titulo} className="flex flex-col gap-2">
                <h3 className="text-xs text-muted-foreground">{g.titulo}</h3>
                <div className="grid gap-2 sm:grid-cols-2">
                  {lista.map((c) => (
                    <button
                      key={c.id}
                      type="button"
                      onClick={() => elegirCategoria(c)}
                      className={cn(
                        'flex items-start gap-3 rounded-lg border p-3 text-left text-sm transition-colors hover:bg-muted',
                        categoria?.id === c.id && 'border-primary bg-primary/5',
                      )}
                    >
                      <IconoCategoria
                        icono={c.icono}
                        className="mt-0.5 size-4 shrink-0 text-primary"
                      />
                      <span className="min-w-0">
                        <span className="block font-medium">{c.nombre}</span>
                        {c.descripcion && (
                          <span className="mt-0.5 block text-xs text-pretty text-muted-foreground">
                            {c.descripcion}
                          </span>
                        )}
                      </span>
                    </button>
                  ))}
                </div>
              </section>
            )
          })}
        </div>
      )}

      {paso === 2 && categoria && (
        <div className="flex flex-col gap-4">
          <Button
            variant="outline"
            size="sm"
            className="h-7 self-start rounded-full"
            onClick={() => setPaso(1)}
          >
            <ArrowLeft aria-hidden />
            <IconoCategoria icono={categoria.icono} className="size-3.5" />
            {categoria.nombre}
          </Button>

          <div className="flex flex-col gap-1.5">
            <Label htmlFor="nt-titulo">Título</Label>
            <Input
              ref={tituloRef}
              id="nt-titulo"
              maxLength={200}
              placeholder="La impresora no imprime"
              value={titulo}
              aria-invalid={!!errores.titulo || undefined}
              onChange={(e) => {
                setTitulo(e.target.value)
                limpiarError('titulo')
              }}
            />
            {errores.titulo && <p className="text-sm text-destructive">{errores.titulo}</p>}
            {parecidos.map((p) => (
              <div
                key={p.id}
                className="flex items-center gap-2 rounded-lg bg-amber-500/10 px-3 py-2 text-sm text-amber-900 dark:text-amber-200"
              >
                <Copy className="size-4 shrink-0" aria-hidden />
                <span className="min-w-0 flex-1">
                  Ya tienes abierto <span className="font-medium">{p.codigo}</span> · {p.titulo}.
                  ¿Es lo mismo?
                </span>
                <Button
                  variant="ghost"
                  size="sm"
                  className="h-7 shrink-0"
                  onClick={() => {
                    alCerrar()
                    alVer(p.id)
                  }}
                >
                  Agregar ahí
                </Button>
              </div>
            ))}
          </div>

          <div className="flex flex-col gap-1.5">
            <Label htmlFor="nt-descripcion">¿Qué pasa?</Label>
            <Textarea
              id="nt-descripcion"
              rows={4}
              maxLength={10000}
              placeholder="Desde esta mañana sale un error al imprimir. Ya la apagué y la prendí."
              value={descripcion}
              aria-invalid={!!errores.descripcion || undefined}
              onChange={(e) => {
                setDescripcion(e.target.value)
                limpiarError('descripcion')
              }}
              onPaste={(e) => {
                const imagenes = [...e.clipboardData.files].filter((a) =>
                  a.type.startsWith('image/'),
                )
                if (imagenes.length) {
                  e.preventDefault()
                  agregarArchivos(imagenes)
                }
              }}
            />
            {errores.descripcion && (
              <p className="text-sm text-destructive">{errores.descripcion}</p>
            )}
          </div>

          {categoria.pregunta === 'modulo_siga' && (
            <>
              <Elegir
                id="nt-modulo"
                etiqueta="Módulo de SIGA"
                vacio="Elige el módulo"
                opciones={f.modulosSiga}
                valor={moduloSigaId}
                error={errores.moduloSigaId}
                alElegir={(v) => {
                  setModuloSigaId(v)
                  limpiarError('moduloSigaId')
                }}
              />
              <Chips
                etiqueta="¿Dónde?"
                opciones={[
                  { valor: 'erp', titulo: 'ERP (producción)' },
                  { valor: 'test', titulo: 'TEST' },
                ]}
                valor={actualizacionSiga}
                alElegir={(v) => setActualizacionSiga(v as 'erp' | 'test')}
              />
            </>
          )}

          {categoria.pregunta === 'aplicacion' && (
            <Elegir
              id="nt-aplicacion"
              etiqueta="Aplicación"
              vacio="Elige la aplicación"
              opciones={f.aplicaciones}
              valor={aplicacionId}
              error={errores.aplicacionInternaId}
              alElegir={(v) => {
                setAplicacionId(v)
                limpiarError('aplicacionInternaId')
              }}
            />
          )}

          {deEquipo && (
            <Chips
              etiqueta="¿Con qué equipo?"
              opciones={[
                ...f.misEquipos.map((e) => ({
                  valor: String(e.id),
                  titulo: nombreDe(e),
                  icono: true,
                })),
                { valor: '', titulo: 'No es de un equipo' },
              ]}
              valor={equipoId ? String(equipoId) : ''}
              alElegir={(v) => {
                setEquipoId(v ? Number(v) : null)
                setAccesos(null)
              }}
              error={errores.equipoId}
            />
          )}

          <Adjuntos
            archivos={archivos}
            limites={f.limitesAdjuntos}
            error={errores.adjuntos}
            alAgregar={agregarArchivos}
            alQuitar={(i) => {
              setArchivos(archivos.filter((_, j) => j !== i))
              limpiarError('adjuntos')
            }}
          />
        </div>
      )}

      {paso === 3 && categoria && (
        <div className="flex flex-col gap-4">
          <section aria-label="Tu ticket" className="rounded-xl border px-4 py-3">
            <p className="flex items-center gap-1.5 text-xs text-muted-foreground">
              <IconoCategoria icono={categoria.icono} className="size-3.5" />
              {categoria.nombre}
              {equipo ? ` · ${nombreDe(equipo)}` : ''}
              {archivos.length
                ? ` · ${archivos.length} ${archivos.length === 1 ? 'archivo' : 'archivos'}`
                : ''}
            </p>
            <p className="mt-0.5 font-medium text-balance">{titulo.trim()}</p>
            <p className="mt-1 line-clamp-4 text-sm text-pretty whitespace-pre-line text-muted-foreground">
              {descripcion.trim()}
            </p>
          </section>

          <Elegir
            id="nt-sede"
            etiqueta="Sede"
            vacio="Elige la sede"
            opciones={f.sedes.map((s) => ({
              ...s,
              nombre: s.id === f.sedeUsuario ? `${s.nombre} (la tuya)` : s.nombre,
            }))}
            valor={sedeId}
            error={errores.sedeId}
            alElegir={(v) => {
              setSedeId(v)
              limpiarError('sedeId')
            }}
          />

          {pideRemoto && equipo && (
            <AccesoParaConectarnos
              guardados={equipo.accesos}
              herramientas={herramientas}
              iconos={f.iconosHerramientas}
              accesos={accesosAEnviar}
              error={errores.accesosRemotos ?? errores.equipoAccesoId}
              alCambiar={(lista) => {
                setAccesos(lista)
                limpiarError('accesosRemotos')
              }}
            />
          )}

          <PlazoDeRespuesta categoria={categoria} horas={f.horasRespuesta} />
          {errores.general && (
            <p className="text-sm text-destructive" role="alert">
              {errores.general}
            </p>
          )}
        </div>
      )}

      {paso === 4 && creado && (
        <Creado
          creado={creado}
          alOtro={otro}
          alVer={() => {
            alCerrar()
            alVer(creado.id)
          }}
        />
      )}

      {paso !== 4 && (
        <div className="mt-5 flex items-center justify-between gap-2 border-t pt-4">
          <Button
            variant="outline"
            className={cn(paso === 1 && 'invisible')}
            onClick={() => setPaso((paso - 1) as Paso)}
          >
            Atrás
          </Button>
          <span className="hidden text-xs text-muted-foreground sm:inline">
            {paso === 1
              ? 'Elige una opción'
              : paso === 2
                ? 'Ctrl+Enter para seguir'
                : 'Ctrl+Enter para enviar'}
          </span>
          <Button className={cn(paso === 1 && 'invisible')} disabled={enviando} onClick={siguiente}>
            {paso === 3 ? (enviando ? 'Enviando…' : 'Enviar ticket') : 'Siguiente'}
          </Button>
        </div>
      )}
    </div>
  )
}

/** Mis tickets abiertos parecidos al título (con espera, para no preguntar en cada tecla) */
function useTituloParecido(titulo: string): ResumenTicket[] {
  const [buscado, setBuscado] = useState('')
  useEffect(() => {
    const espera = setTimeout(() => setBuscado(titulo.trim()), 400)
    return () => clearTimeout(espera)
  }, [titulo])
  const consulta = useQuery({
    queryKey: ['tickets', 'parecidos', buscado],
    queryFn: () => api.get<ResumenTicket[]>(`${API_TICKETS}/parecidos`, { titulo: buscado }),
    enabled: buscado.length >= 4,
    staleTime: 60_000,
  })
  return buscado.length >= 4 && titulo.trim().length >= 4 ? (consulta.data ?? []) : []
}

function Elegir({
  id,
  etiqueta,
  vacio,
  opciones,
  valor,
  error,
  alElegir,
}: {
  id: string
  etiqueta: string
  vacio: string
  opciones: Opcion[]
  valor: number | null
  error?: string
  alElegir: (valor: number) => void
}) {
  return (
    <div className="flex flex-col gap-1.5">
      <Label htmlFor={id}>{etiqueta}</Label>
      <Select value={valor ? String(valor) : ''} onValueChange={(v) => alElegir(Number(v))}>
        <SelectTrigger id={id} className="w-full" aria-invalid={!!error || undefined}>
          <SelectValue placeholder={vacio} />
        </SelectTrigger>
        <SelectContent>
          {opciones.map((o) => (
            <SelectItem key={o.id} value={String(o.id)}>
              {o.nombre}
            </SelectItem>
          ))}
        </SelectContent>
      </Select>
      {error && <p className="text-sm text-destructive">{error}</p>}
    </div>
  )
}

function Chips({
  etiqueta,
  opciones,
  valor,
  alElegir,
  error,
}: {
  etiqueta: string
  opciones: { valor: string; titulo: string; icono?: boolean }[]
  valor: string
  alElegir: (valor: string) => void
  error?: string
}) {
  return (
    <div className="flex flex-col gap-1.5" role="radiogroup" aria-label={etiqueta}>
      <span className="text-sm leading-none font-medium">{etiqueta}</span>
      <div className="flex flex-wrap gap-1.5">
        {opciones.map((o) => (
          <button
            key={o.valor}
            type="button"
            role="radio"
            aria-checked={valor === o.valor}
            onClick={() => alElegir(o.valor)}
            className={cn(
              'inline-flex max-w-full items-center gap-1.5 rounded-full border px-3 py-1 text-sm transition-colors',
              valor === o.valor
                ? 'border-primary bg-primary/10 text-foreground'
                : 'text-muted-foreground hover:bg-muted',
            )}
          >
            {o.icono && <Laptop className="size-3.5 shrink-0" aria-hidden />}
            <span className="truncate">{o.titulo}</span>
          </button>
        ))}
      </div>
      {error && <p className="text-sm text-destructive">{error}</p>}
    </div>
  )
}

function Adjuntos({
  archivos,
  limites,
  error,
  alAgregar,
  alQuitar,
}: {
  archivos: File[]
  limites: FormularioTicket['limitesAdjuntos']
  error?: string
  alAgregar: (archivos: File[]) => void
  alQuitar: (indice: number) => void
}) {
  const elegir = useRef<HTMLInputElement>(null)
  const [encima, setEncima] = useState(false)
  return (
    <div className="flex flex-col gap-1.5">
      <input
        ref={elegir}
        type="file"
        multiple
        hidden
        aria-label="Adjuntar archivos"
        accept={limites.extensiones.map((x) => `.${x}`).join(',')}
        onChange={(e) => {
          alAgregar([...(e.target.files ?? [])])
          e.target.value = ''
        }}
      />
      <button
        type="button"
        onClick={() => elegir.current?.click()}
        onDragOver={(e) => {
          e.preventDefault()
          setEncima(true)
        }}
        onDragLeave={() => setEncima(false)}
        onDrop={(e) => {
          e.preventDefault()
          setEncima(false)
          alAgregar([...e.dataTransfer.files])
        }}
        className={cn(
          'flex items-center justify-center gap-2 rounded-lg border border-dashed px-3 py-3 text-sm text-muted-foreground transition-colors hover:bg-muted',
          encima && 'border-primary bg-primary/5',
        )}
      >
        <ImagePlus className="size-4" aria-hidden />
        Pega una captura (Ctrl+V) o arrastra archivos · hasta {limites.maxArchivos}
      </button>
      {archivos.length > 0 && (
        <ul className="flex flex-wrap gap-1.5" aria-label="Archivos adjuntos">
          {archivos.map((a, i) => (
            <li
              key={`${a.name}-${i}`}
              className="inline-flex max-w-56 items-center gap-1 rounded-full border py-0.5 pr-1 pl-2 text-xs"
            >
              <Paperclip className="size-3 shrink-0" aria-hidden />
              <span className="truncate">{a.name}</span>
              <button
                type="button"
                className="grid size-4 place-items-center rounded-full hover:bg-muted"
                aria-label={`Quitar ${a.name}`}
                onClick={() => alQuitar(i)}
              >
                <X className="size-3" aria-hidden />
              </button>
            </li>
          ))}
        </ul>
      )}
      {error && <p className="text-sm text-destructive">{error}</p>}
    </div>
  )
}

/** Con una computadora elegida: confirma los accesos remotos guardados o escribe los nuevos */
function AccesoParaConectarnos({
  guardados,
  herramientas,
  iconos,
  accesos,
  error,
  alCambiar,
}: {
  guardados: AccesoRemoto[]
  herramientas: [string, string][]
  iconos: Record<string, string>
  /** null: se confirman los guardados */
  accesos: AccesoRemoto[] | null
  error?: string
  alCambiar: (accesos: AccesoRemoto[] | null) => void
}) {
  const nombre = (h: string) => herramientas.find(([v]) => v === h)?.[1] ?? h
  const icono = (h: string) =>
    iconos[h] ? (
      <img src={urlApi(iconos[h])} alt="" className="size-4 object-contain" />
    ) : (
      <ScreenShare className="size-4" aria-hidden />
    )
  const cambiar = (i: number, cambio: Partial<AccesoRemoto>) =>
    alCambiar(accesos!.map((a, j) => (j === i ? { ...a, ...cambio } : a)))

  return (
    <section aria-label="Para conectarnos a tu equipo" className="flex flex-col gap-2">
      <span className="text-sm leading-none font-medium">Para conectarnos a tu equipo</span>
      {accesos === null ? (
        <div className="flex flex-wrap items-center gap-2">
          {guardados.map((a) => (
            <span
              key={a.herramienta}
              className="inline-flex items-center gap-1.5 rounded-md bg-muted px-2.5 py-1 text-sm"
            >
              {icono(a.herramienta)}
              {nombre(a.herramienta)}
              <span className="font-mono">{a.codigo}</span>
            </span>
          ))}
          <span className="inline-flex items-center gap-1 text-sm text-emerald-700 dark:text-emerald-400">
            <Check className="size-4" aria-hidden />
            Es el mismo
          </span>
          <Button
            variant="link"
            size="sm"
            className="h-auto p-0"
            onClick={() => alCambiar(guardados.map((a) => ({ ...a })))}
          >
            Cambió
          </Button>
        </div>
      ) : (
        <div className="flex flex-col gap-2">
          {accesos.map((a, i) => (
            <div key={i} className="flex items-center gap-2">
              <Select value={a.herramienta} onValueChange={(v) => cambiar(i, { herramienta: v })}>
                <SelectTrigger className="w-40" aria-label="Programa">
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  {herramientas.map(([valor, titulo]) => (
                    <SelectItem key={valor} value={valor}>
                      {titulo}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
              <Input
                className="flex-1 font-mono"
                aria-label={`ID de ${nombre(a.herramienta)}`}
                placeholder="123 456 789"
                maxLength={60}
                value={a.codigo}
                onChange={(e) => cambiar(i, { codigo: e.target.value })}
              />
              <Button
                variant="ghost"
                size="icon"
                className="size-8"
                aria-label={`Quitar ${nombre(a.herramienta)}`}
                onClick={() => alCambiar(accesos.filter((_, j) => j !== i))}
              >
                <Trash2 aria-hidden />
              </Button>
            </div>
          ))}
          <div className="flex gap-2">
            {accesos.length < herramientas.length && (
              <Button
                variant="outline"
                size="sm"
                onClick={() => {
                  const usadas = new Set(accesos.map((a) => a.herramienta))
                  const libre = herramientas.find(([v]) => !usadas.has(v))?.[0] ?? ''
                  alCambiar([...accesos, { herramienta: libre, codigo: '' }])
                }}
              >
                <Plus aria-hidden />
                Agregar otro
              </Button>
            )}
            {guardados.length > 0 && (
              <Button variant="ghost" size="sm" onClick={() => alCambiar(null)}>
                Dejar los de antes
              </Button>
            )}
          </div>
        </div>
      )}
      {error && <p className="text-sm text-destructive">{error}</p>}
    </section>
  )
}

/** Cuánto tarda TI en responder, según la prioridad con la que entra la categoría */
function PlazoDeRespuesta({
  categoria,
  horas,
}: {
  categoria: CategoriaFormulario
  horas: Record<string, number>
}) {
  const prioridad = PRIORIDADES.find((p) => p.valor === categoria.prioridad)
  const h = categoria.prioridad ? horas[categoria.prioridad] : undefined
  if (!prioridad || !h) return null
  const tiempo =
    h < 24
      ? `${h} ${h === 1 ? 'hora hábil' : 'horas hábiles'}`
      : `${Math.round(h / 24)} ${h < 48 ? 'día hábil' : 'días hábiles'}`
  return (
    <p className="flex items-start gap-2 rounded-lg bg-muted/60 px-3 py-2.5 text-sm text-pretty">
      <Clock className="mt-0.5 size-4 shrink-0 text-muted-foreground" aria-hidden />
      <span>
        Prioridad {prioridad.titulo.toLowerCase()}: TI te responde en menos de {tiempo}. Cuando lo
        resuelvan, solo confirmas si quedó bien.
      </span>
    </p>
  )
}

function Creado({
  creado,
  alOtro,
  alVer,
}: {
  creado: { id: number; codigo: string }
  alOtro: () => void
  alVer: () => void
}) {
  const detalle = useQuery(consultaTicket(String(creado.id)))
  const asignado = detalle.data?.ticket.asignado
  return (
    <div className="flex flex-col items-center gap-1 py-4 text-center" role="status">
      <span className="mb-2 grid size-11 place-items-center rounded-full bg-emerald-500/15 text-emerald-700 dark:text-emerald-400">
        <Check className="size-5" aria-hidden />
      </span>
      <p className="font-medium">{creado.codigo} registrado</p>
      <p className="text-sm text-muted-foreground">
        {asignado
          ? `Lo atiende ${asignado}.`
          : 'TI ya lo tiene en su bandeja y lo asigna en breve.'}
      </p>
      <p className="text-sm text-muted-foreground">
        Te avisamos por correo y Teams cuando te respondan.
      </p>
      <div className="mt-4 flex gap-2">
        <Button variant="outline" onClick={alOtro}>
          Crear otro
        </Button>
        <Button onClick={alVer}>Ver mi ticket</Button>
      </div>
    </div>
  )
}
