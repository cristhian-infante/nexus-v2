import { useState } from 'react'
import { ChevronDown, Pencil, Plus, Trash2 } from 'lucide-react'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { Popover, PopoverContent, PopoverTrigger } from '@/components/ui/popover'
import { Switch } from '@/components/ui/switch'
import { Textarea } from '@/components/ui/textarea'
import { useConfirmar } from '@/compartido/confirmar'
import { useGuardar } from '@/compartido/guardar'
import { Campo } from '@/compartido/panel'
import { Seleccion } from '@/compartido/seleccion'
import { Encabezado } from '@/diseno/encabezado'
import { cn } from '@/lib/utils'
import { IconoCategoria } from '@/modulos/soporte/tickets/piezas'
import { api } from '@/nucleo/api'
import { useAbierto, useAlMomento, useCatalogosDeSoporte } from './datos'
import {
  alMover,
  API_SOPORTE,
  partesDe,
  sinQuienReciba,
  type CatalogosDeSoporte,
  type Categoria,
  type Parte,
  type Responsable,
  type Tecnico,
  type Valor,
} from './modelo'
import { CabeceraDePanel, Etiqueta, FilaDeLista, ListaYPanel, Mover } from './piezas'

const API = `${API_SOPORTE}/categorias`
const opciones = (valores: Valor[]) => valores.map((v) => ({ valor: v.value, titulo: v.label }))

/** Lo que pide el servidor para guardar una categoría */
const datosDe = (c: Omit<Categoria, 'id' | 'ticketsCount'>) => ({
  nombre: c.nombre.trim(),
  descripcion: c.descripcion?.trim() || null,
  grupo: c.grupo,
  pregunta: c.pregunta || null,
  prioridadDefecto: c.prioridadDefecto,
  icono: c.icono,
  orden: c.orden,
  estado: c.estado,
})

/** Las palabras de cada pregunta: el módulo de SIGA o la aplicación */
const PARTES: Record<
  string,
  { ruta: string; titulo: string; uno: string; varios: string; aviso: string }
> = {
  modulo_siga: {
    ruta: 'modulos-siga',
    titulo: 'Módulos',
    uno: 'módulo',
    varios: 'módulos',
    aviso: 'Al reportar se pregunta por el módulo.',
  },
  aplicacion: {
    ruta: 'aplicaciones',
    titulo: 'Aplicaciones',
    uno: 'aplicación',
    varios: 'aplicaciones',
    aviso: 'Al reportar se pregunta por la aplicación.',
  },
}

/** Qué se puede reportar: las categorías de los tickets, como las ve quien reporta */
export function CategoriasDeTickets() {
  const { id, abrir } = useAbierto()
  const { data, error } = useCatalogosDeSoporte()
  const abierta = data?.categorias.find((c) => c.id === id) ?? null
  const olvidadas = data ? new Set(sinQuienReciba(data).map((c) => c.id)) : null

  return (
    <>
      <Encabezado titulo="Qué se puede reportar" detalle={data?.categorias.length}>
        <Button size="sm" className="h-8" onClick={() => abrir('nuevo')}>
          <Plus aria-hidden />
          Nueva categoría
        </Button>
      </Encabezado>
      <ListaYPanel
        nombre="Categorías"
        error={error}
        cargando={!data}
        sinElegir="Elige una categoría para cambiarla."
        alCerrar={() => abrir(undefined)}
        panel={
          data && (abierta || id === 'nuevo') ? (
            <PanelDeCategoria
              key={id}
              datos={data}
              categoria={abierta}
              alAbrir={abrir}
              alCerrar={() => abrir(undefined)}
            />
          ) : null
        }
      >
        {data?.opciones.grupos.map((g) => {
          const lista = data.categorias.filter((c) => c.grupo === g.value)
          if (!lista.length) return null
          return (
            <section key={g.value} aria-label={g.label}>
              <h2 className="px-4 pt-3 pb-1.5 text-xs text-muted-foreground">{g.label}</h2>
              <ul className="divide-y border-y">
                {lista.map((c) => {
                  const partes = partesDe(data, c.pregunta)?.filter((p) => p.estado).length
                  const palabras = c.pregunta ? PARTES[c.pregunta] : null
                  return (
                    <li key={c.id}>
                      <FilaDeLista
                        abierta={c.id === id}
                        activa={c.estado}
                        icono={<IconoCategoria icono={c.icono} className="size-4.5" />}
                        nombre={c.nombre}
                        detalle={c.descripcion}
                        alAbrir={() => abrir(c.id)}
                      >
                        <span className="hidden shrink-0 text-xs text-muted-foreground tabular-nums sm:block">
                          {palabras
                            ? `${partes} ${partes === 1 ? palabras.uno : palabras.varios}`
                            : c.ticketsCount > 0 &&
                              `${c.ticketsCount} ${c.ticketsCount === 1 ? 'ticket' : 'tickets'}`}
                        </span>
                        {olvidadas?.has(c.id) && <Etiqueta aviso>Nadie la recibe</Etiqueta>}
                      </FilaDeLista>
                    </li>
                  )
                })}
              </ul>
            </section>
          )
        })}
      </ListaYPanel>
    </>
  )
}

