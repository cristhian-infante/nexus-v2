import { useRef, useState } from 'react'
import { useQueryClient } from '@tanstack/react-query'
import { Check, MapPin, Pencil, Trash2, X } from 'lucide-react'
import { toast } from 'sonner'
import { Button } from '@/components/ui/button'
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog'
import { Input } from '@/components/ui/input'
import { Popover, PopoverContent, PopoverTrigger } from '@/components/ui/popover'
import { Switch } from '@/components/ui/switch'
import { useConfirmar } from '@/compartido/confirmar'
import { useGuardar } from '@/compartido/guardar'
import { Campo } from '@/compartido/panel'
import { Seleccion } from '@/compartido/seleccion'
import { Encabezado } from '@/diseno/encabezado'
import { cn } from '@/lib/utils'
import { IconoCategoria } from '@/modulos/soporte/tickets/piezas'
import { api, ErrorApi } from '@/nucleo/api'
import { CONSULTA_SOPORTE, useAlMomento, useCatalogosDeSoporte, useRecargar } from './datos'
import {
  API_SOPORTE,
  aQuienLeLlega,
  avisosDelReparto,
  enLista,
  PARTES,
  partesDe,
  recibe,
  type CatalogosDeSoporte,
  type Tecnico,
} from './modelo'
import { Contenido } from './piezas'
import { QuienRecibe } from './quien-recibe'

/**
 * Marcar casillas seguidas: cada cambio se ve al instante y se guarda en orden, uno detrás de otro (el servidor recibe
 * la cobertura completa del técnico, así que dos a la vez se pisarían).
 */
function useCambioInmediato() {
  const cliente = useQueryClient()
  const recargar = useRecargar()
  const cola = useRef(Promise.resolve())
  const pendientes = useRef(0)

  return (
    cambiar: (d: CatalogosDeSoporte) => CatalogosDeSoporte,
    guardar: (d: CatalogosDeSoporte) => Promise<unknown>,
  ) => {
    const antes = cliente.getQueryData<CatalogosDeSoporte>(CONSULTA_SOPORTE)
    if (!antes) return
    void cliente.cancelQueries({ queryKey: CONSULTA_SOPORTE })
    const nuevo = cambiar(antes)
    cliente.setQueryData(CONSULTA_SOPORTE, nuevo)
    pendientes.current++
    cola.current = cola.current.then(async () => {
      try {
        await guardar(nuevo)
        toast.success('Guardado', { id: 'catalogo-soporte' })
      } catch (e) {
        const error = ErrorApi.desde(e)
        toast.error(Object.values(error.errores)[0] ?? error.message)
      } finally {
        pendientes.current--
        // Lo que quedó en el servidor manda; con otros cambios en camino se espera al último
        if (!pendientes.current) await recargar()
      }
    })
  }
}

const poner = (lista: number[], id: number, si: boolean) =>
  si ? [...lista.filter((x) => x !== id), id] : lista.filter((x) => x !== id)

/** Reparto de tickets: qué atiende cada técnico y de qué zonas, y a quién le llegaría un ticket */
export function RepartoDeTickets() {
  const { data, error } = useCatalogosDeSoporte()
  const [zonas, setZonas] = useState(false)
  return (
    <>
      <Encabezado
        titulo="Reparto de tickets"
        detalle={
          data && `${data.tecnicos.length} ${data.tecnicos.length === 1 ? 'técnico' : 'técnicos'}`
        }
      >
        <Button size="sm" className="h-8" disabled={!data} onClick={() => setZonas(true)}>
          <MapPin aria-hidden />
          Zonas y sedes
        </Button>
      </Encabezado>
      <div className="grid min-h-0 flex-1 gap-3 lg:grid-cols-[minmax(0,1fr)_minmax(19rem,22rem)]">
        <section
          aria-label="Qué atiende cada técnico"
          className="min-h-0 min-w-0 overflow-y-auto rounded-xl border bg-card"
        >
          <Contenido error={error} cargando={!data}>
            {data && (
              <div className="flex flex-col gap-4 p-4">
                <Cobertura datos={data} />
                {data.tecnicos.length > 0 && <PorParte datos={data} />}
              </div>
            )}
          </Contenido>
        </section>
        <aside className="min-h-0 overflow-y-auto rounded-xl border bg-card">
          {data && <Simulador datos={data} />}
        </aside>
      </div>
      {data && (
        <Dialog open={zonas} onOpenChange={setZonas}>
          <DialogContent className="flex max-h-[88dvh] flex-col sm:max-w-xl">
            <ZonasYSedes datos={data} />
          </DialogContent>
        </Dialog>
      )}
    </>
  )
}

