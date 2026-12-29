import { useEffect, useRef, useState } from 'react'
import { useQuery, useQueryClient } from '@tanstack/react-query'
import { toast } from 'sonner'
import { Camera, Star, X } from 'lucide-react'
import { Button } from '@/components/ui/button'
import { Label } from '@/components/ui/label'
import { Skeleton } from '@/components/ui/skeleton'
import { Textarea } from '@/components/ui/textarea'
import { useConfirmar } from '@/compartido/confirmar'
import { ElegirFotos } from '@/compartido/elegir-fotos'
import { fotoNueva, type FotoNueva } from '@/compartido/fotos'
import { VisorFotos, type FotoDelVisor } from '@/compartido/visor-fotos'
import { api, ErrorApi, urlApi } from '@/nucleo/api'
import { fecha } from '@/nucleo/formato'
import { useSesion } from '@/nucleo/sesion'
import { Seleccion } from '@/compartido/seleccion'
import { cn } from '@/lib/utils'
import {
  API_EQUIPOS,
  CATEGORIAS_EVIDENCIA,
  CATEGORIAS_SUGERIDAS,
  EVENTOS_AL_SUBIR,
  EVENTOS_EVIDENCIA,
  MAXIMO_POR_CATEGORIA,
  sirveDePerfil,
  type Evidencia,
} from './modelo'
import { Tarjeta } from './tarjeta'

/** Una foto por subir, con la categoría que se le eligió y, si falló, por qué */
interface PorSubir extends FotoNueva {
  categoria: string
  error?: string
}

const nombreCategoria = (c: string) => CATEGORIAS_EVIDENCIA[c] ?? c
const nombreEvento = (e: string) => EVENTOS_EVIDENCIA[e] ?? e
const fechaHora = (iso: string) => `${fecha(iso)} ${iso.slice(11, 16)}`.trim()

/**
 * Pestaña Evidencias: las fotos del equipo por evento, con filtro, visor a pantalla completa y subida de varias
 * fotos a la vez, cada una con su categoría.
 */