function PanelDeCategoria({
  datos,
  categoria,
  alAbrir,
  alCerrar,
}: {
  datos: CatalogosDeSoporte
  categoria: Categoria | null
  alAbrir: (id: number) => void
  alCerrar: () => void
}) {
  const [verPartes, setVerPartes] = useState(false)
  const alMomento = useAlMomento()
  const partes = categoria && partesDe(datos, categoria.pregunta)
  const palabras = categoria?.pregunta ? PARTES[categoria.pregunta] : null

  return (
    <div className="flex min-h-0 flex-1 flex-col">
      <CabeceraDePanel titulo={categoria?.nombre ?? 'Nueva categoría'} alCerrar={alCerrar}>
        {categoria && (
          <Switch
            aria-label="Se ofrece al reportar"
            title="Se ofrece al reportar"
            checked={categoria.estado}
            onCheckedChange={(si) =>
              void alMomento(
                () => api.patch(`${API}/${categoria.id}/estado`),
                si ? 'Se vuelve a ofrecer al reportar' : 'Ya no se ofrece al reportar',
              )
            }
          />
        )}
      </CabeceraDePanel>
      {partes && palabras && (
        <nav aria-label="Partes de la categoría" className="flex gap-1 border-b p-2">
          {[false, true].map((v) => (
            <button
              key={String(v)}
              type="button"
              aria-current={verPartes === v ? 'page' : undefined}
              onClick={() => setVerPartes(v)}
              className={cn(
                'rounded-md px-3 py-1.5 text-sm transition-colors',
                verPartes === v
                  ? 'bg-accent font-medium text-accent-foreground'
                  : 'text-muted-foreground hover:bg-muted hover:text-foreground',
              )}
            >
              {v ? `${palabras.titulo} (${partes.length})` : 'Datos'}
            </button>
          ))}
        </nav>
      )}
      {verPartes && partes && categoria?.pregunta ? (
        <PartesDeCategoria datos={datos} pregunta={categoria.pregunta} partes={partes} />
      ) : (
        <DatosDeCategoria
          datos={datos}
          categoria={categoria}
          alCrear={alAbrir}
          alCerrar={alCerrar}
        />
      )}
    </div>
  )
}