function Avisos({ datos }: { datos: CatalogosDeSoporte }) {
  const avisos = avisosDelReparto(datos)
  if (!avisos.length)
    return (
      <p className="rounded-lg bg-emerald-500/12 px-3 py-2.5 text-sm text-emerald-800 dark:text-emerald-300">
        Cada ticket nuevo tiene a quién llegarle: al que tenga menos pendientes.
      </p>
    )
  return (
    <div className="rounded-lg bg-amber-500/15 px-3 py-2.5 text-sm text-pretty text-amber-900 dark:text-amber-200">
      <p className="font-semibold">Hay tickets que quedan sin asignar</p>
      <ul className="mt-1 flex flex-col gap-1">
        {avisos.map((aviso) => (
          <li key={aviso}>{aviso}</li>
        ))}
      </ul>
    </div>
  )
}

/** Quién atiende cada módulo de SIGA y cada aplicación: se elige aquí mismo, sin ir a la categoría */
function PorParte({ datos }: { datos: CatalogosDeSoporte }) {
  return datos.categorias.map((c) => {
    const partes = partesDe(datos, c.pregunta)?.filter((p) => p.estado)
    if (!c.estado || !c.pregunta || !partes?.length) return null
    const atienden = datos.tecnicos.filter((t) => recibe(t) && t.categorias.includes(c.id))
    return (
      <section key={c.id} aria-label={`${c.nombre}: quién atiende`} className="border-t pt-4">
        <h2 className="flex items-center gap-2 text-sm font-semibold">
          <IconoCategoria icono={c.icono} className="size-4 text-primary" />
          {c.nombre}: quién atiende cada {PARTES[c.pregunta].uno}
        </h2>
        <p className="mt-0.5 text-sm text-pretty text-muted-foreground">
          A quien elijas le llega directo, de cualquier sede. «Según reparto»:{' '}
          {atienden.length
            ? `el que tenga menos pendientes entre ${enLista(atienden.map((t) => t.nombre))}, si cubre la sede.`
            : 'nadie lo recibe por ahora.'}
        </p>
        <ul className="mt-2 grid gap-x-8 xl:grid-cols-2">
          {partes.map((p) => (
            <li key={p.id} className="flex items-center gap-3 border-b py-2">
              <span className="min-w-0 flex-1 text-sm break-words">{p.nombre}</span>
              <QuienRecibe datos={datos} pregunta={c.pregunta ?? ''} parte={p} />
            </li>
          ))}
        </ul>
      </section>
    )
  })
}