export function EvidenciasEquipo({ etiqueta }: { etiqueta: string }) {
  const { puede } = useSesion()
  const puedeSubir = puede('inventario.equipos.crear') || puede('inventario.equipos.editar')
  const puedeEliminar = puede('inventario.equipos.editar')
  const ruta = `${API_EQUIPOS}/${encodeURIComponent(etiqueta)}/evidencias`
  const clave = ['equipos', 'evidencias', etiqueta]
  const queryClient = useQueryClient()
  const lista = useQuery({ queryKey: clave, queryFn: () => api.get<Evidencia[]>(ruta) })
  const [confirmar, dialogoConfirmar] = useConfirmar()

  const [filtro, setFiltro] = useState('todas')
  const [visor, setVisor] = useState<number | null>(null)
  const [subiendo, setSubiendo] = useState(false)

  const evidencias = lista.data ?? []
  const presentes = new Set(evidencias.map((e) => e.categoria))
  const faltan = CATEGORIAS_SUGERIDAS.filter((c) => !presentes.has(c))
  const eventos = Object.keys(EVENTOS_EVIDENCIA).filter((e) =>
    evidencias.some((f) => f.tipoEvento === e),
  )
  const grupos = eventos
    .filter((e) => filtro === 'todas' || filtro === e)
    .map((e) => ({ evento: e, fotos: evidencias.filter((f) => f.tipoEvento === e) }))
  const visibles = grupos.flatMap((g) => g.fotos)

  const fotosDelVisor: FotoDelVisor[] = visibles.map((f) => ({
    url: urlApi(`${ruta}/${f.id}/archivo`),
    titulo: `${nombreCategoria(f.categoria)} · ${nombreEvento(f.tipoEvento)}`,
    detalle: [
      `Subida el ${fechaHora(f.creadoEn)}${f.creadoPor ? ` por ${f.creadoPor}` : ''}`,
      f.notas,
    ]
      .filter(Boolean)
      .join(' · '),
    nombre: f.nombreOriginal ?? `${etiqueta}-${f.id}.jpg`,
  }))

  const eliminar = async (indice: number) => {
    const foto = visibles[indice]
    const si = await confirmar({
      titulo: 'Eliminar foto',
      mensaje: `Se borrará la foto «${nombreCategoria(foto.categoria)}» de ${nombreEvento(foto.tipoEvento)}.`,
      textoConfirmar: 'Eliminar',
      peligroso: true,
    })
    if (!si) {
      return
    }
    try {
      await api.delete(`${ruta}/${foto.id}`)
      queryClient.setQueryData<Evidencia[]>(clave, (previas) =>
        previas?.filter((e) => e.id !== foto.id),
      )
      void queryClient.invalidateQueries({ queryKey: ['equipos', 'detalle', etiqueta] })
      setVisor(visibles.length <= 1 ? null : Math.min(indice, visibles.length - 2))
      toast.success('Foto eliminada.')
    } catch (error) {
      toast.error(ErrorApi.desde(error).message)
    }
  }

  /** Usar la foto como la del equipo o, si ya lo era, volver a la del modelo */
  const marcarPerfil = async (foto: Evidencia) => {
    try {
      if (foto.esPerfil) {
        await api.delete(`${ruta}/perfil`)
      } else {
        await api.put(`${ruta}/${foto.id}/perfil`, {})
      }
      queryClient.setQueryData<Evidencia[]>(clave, (previas) =>
        previas?.map((e) => ({ ...e, esPerfil: e.id === foto.id && !foto.esPerfil })),
      )
      void queryClient.invalidateQueries({ queryKey: ['equipos', 'detalle', etiqueta] })
      toast.success(
        foto.esPerfil ? 'El equipo vuelve a la foto de su modelo.' : 'Es la foto del equipo.',
      )
    } catch (error) {
      toast.error(ErrorApi.desde(error).message)
    }
  }

  return (
    <Tarjeta
      titulo="Evidencias"
      subtitulo={
        lista.data &&
        [
          `${evidencias.length} ${evidencias.length === 1 ? 'foto' : 'fotos'}`,
          faltan.length
            ? `faltan las sugeridas: ${faltan.map(nombreCategoria).join(', ')}`
            : 'tiene las fotos sugeridas',
        ].join(' · ')
      }
      acciones={
        puedeSubir && (
          <Button
            size="sm"
            variant={subiendo ? 'outline' : 'default'}
            onClick={() => setSubiendo((s) => !s)}
          >
            {subiendo ? 'Cerrar' : 'Agregar fotos'}
          </Button>
        )
      }
    >
      {subiendo && (
        <SubirFotos
          ruta={ruta}
          existentes={evidencias}
          faltan={faltan}
          alTerminar={({ cerrar }) => {
            void queryClient.invalidateQueries({ queryKey: clave })
            void queryClient.invalidateQueries({ queryKey: ['equipos', 'detalle', etiqueta] })
            if (cerrar) {
              setSubiendo(false)
            }
          }}
        />
      )}

      {lista.isError ? (
        <p className="text-sm text-muted-foreground">{ErrorApi.desde(lista.error).message}</p>
      ) : !lista.data ? (
        <div className="grid grid-cols-3 gap-3 sm:grid-cols-6">
          {Array.from({ length: 6 }, (_, i) => (
            <Skeleton key={i} className="aspect-square rounded-lg" />
          ))}
        </div>
      ) : evidencias.length === 0 ? (
        <div className="flex flex-col items-center gap-2 py-8 text-center">
          <span className="grid size-10 place-items-center rounded-full bg-muted text-muted-foreground">
            <Camera className="size-5" aria-hidden />
          </span>
          <p className="text-sm font-medium">Sin fotos todavía</p>
          <p className="max-w-xs text-xs text-pretty text-muted-foreground">
            Sube al menos las sugeridas: frontal, trasera y el número de serie.
          </p>
        </div>
      ) : (
        <>
          {puedeSubir && (
            <p className="mb-3 text-xs text-pretty text-muted-foreground">
              Marca con la estrella la foto que representa al equipo. Si no marcas ninguna, se usa
              la de su modelo.
            </p>
          )}
          {eventos.length > 1 && (
            <div
              className="mb-1 flex flex-wrap gap-1.5"
              role="group"
              aria-label="Filtrar por evento"
            >
              {['todas', ...eventos].map((e) => (
                <button
                  key={e}
                  type="button"
                  aria-pressed={filtro === e}
                  onClick={() => setFiltro(e)}
                  className={cn(
                    'rounded-full border px-3 py-1 text-xs transition-colors max-md:h-10 max-md:px-3.5 max-md:text-sm',
                    filtro === e
                      ? 'border-primary bg-primary text-primary-foreground'
                      : 'bg-background hover:bg-muted',
                  )}
                >
                  {e === 'todas' ? 'Todas' : nombreEvento(e)}
                </button>
              ))}
            </div>
          )}
          {grupos.map(({ evento, fotos }) => (
            <div key={evento}>
              <h3 className="mt-4 mb-2 text-xs font-semibold text-muted-foreground">
                {nombreEvento(evento)}
              </h3>
              <ul className="grid grid-cols-3 gap-3 sm:grid-cols-4 lg:grid-cols-6">
                {fotos.map((f) => (
                  <li key={f.id} className="relative min-w-0">
                    <button
                      type="button"
                      className="block w-full overflow-hidden rounded-lg outline-1 -outline-offset-1 outline-black/10 transition-opacity hover:opacity-85 focus-visible:outline-2 focus-visible:outline-ring dark:outline-white/10"
                      onClick={() => setVisor(visibles.indexOf(f))}
                      aria-label={`Ver ${nombreCategoria(f.categoria)} de ${nombreEvento(f.tipoEvento)}`}
                    >
                      <img
                        src={urlApi(`${ruta}/${f.id}/archivo`)}
                        alt=""
                        loading="lazy"
                        className="aspect-square w-full bg-muted object-cover"
                      />
                    </button>
                    {puedeSubir && sirveDePerfil(f.mimeType) && (
                      <Estrella
                        marcada={f.esPerfil}
                        etiqueta={`Usar ${nombreCategoria(f.categoria)} de ${nombreEvento(f.tipoEvento)} como foto del equipo`}
                        alPulsar={() => void marcarPerfil(f)}
                      />
                    )}
                    <p className="mt-1 truncate text-xs font-medium">
                      {nombreCategoria(f.categoria)}
                    </p>
                    {f.notas && (
                      <p className="truncate text-xs text-muted-foreground" title={f.notas}>
                        {f.notas}
                      </p>
                    )}
                  </li>
                ))}
              </ul>
            </div>
          ))}
        </>
      )}

      <VisorFotos
        fotos={fotosDelVisor}
        indice={visor}
        alCambiar={setVisor}
        alEliminar={puedeEliminar ? eliminar : undefined}
        accion={(i) => {
          const foto = visibles[i]
          return puedeSubir && sirveDePerfil(foto.mimeType)
            ? {
                texto: foto.esPerfil ? 'Usar la del modelo' : 'Usar como foto del equipo',
                icono: <Star className={cn(foto.esPerfil && 'fill-current')} aria-hidden />,
                alPulsar: () => void marcarPerfil(foto),
              }
            : null
        }}
      />
      {dialogoConfirmar}
    </Tarjeta>
  )
}