function DatosDeCategoria({
  datos,
  categoria,
  alCrear,
  alCerrar,
}: {
  datos: CatalogosDeSoporte
  categoria: Categoria | null
  alCrear: (id: number) => void
  alCerrar: () => void
}) {
  const { guardando, errores, guardar } = useGuardar('catalogos', 'tickets')
  const alMomento = useAlMomento()
  const [confirmar, dialogo] = useConfirmar()
  const [moviendo, setMoviendo] = useState(false)
  const [v, setV] = useState(() => ({
    nombre: categoria?.nombre ?? '',
    descripcion: categoria?.descripcion ?? '',
    grupo: categoria?.grupo ?? 'soporte',
    pregunta: categoria?.pregunta ?? '',
    prioridadDefecto: categoria?.prioridadDefecto ?? 'media',
    icono: categoria?.icono ?? 'tag',
  }))
  const poner = (cambio: Partial<typeof v>) => setV((p) => ({ ...p, ...cambio }))
  const grupo = datos.categorias.filter((c) => c.grupo === categoria?.grupo)
  const indice = grupo.findIndex((c) => c.id === categoria?.id)

  const enviar = async () => {
    const cuerpo = datosDe({
      ...v,
      // Una nueva va al final de su grupo, pero antes de "Otros" (99)
      orden:
        categoria?.orden ??
        Math.max(
          0,
          ...datos.categorias
            .filter((c) => c.grupo === v.grupo && c.orden < 99)
            .map((c) => c.orden),
        ) + 1,
      estado: categoria?.estado ?? true,
    })
    if (categoria) {
      await guardar(() => api.put(`${API}/${categoria.id}`, cuerpo), 'Categoría guardada')
    } else {
      const r = await guardar(() => api.post<{ id: number }>(API, cuerpo), 'Categoría creada')
      if (r) alCrear(r.respuesta.id)
    }
  }

  const mover = async (paso: 1 | -1) => {
    setMoviendo(true)
    await alMomento(async () => {
      for (const { fila, orden } of alMover(grupo, indice, paso))
        await api.put(`${API}/${fila.id}`, datosDe({ ...fila, orden }))
    }, 'Orden guardado')
    setMoviendo(false)
  }

  const eliminar = async () => {
    if (!categoria) return
    const si = await confirmar({
      titulo: `Eliminar ${categoria.nombre}`,
      mensaje: 'Nadie la ha usado todavía. No se puede deshacer.',
      textoConfirmar: 'Eliminar',
      peligroso: true,
    })
    if (si && (await alMomento(() => api.delete(`${API}/${categoria.id}`), 'Categoría eliminada')))
      alCerrar()
  }

  return (
    <form
      noValidate
      className="flex min-h-0 flex-1 flex-col"
      onSubmit={(e) => {
        e.preventDefault()
        void enviar()
      }}
    >
      <div className="flex min-h-0 flex-1 flex-col gap-4 overflow-y-auto p-4">
        <div className="rounded-lg bg-muted p-3">
          <p className="mb-2 text-xs text-muted-foreground">Así lo ve quien reporta</p>
          <div className="flex items-start gap-3 rounded-lg border bg-card p-3 text-sm">
            <IconoCategoria icono={v.icono} className="mt-0.5 size-4 text-primary" />
            <span className="min-w-0">
              <span className="block font-medium break-words">{v.nombre || '…'}</span>
              <span className="mt-0.5 block text-xs text-pretty break-words text-muted-foreground">
                {v.descripcion}
              </span>
            </span>
          </div>
        </div>
        <Campo etiqueta="Nombre" htmlFor="cat-nombre" error={errores.nombre}>
          <Input
            id="cat-nombre"
            value={v.nombre}
            maxLength={100}
            autoFocus={!categoria}
            onChange={(e) => poner({ nombre: e.target.value })}
          />
        </Campo>
        <Campo etiqueta="Explicación" htmlFor="cat-descripcion" error={errores.descripcion}>
          <Textarea
            id="cat-descripcion"
            value={v.descripcion}
            maxLength={255}
            placeholder="Con qué problemas se elige"
            onChange={(e) => poner({ descripcion: e.target.value })}
          />
        </Campo>
        <div className="grid gap-4 sm:grid-cols-2">
          <Campo etiqueta="Tipo" htmlFor="cat-grupo" error={errores.grupo}>
            <Seleccion
              id="cat-grupo"
              valor={v.grupo}
              opciones={opciones(datos.opciones.grupos)}
              alCambiar={(grupo) => poner({ grupo })}
            />
          </Campo>
          <Campo
            etiqueta="Prioridad al crear"
            htmlFor="cat-prioridad"
            error={errores.prioridadDefecto}
          >
            <Seleccion
              id="cat-prioridad"
              valor={v.prioridadDefecto}
              opciones={opciones(datos.opciones.prioridades)}
              alCambiar={(prioridadDefecto) => poner({ prioridadDefecto })}
            />
          </Campo>
        </div>
        <Campo etiqueta="Al reportar se pregunta" htmlFor="cat-pregunta" error={errores.pregunta}>
          <Seleccion
            id="cat-pregunta"
            valor={v.pregunta}
            opciones={[{ valor: '', titulo: 'Nada más' }, ...opciones(datos.opciones.preguntas)]}
            alCambiar={(pregunta) => poner({ pregunta })}
          />
        </Campo>
        <Campo etiqueta="Ícono" error={errores.icono}>
          <div role="group" aria-label="Ícono" className="flex flex-wrap gap-1.5">
            {datos.opciones.iconos.map((icono) => (
              <button
                key={icono}
                type="button"
                aria-label={icono}
                aria-pressed={v.icono === icono}
                onClick={() => poner({ icono })}
                className={cn(
                  'grid size-10 place-items-center rounded-lg border transition-colors',
                  v.icono === icono
                    ? 'border-primary bg-accent text-primary ring-1 ring-primary'
                    : 'text-muted-foreground hover:bg-muted',
                )}
              >
                <IconoCategoria icono={icono} className="size-4.5" />
              </button>
            ))}
          </div>
        </Campo>
        {categoria && grupo.length > 1 && (
          <div className="flex items-center gap-3 text-sm">
            <Mover
              nombre={categoria.nombre}
              indice={indice}
              cuantos={grupo.length}
              ocupado={moviendo}
              alMover={(paso) => void mover(paso)}
            />
            <span className="text-muted-foreground">
              Aparece en el puesto {indice + 1} de {grupo.length}
            </span>
          </div>
        )}
      </div>
      <footer className="flex items-center gap-3 border-t p-3">
        {categoria && categoria.ticketsCount === 0 && (
          <Button
            type="button"
            variant="ghost"
            size="sm"
            className="text-destructive"
            onClick={() => void eliminar()}
          >
            <Trash2 aria-hidden />
            Eliminar
          </Button>
        )}
        {!!categoria?.ticketsCount && (
          <p className="min-w-0 text-xs text-pretty text-muted-foreground">
            Ya tiene tickets: se puede dejar de ofrecer, no eliminar.
          </p>
        )}
        <Button type="submit" size="sm" className="ml-auto" disabled={guardando}>
          {guardando ? 'Guardando…' : categoria ? 'Guardar' : 'Crear'}
        </Button>
      </footer>
      {dialogo}
    </form>
  )
}