function Cobertura({ datos }: { datos: CatalogosDeSoporte }) {
  const cambioInmediato = useCambioInmediato()
  const categorias = datos.opciones.grupos.flatMap((g) =>
    datos.categorias.filter((c) => c.grupo === g.value && c.estado),
  )

  const cambiar = (id: number, cambio: (t: Tecnico) => Partial<Tecnico>) =>
    cambioInmediato(
      (d) => ({
        ...d,
        tecnicos: d.tecnicos.map((t) =>
          t.id === id ? { ...t, ...cambio(t), configurado: true } : t,
        ),
      }),
      (d) => {
        const t = d.tecnicos.find((x) => x.id === id)
        return api.put(`${API_SOPORTE}/tecnicos/${id}`, {
          disponible: t?.disponible,
          zonas: t?.zonas,
          categorias: t?.categorias,
        })
      },
    )

  return (
    <div className="flex flex-col gap-3">
      <Avisos datos={datos} />
      {datos.tecnicos.length === 0 ? (
        <p className="p-4 text-sm text-muted-foreground">
          Nadie tiene el permiso de atender tickets. Se da en Seguridad, en los roles.
        </p>
      ) : (
        <div className="overflow-x-auto">
          <table className="w-full min-w-[38rem] text-sm">
            <thead>
              <tr className="align-bottom text-xs text-muted-foreground [&>th]:px-1.5 [&>th]:py-2 [&>th]:font-medium">
                <th scope="col" className="pl-0! text-left">
                  Técnico
                </th>
                <th scope="col">
                  Recibe
                  <br />
                  tickets
                </th>
                {categorias.map((c) => (
                  <th key={c.id} scope="col" className="max-w-24">
                    <IconoCategoria icono={c.icono} className="mx-auto mb-1 size-4" />
                    {c.nombre}
                  </th>
                ))}
                <th scope="col">Zonas</th>
              </tr>
            </thead>
            <tbody>
              {datos.tecnicos.map((t) => (
                <tr
                  key={t.id}
                  className="border-t text-center [&>td]:px-1.5 [&>td]:py-2.5 [&>th]:py-2.5"
                >
                  <th scope="row" className="pr-2 text-left font-medium">
                    {t.nombre}
                    <span className="block text-xs font-normal text-muted-foreground tabular-nums">
                      {t.carga} {t.carga === 1 ? 'pendiente' : 'pendientes'}
                    </span>
                  </th>
                  <td>
                    <Switch
                      aria-label={`${t.nombre} recibe tickets`}
                      checked={recibe(t)}
                      onCheckedChange={(disponible) => cambiar(t.id, () => ({ disponible }))}
                    />
                  </td>
                  {categorias.map((c) => (
                    <td key={c.id}>
                      <input
                        type="checkbox"
                        className="size-5 cursor-pointer align-middle accent-primary disabled:cursor-default disabled:opacity-50"
                        aria-label={`${t.nombre} atiende ${c.nombre}`}
                        checked={t.categorias.includes(c.id)}
                        disabled={!recibe(t)}
                        onChange={(e) => {
                          const si = e.target.checked
                          cambiar(t.id, (x) => ({ categorias: poner(x.categorias, c.id, si) }))
                        }}
                      />
                    </td>
                  ))}
                  <td>
                    <Popover>
                      <PopoverTrigger asChild>
                        <Button
                          variant="secondary"
                          size="sm"
                          className="h-8 max-w-40 rounded-full font-normal"
                          aria-label={`Zonas de ${t.nombre}`}
                          disabled={!recibe(t)}
                        >
                          <span className="truncate">
                            {t.zonas.length
                              ? `Solo ${enLista(datos.zonas.filter((z) => t.zonas.includes(z.id)).map((z) => z.nombre))}`
                              : 'Todas'}
                          </span>
                        </Button>
                      </PopoverTrigger>
                      <PopoverContent align="end" className="w-64 gap-1 p-2">
                        {datos.zonas.map((z) => (
                          <label
                            key={z.id}
                            className="flex cursor-pointer items-center gap-2.5 rounded-md px-2 py-1.5 text-sm hover:bg-muted"
                          >
                            <input
                              type="checkbox"
                              className="size-4 accent-primary"
                              checked={t.zonas.includes(z.id)}
                              onChange={(e) => {
                                const si = e.target.checked
                                cambiar(t.id, (x) => ({ zonas: poner(x.zonas, z.id, si) }))
                              }}
                            />
                            {z.nombre}
                          </label>
                        ))}
                        <p className="px-2 py-1 text-xs text-pretty text-muted-foreground">
                          {datos.zonas.length
                            ? 'Sin ninguna marcada, recibe de todas las sedes.'
                            : 'Aún no hay zonas: recibe de todas las sedes.'}
                        </p>
                      </PopoverContent>
                    </Popover>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </div>
  )
}

/** Prueba con un ticket de ejemplo: las mismas reglas del servidor, sin crear nada */
function Simulador({ datos }: { datos: CatalogosDeSoporte }) {
  const categorias = datos.categorias.filter((c) => c.estado)
  const [categoriaId, setCategoriaId] = useState('')
  const [parteId, setParteId] = useState('')
  const [sedeId, setSedeId] = useState('')
  const categoria =
    categorias.find((c) => String(c.id) === categoriaId) ??
    categorias.find((c) => c.grupo === 'soporte') ??
    categorias[0]
  const sede = datos.sedes.find((s) => String(s.id) === sedeId) ?? datos.sedes[0]
  if (!categoria)
    return <p className="p-4 text-sm text-muted-foreground">No hay categorías activas.</p>

  const partes = partesDe(datos, categoria.pregunta)?.filter((p) => p.estado) ?? null
  const esSiga = categoria.pregunta === 'modulo_siga'
  const parte = partes?.find((p) => String(p.id) === parteId) ?? (esSiga ? undefined : partes?.[0])
  const zona = datos.zonas.find((z) => z.id === sede?.zonaId)
  const d = aQuienLeLlega(datos.tecnicos, categoria.id, sede?.zonaId ?? null, parte)
  const nombres = (lista: Tecnico[]) => enLista(lista.map((t) => t.nombre))

  return (
    <div className="flex flex-col gap-4 p-4">
      <div>
        <h2 className="text-base font-semibold">¿A quién le llegaría?</h2>
        <p className="text-sm text-muted-foreground">Prueba con un ejemplo. No se crea nada.</p>
      </div>
      <Campo etiqueta="Reportan un problema de" htmlFor="sim-categoria">
        <Seleccion
          id="sim-categoria"
          valor={String(categoria.id)}
          opciones={categorias.map((c) => ({ valor: String(c.id), titulo: c.nombre }))}
          alCambiar={(v) => {
            setCategoriaId(v)
            setParteId('')
          }}
        />
      </Campo>
      {partes && partes.length > 0 && (
        <Campo etiqueta={esSiga ? 'Módulo' : 'Aplicación'} htmlFor="sim-parte">
          <Seleccion
            id="sim-parte"
            valor={parte ? String(parte.id) : ''}
            opciones={[
              ...(esSiga ? [{ valor: '', titulo: 'Actualización de SIGA' }] : []),
              ...partes.map((p) => ({ valor: String(p.id), titulo: p.nombre })),
            ]}
            alCambiar={setParteId}
          />
        </Campo>
      )}
      {sede && (
        <Campo etiqueta="Desde la sede" htmlFor="sim-sede">
          <Seleccion
            id="sim-sede"
            valor={String(sede.id)}
            opciones={datos.sedes.map((s) => ({ valor: String(s.id), titulo: s.nombre }))}
            alCambiar={setSedeId}
          />
        </Campo>
      )}
      <div
        role="status"
        className={cn(
          'rounded-lg px-3 py-2.5 text-sm text-pretty',
          d.tecnico
            ? 'bg-emerald-500/12 text-emerald-900 dark:text-emerald-200'
            : 'bg-amber-500/15 text-amber-900 dark:text-amber-200',
        )}
      >
        <p className="font-semibold">
          {d.tecnico ? `Le llega a ${d.tecnico.nombre}` : 'Queda sin asignar'}
        </p>
        <p>
          {d.directo
            ? `Recibe los tickets de ${parte?.nombre}.`
            : !d.tecnico
              ? 'Alguien de TI tendrá que asignarlo a mano.'
              : d.cubren.length > 1
                ? 'Es quien tiene menos pendientes.'
                : 'Es el único que puede recibirlo.'}
        </p>
      </div>
      {!d.directo && (
        <ul className="flex flex-col gap-2 text-sm">
          <Paso bien={d.atienden.length > 0}>
            {d.atienden.length
              ? `Atienden ${categoria.nombre}: ${nombres(d.atienden)}`
              : `Nadie atiende ${categoria.nombre}`}
          </Paso>
          {d.atienden.length > 0 && sede && (
            <Paso bien={d.cubren.length > 0}>
              {d.cubren.length
                ? `Cubren ${sede.nombre}: ${nombres(d.cubren)}`
                : zona
                  ? `Ninguno cubre la zona ${zona.nombre}`
                  : `${sede.nombre} no tiene zona, y solo cubren algunas zonas`}
            </Paso>
          )}
        </ul>
      )}
    </div>
  )
}

function Paso({ bien, children }: { bien: boolean; children: React.ReactNode }) {
  const Icono = bien ? Check : X
  return (
    <li className="flex gap-2">
      <Icono
        className={cn(
          'mt-0.5 size-4 shrink-0',
          bien ? 'text-emerald-600 dark:text-emerald-400' : 'text-destructive',
        )}
        aria-hidden
      />
      <span className="min-w-0 text-pretty">{children}</span>
    </li>
  )
}

/** Las zonas y qué sedes junta cada una */
function ZonasYSedes({ datos }: { datos: CatalogosDeSoporte }) {
  const cambioInmediato = useCambioInmediato()
  const alMomento = useAlMomento()
  const [confirmar, dialogo] = useConfirmar()
  const { guardando, errores, setErrores, guardar } = useGuardar('catalogos')
  const [zonaId, setZonaId] = useState<number | null>(datos.zonas[0]?.id ?? null)
  const [editando, setEditando] = useState<{ id: number | null; nombre: string } | null>(null)
  const zona = datos.zonas.find((z) => z.id === zonaId) ?? null

  const enviar = async () => {
    if (!editando) return
    const cuerpo = { nombre: editando.nombre.trim() }
    const r = await guardar<unknown>(
      () =>
        editando.id
          ? api.put(`${API_SOPORTE}/zonas/${editando.id}`, cuerpo)
          : api.post(`${API_SOPORTE}/zonas`, cuerpo),
      editando.id ? 'Zona guardada' : 'Zona creada',
    )
    if (!r) return
    if (!editando.id) setZonaId((r.respuesta as { id: number }).id)
    setEditando(null)
  }

  const eliminar = async () => {
    if (!zona) return
    const solo = datos.tecnicos.filter((t) => t.zonas.length === 1 && t.zonas[0] === zona.id)
    const si = await confirmar({
      titulo: `Eliminar la zona ${zona.nombre}`,
      mensaje:
        'Sus sedes quedan sin zona.' +
        (solo.length
          ? ` ${enLista(solo.map((t) => t.nombre))} ${solo.length === 1 ? 'pasa' : 'pasan'} a recibir de todas las sedes.`
          : ''),
      textoConfirmar: 'Eliminar',
      peligroso: true,
    })
    if (si && (await alMomento(() => api.delete(`${API_SOPORTE}/zonas/${zona.id}`), 'Eliminada')))
      setZonaId(null)
  }

  const abrirNombre = (id: number | null, nombre: string) => {
    setErrores({})
    setEditando({ id, nombre })
  }

  return (
    <>
      <DialogHeader>
        <DialogTitle>Zonas y sedes</DialogTitle>
        <DialogDescription>
          Una zona junta sedes para que un técnico reciba solo los tickets de esas.
        </DialogDescription>
      </DialogHeader>
      <div className="flex flex-wrap items-center gap-1.5">
        {datos.zonas.map((z) => (
          <Button
            key={z.id}
            size="sm"
            variant={z.id === zonaId ? 'default' : 'outline'}
            className="rounded-full"
            aria-pressed={z.id === zonaId}
            onClick={() => setZonaId(z.id)}
          >
            {z.nombre}
          </Button>
        ))}
        <Button size="sm" variant="ghost" onClick={() => abrirNombre(null, '')}>
          Nueva zona
        </Button>
      </div>
      {editando && (
        <form
          noValidate
          className="flex items-start gap-2"
          onSubmit={(e) => {
            e.preventDefault()
            void enviar()
          }}
        >
          <Campo
            etiqueta="Nombre de la zona"
            htmlFor="zona-nombre"
            error={errores.nombre}
            className="flex-1"
          >
            <div className="flex gap-2">
              <Input
                id="zona-nombre"
                autoFocus
                maxLength={50}
                value={editando.nombre}
                onChange={(e) => setEditando({ ...editando, nombre: e.target.value })}
              />
              <Button type="submit" disabled={guardando}>
                {editando.id ? 'Guardar' : 'Crear'}
              </Button>
              <Button type="button" variant="ghost" onClick={() => setEditando(null)}>
                Cancelar
              </Button>
            </div>
          </Campo>
        </form>
      )}
      {zona ? (
        <>
          <div className="flex flex-wrap items-center gap-1">
            <h3 className="min-w-40 flex-1 text-sm font-medium">Sedes de {zona.nombre}</h3>
            <Button size="sm" variant="ghost" onClick={() => abrirNombre(zona.id, zona.nombre)}>
              <Pencil aria-hidden />
              Cambiar nombre
            </Button>
            <Button
              size="sm"
              variant="ghost"
              className="text-destructive"
              onClick={() => void eliminar()}
            >
              <Trash2 aria-hidden />
              Eliminar
            </Button>
          </div>
          <div className="grid min-h-0 flex-1 gap-x-4 overflow-y-auto border-t pt-2 sm:grid-cols-2">
            {datos.sedes.map((s) => {
              const otra = datos.zonas.find((z) => z.id === s.zonaId && z.id !== zona.id)
              return (
                <label
                  key={s.id}
                  className="flex cursor-pointer items-center gap-2.5 rounded-md px-2 py-1.5 text-sm hover:bg-muted"
                >
                  <input
                    type="checkbox"
                    className="size-4 shrink-0 accent-primary"
                    checked={s.zonaId === zona.id}
                    onChange={(e) => {
                      const nueva = e.target.checked ? zona.id : null
                      cambioInmediato(
                        (d) => ({
                          ...d,
                          sedes: d.sedes.map((x) => (x.id === s.id ? { ...x, zonaId: nueva } : x)),
                        }),
                        () => api.patch(`${API_SOPORTE}/sedes/${s.id}/zona`, { zonaId: nueva }),
                      )
                    }}
                  />
                  <span className="min-w-0">
                    {s.nombre}
                    {otra && (
                      <span className="text-muted-foreground"> (ahora en {otra.nombre})</span>
                    )}
                  </span>
                </label>
              )
            })}
          </div>
        </>
      ) : (
        <p className="py-6 text-center text-sm text-muted-foreground">
          {datos.zonas.length ? 'Elige una zona.' : 'Aún no hay zonas.'}
        </p>
      )}
      {dialogo}
    </>
  )
}