/** La estrella sobre una foto: la que representa al equipo */
function Estrella({
  marcada,
  etiqueta,
  alPulsar,
  disabled,
}: {
  marcada: boolean
  etiqueta: string
  alPulsar: () => void
  disabled?: boolean
}) {
  return (
    <button
      type="button"
      aria-pressed={marcada}
      aria-label={etiqueta}
      title={marcada ? 'Es la foto del equipo' : 'Usar como foto del equipo'}
      onClick={alPulsar}
      disabled={disabled}
      className={cn(
        'absolute top-1.5 left-1.5 grid size-7 place-items-center rounded-full shadow-sm transition-colors after:absolute after:-inset-1.5 focus-visible:outline-2 focus-visible:outline-ring',
        marcada
          ? 'bg-primary text-primary-foreground'
          : 'bg-background/90 text-muted-foreground hover:text-primary',
      )}
    >
      <Star className={cn('size-4', marcada && 'fill-current')} aria-hidden />
    </button>
  )
}

/** Elegir varias fotos (arrastrar, pegar, cámara), ponerle a cada una su categoría y subirlas */
function SubirFotos({
  ruta,
  existentes,
  faltan,
  alTerminar,
}: {
  ruta: string
  existentes: Evidencia[]
  faltan: string[]
  alTerminar: (resultado: { cerrar: boolean }) => void
}) {
  const [evento, setEvento] = useState<string>('INSPECCION')
  const [fotos, setFotos] = useState<PorSubir[]>([])
  const [notas, setNotas] = useState('')
  const [guardando, setGuardando] = useState(false)
  /** La que se usará como foto del equipo, si se marca alguna */
  const [perfil, setPerfil] = useState<string | null>(null)
  const vistas = useRef(fotos)
  useEffect(() => {
    vistas.current = fotos
  }, [fotos])

  // Al cerrar el panel se liberan las vistas previas
  useEffect(() => () => vistas.current.forEach((f) => URL.revokeObjectURL(f.vista)), [])

  const agregar = (archivos: File[]) =>
    setFotos((previas) => {
      // Cada foto nueva toma la primera sugerida que aún falta (ni subida ni elegida); si no, "Otro"
      const usadas = new Set(previas.map((f) => f.categoria))
      return [
        ...previas,
        ...archivos.map((archivo) => {
          const categoria = faltan.find((c) => !usadas.has(c)) ?? 'OTRO'
          usadas.add(categoria)
          return { ...fotoNueva(archivo), categoria }
        }),
      ]
    })

  const quitar = (clave: string) =>
    setFotos((previas) => {
      const quitada = previas.find((f) => f.clave === clave)
      if (quitada) {
        URL.revokeObjectURL(quitada.vista)
      }
      return previas.filter((f) => f.clave !== clave)
    })

  const cambiarCategoria = (clave: string, categoria: string) =>
    setFotos((previas) =>
      previas.map((f) => (f.clave === clave ? { ...f, categoria, error: undefined } : f)),
    )

  /** Respeta el máximo por categoría y evento antes de enviar: marca las que no caben */
  const conLimite = (lista: PorSubir[]): PorSubir[] => {
    const cuenta: Record<string, number> = {}
    existentes
      .filter((e) => e.tipoEvento === evento)
      .forEach((e) => (cuenta[e.categoria] = (cuenta[e.categoria] ?? 0) + 1))
    return lista.map((f) => {
      cuenta[f.categoria] = (cuenta[f.categoria] ?? 0) + 1
      return cuenta[f.categoria] > MAXIMO_POR_CATEGORIA
        ? {
            ...f,
            error: `Ya hay ${MAXIMO_POR_CATEGORIA} fotos de ${nombreCategoria(f.categoria)} en ${nombreEvento(evento)}: elige otra categoría.`,
          }
        : { ...f, error: undefined }
    })
  }

  const subir = async () => {
    const revisadas = conLimite(fotos)
    if (revisadas.some((f) => f.error)) {
      setFotos(revisadas)
      return
    }
    setGuardando(true)
    const quedan: PorSubir[] = []
    let subidas = 0
    let sinPerfil: string | null = null
    for (const foto of revisadas) {
      const datos = new FormData()
      datos.append('archivo', foto.archivo)
      datos.append('categoria', foto.categoria)
      datos.append('tipoEvento', evento)
      if (notas.trim()) {
        datos.append('notas', notas.trim())
      }
      try {
        const subida = await api.post<Evidencia>(ruta, datos)
        URL.revokeObjectURL(foto.vista)
        subidas++
        if (foto.clave === perfil) {
          // La foto ya quedó subida: si esto falla no se reenvía, se avisa
          await api
            .put(`${ruta}/${subida.id}/perfil`, {})
            .catch((error) => (sinPerfil = ErrorApi.desde(error).message))
        }
      } catch (error) {
        const e = ErrorApi.desde(error)
        quedan.push({ ...foto, error: Object.values(e.errores)[0] ?? e.message })
      }
    }
    setFotos(quedan)
    setGuardando(false)
    if (subidas) {
      toast.success(subidas === 1 ? 'Foto subida.' : `${subidas} fotos subidas.`)
      if (sinPerfil) toast.error(sinPerfil)
      if (quedan.length === 0) {
        setNotas('')
      }
      alTerminar({ cerrar: quedan.length === 0 })
    }
  }

  return (
    <div className="mb-4 flex flex-col gap-3 rounded-lg border bg-muted/40 p-3 sm:p-4">
      <div className="flex flex-wrap items-center gap-2 text-sm">
        <Label htmlFor="evidencia-evento">Evento</Label>
        <Seleccion
          id="evidencia-evento"
          tamano="sm"
          className="w-auto"
          valor={evento}
          alCambiar={(valor) => {
            setEvento(valor)
            setFotos((previas) => previas.map((f) => ({ ...f, error: undefined })))
          }}
          opciones={EVENTOS_AL_SUBIR.map((e) => ({ valor: e, titulo: nombreEvento(e) }))}
        />
        <span className="text-xs text-muted-foreground">uno para todas las fotos</span>
      </div>

      <ElegirFotos
        alElegir={agregar}
        alRechazar={(motivo) => toast.error(motivo)}
        deshabilitado={guardando}
      />

      {fotos.length > 0 && (
        <>
          <ul className="grid grid-cols-3 gap-3 sm:grid-cols-4 lg:grid-cols-6">
            {fotos.map((f) => (
              <li key={f.clave} className="min-w-0">
                <div className="relative">
                  <img
                    src={f.vista}
                    alt={f.archivo.name}
                    className={cn(
                      'aspect-square w-full rounded-lg object-cover outline-1 -outline-offset-1 outline-black/10 dark:outline-white/10',
                      f.error && 'outline-2 outline-destructive',
                    )}
                  />
                  {sirveDePerfil(f.archivo.type) && (
                    <Estrella
                      marcada={perfil === f.clave}
                      etiqueta={`Usar ${f.archivo.name} como foto del equipo`}
                      alPulsar={() => setPerfil(perfil === f.clave ? null : f.clave)}
                      disabled={guardando}
                    />
                  )}
                  <button
                    type="button"
                    className="absolute top-1.5 right-1.5 grid size-7 place-items-center rounded-full bg-background/90 shadow-sm after:absolute after:-inset-1.5 hover:text-destructive"
                    aria-label={`Quitar ${f.archivo.name}`}
                    onClick={() => quitar(f.clave)}
                    disabled={guardando}
                  >
                    <X className="size-4" aria-hidden />
                  </button>
                </div>
                <Seleccion
                  aria-label={`Categoría de ${f.archivo.name}`}
                  tamano="sm"
                  className="mt-1.5 text-xs"
                  valor={f.categoria}
                  alCambiar={(valor) => cambiarCategoria(f.clave, valor)}
                  disabled={guardando}
                  opciones={Object.entries(CATEGORIAS_EVIDENCIA).map(([valor, nombre]) => ({
                    valor,
                    titulo: nombre,
                  }))}
                />
                {f.error && <p className="mt-1 text-xs text-destructive">{f.error}</p>}
              </li>
            ))}
          </ul>

          <div className="flex flex-col gap-1.5">
            <Label htmlFor="evidencia-notas">
              Notas{' '}
              <span className="font-normal text-muted-foreground">(opcional, para todas)</span>
            </Label>
            <Textarea
              id="evidencia-notas"
              rows={2}
              maxLength={1000}
              value={notas}
              onChange={(e) => setNotas(e.target.value)}
              placeholder="Por ejemplo: rayón en la tapa, bisagra floja"
            />
          </div>

          <div className="flex justify-end">
            <Button onClick={subir} disabled={guardando}>
              {guardando
                ? 'Subiendo…'
                : fotos.length === 1
                  ? 'Subir 1 foto'
                  : `Subir ${fotos.length} fotos`}
            </Button>
          </div>
        </>
      )}
    </div>
  )
}