/** Los módulos de SIGA o las aplicaciones: cuáles se ofrecen y quién recibe sus tickets */
function PartesDeCategoria({
  datos,
  pregunta,
  partes,
}: {
  datos: CatalogosDeSoporte
  pregunta: string
  partes: Parte[]
}) {
  const palabras = PARTES[pregunta]
  const api_ = `${API_SOPORTE}/${palabras.ruta}`
  const esApp = pregunta === 'aplicacion'
  const alMomento = useAlMomento()
  const [editando, setEditando] = useState<number | 'nuevo' | null>(null)

  const cuerpo = (p: Partial<Parte>) => ({
    nombre: p.nombre?.trim(),
    estado: p.estado ?? true,
    // Uno que ya no atiende tickets haría que el servidor rechace el cambio
    responsables: (p.responsables ?? [])
      .map((r) => r.id)
      .filter((id) => datos.tecnicos.some((t) => t.id === id)),
    ...(esApp && {
      descripcion: p.descripcion?.trim() || null,
      plataforma: p.plataforma ?? 'web',
      orden: p.orden ?? Math.max(0, ...partes.map((x) => x.orden ?? 0)) + 1,
    }),
  })

  const formulario = (parte: Parte | null) => (
    <EditarParte
      key={parte?.id ?? 'nuevo'}
      parte={parte}
      uno={palabras.uno}
      plataformas={esApp ? datos.opciones.plataformas : null}
      api_={api_}
      cuerpo={cuerpo}
      alCerrar={() => setEditando(null)}
    />
  )

  return (
    <div className="flex min-h-0 flex-1 flex-col gap-3 overflow-y-auto p-4">
      <p className="text-sm text-pretty text-muted-foreground">
        {palabras.aviso} Si eliges quién lo recibe, el ticket le llega directo.
      </p>
      <ul className="divide-y border-y">
        {partes.map((p) => (
          <li key={p.id} className="py-2">
            <div className="flex items-center gap-2">
              <span
                className={cn(
                  'min-w-0 flex-1 text-sm font-medium break-words',
                  !p.estado && 'text-muted-foreground',
                )}
              >
                {p.nombre}
              </span>
              <QuienRecibe
                parte={p}
                tecnicos={datos.tecnicos}
                alCambiar={(responsables) =>
                  alMomento(
                    () => api.put(`${api_}/${p.id}`, cuerpo({ ...p, responsables })),
                    responsables.length ? 'Guardado: le llegan directo' : 'Guardado: según reparto',
                  )
                }
              />
              <Button
                variant="ghost"
                size="icon"
                className="size-8"
                aria-label={`Editar ${p.nombre}`}
                aria-expanded={editando === p.id}
                onClick={() => setEditando(editando === p.id ? null : p.id)}
              >
                <Pencil aria-hidden />
              </Button>
              <Switch
                aria-label={`Ofrecer ${p.nombre}`}
                checked={p.estado}
                onCheckedChange={(si) =>
                  void alMomento(
                    () => api.patch(`${api_}/${p.id}/estado`),
                    si ? 'Se vuelve a ofrecer' : 'Ya no se ofrece al reportar',
                  )
                }
              />
            </div>
            {editando === p.id && formulario(p)}
          </li>
        ))}
      </ul>
      {editando === 'nuevo' ? (
        formulario(null)
      ) : (
        <Button
          variant="outline"
          size="sm"
          className="self-start"
          onClick={() => setEditando('nuevo')}
        >
          <Plus aria-hidden />
          Agregar {palabras.uno}
        </Button>
      )}
    </div>
  )
}

function QuienRecibe({
  parte,
  tecnicos,
  alCambiar,
}: {
  parte: Parte
  tecnicos: Tecnico[]
  alCambiar: (responsables: Responsable[]) => Promise<unknown>
}) {
  const [guardando, setGuardando] = useState(false)
  const elegidos = parte.responsables
  return (
    <Popover>
      <PopoverTrigger asChild>
        <Button
          variant="outline"
          size="sm"
          className="h-8 max-w-36 min-w-0 shrink justify-between font-normal"
          aria-label={`Quién recibe ${parte.nombre}`}
        >
          <span className="truncate">
            {elegidos.length === 0
              ? 'Según reparto'
              : elegidos.length === 1
                ? elegidos[0].nombre
                : `${elegidos.length} técnicos`}
          </span>
          <ChevronDown className="opacity-60" aria-hidden />
        </Button>
      </PopoverTrigger>
      <PopoverContent align="end" className="w-64 gap-1 p-2">
        {tecnicos.length === 0 && (
          <p className="p-2 text-sm text-muted-foreground">Aún no hay técnicos de TI.</p>
        )}
        {tecnicos.map((t) => {
          const si = elegidos.some((r) => r.id === t.id)
          return (
            <label
              key={t.id}
              className="flex cursor-pointer items-center gap-2.5 rounded-md px-2 py-1.5 text-sm hover:bg-muted"
            >
              <input
                type="checkbox"
                className="size-4 accent-primary"
                checked={si}
                disabled={guardando}
                onChange={() => {
                  setGuardando(true)
                  void alCambiar(
                    si
                      ? elegidos.filter((r) => r.id !== t.id)
                      : [...elegidos, { id: t.id, nombre: t.nombre }],
                  ).finally(() => setGuardando(false))
                }}
              />
              {t.nombre}
            </label>
          )
        })}
        <p className="px-2 pt-1 text-xs text-pretty text-muted-foreground">
          Si marcas varios, le llega al que tenga menos pendientes.
        </p>
      </PopoverContent>
    </Popover>
  )
}

function EditarParte({
  parte,
  uno,
  plataformas,
  api_,
  cuerpo,
  alCerrar,
}: {
  parte: Parte | null
  uno: string
  /** Solo las aplicaciones: dicen qué son y dónde se usan */
  plataformas: Valor[] | null
  api_: string
  cuerpo: (p: Partial<Parte>) => Record<string, unknown>
  alCerrar: () => void
}) {
  const { guardando, errores, guardar } = useGuardar('catalogos', 'tickets')
  const alMomento = useAlMomento()
  const [confirmar, dialogo] = useConfirmar()
  const [v, setV] = useState({
    nombre: parte?.nombre ?? '',
    descripcion: parte?.descripcion ?? '',
    plataforma: parte?.plataforma ?? 'web',
  })

  const enviar = async () => {
    const datos = cuerpo({ ...parte, ...v })
    const r = await guardar<unknown>(
      () => (parte ? api.put(`${api_}/${parte.id}`, datos) : api.post(api_, datos)),
      parte ? 'Guardado' : 'Agregado',
    )
    if (r) alCerrar()
  }
  const eliminar = async () => {
    if (!parte) return
    const si = await confirmar({
      titulo: `Eliminar ${parte.nombre}`,
      mensaje: 'No se puede deshacer.',
      textoConfirmar: 'Eliminar',
      peligroso: true,
    })
    if (si) await alMomento(() => api.delete(`${api_}/${parte.id}`), 'Eliminado')
  }

  return (
    <form
      noValidate
      className="mt-2 flex flex-col gap-3 rounded-lg bg-muted p-3"
      onSubmit={(e) => {
        e.preventDefault()
        void enviar()
      }}
    >
      <Campo etiqueta="Nombre" htmlFor="parte-nombre" error={errores.nombre}>
        <Input
          id="parte-nombre"
          autoFocus
          className="bg-card"
          value={v.nombre}
          maxLength={100}
          onChange={(e) => setV({ ...v, nombre: e.target.value })}
        />
      </Campo>
      {plataformas && (
        <>
          <Campo etiqueta="Para qué sirve" htmlFor="parte-descripcion" error={errores.descripcion}>
            <Input
              id="parte-descripcion"
              className="bg-card"
              value={v.descripcion}
              maxLength={200}
              onChange={(e) => setV({ ...v, descripcion: e.target.value })}
            />
          </Campo>
          <Campo etiqueta="Se usa en" htmlFor="parte-plataforma" error={errores.plataforma}>
            <Seleccion
              id="parte-plataforma"
              className="bg-card"
              valor={v.plataforma}
              opciones={opciones(plataformas)}
              alCambiar={(plataforma) => setV({ ...v, plataforma })}
            />
          </Campo>
        </>
      )}
      <div className="flex items-center gap-2">
        <Button type="submit" size="sm" disabled={guardando}>
          {guardando ? 'Guardando…' : parte ? 'Guardar' : `Agregar ${uno}`}
        </Button>
        <Button type="button" size="sm" variant="ghost" onClick={alCerrar}>
          Cancelar
        </Button>
        {parte && parte.ticketsCount === 0 && (
          <Button
            type="button"
            size="sm"
            variant="ghost"
            className="ml-auto text-destructive"
            onClick={() => void eliminar()}
          >
            <Trash2 aria-hidden />
            Eliminar
          </Button>
        )}
      </div>
      {dialogo}
    </form>
  )
}
