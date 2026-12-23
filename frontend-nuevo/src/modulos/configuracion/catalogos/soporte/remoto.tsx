import { useRef, useState } from 'react'
import { ImageUp, Monitor, Plus, Trash2 } from 'lucide-react'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { Switch } from '@/components/ui/switch'
import { useConfirmar } from '@/compartido/confirmar'
import { useGuardar } from '@/compartido/guardar'
import { Campo } from '@/compartido/panel'
import { Encabezado } from '@/diseno/encabezado'
import { api, urlApi } from '@/nucleo/api'
import { useAbierto, useAlMomento, useCatalogosDeSoporte } from './datos'
import { alMover, API_SOPORTE, type Programa } from './modelo'
import { CabeceraDePanel, FilaDeLista, ListaYPanel, Mover } from './piezas'

const API = `${API_SOPORTE}/herramientas-remotas`

const Icono = ({ programa, className }: { programa: Programa | null; className: string }) =>
  programa?.icono ? (
    <img src={urlApi(programa.icono)} alt="" className={`${className} object-contain`} />
  ) : (
    <Monitor className={className} aria-hidden />
  )

/** Acceso remoto: los programas que se ofrecen al reportar un ticket y en la ficha del equipo */
export function AccesoRemoto() {
  const { id, abrir } = useAbierto()
  const { data, error } = useCatalogosDeSoporte()
  const abierto = data?.herramientas.find((h) => h.id === id) ?? null
  return (
    <>
      <Encabezado titulo="Acceso remoto" detalle={data?.herramientas.length}>
        <Button size="sm" className="h-8" onClick={() => abrir('nuevo')}>
          <Plus aria-hidden />
          Nuevo programa
        </Button>
      </Encabezado>
      <ListaYPanel
        nombre="Programas de acceso remoto"
        error={error}
        cargando={!data}
        sinElegir="Son los programas que se ofrecen al reportar un ticket y en la ficha del equipo. Elige uno para cambiarlo."
        alCerrar={() => abrir(undefined)}
        panel={
          data && (abierto || id === 'nuevo') ? (
            <PanelDePrograma
              key={id}
              programa={abierto}
              todos={data.herramientas}
              alAbrir={abrir}
              alCerrar={() => abrir(undefined)}
            />
          ) : null
        }
      >
        <ul className="divide-y border-b">
          {data?.herramientas.map((h) => (
            <li key={h.id}>
              <FilaDeLista
                abierta={h.id === id}
                activa={h.estado}
                icono={<Icono programa={h} className="size-5" />}
                nombre={h.nombre}
                detalle={
                  h.equiposCount
                    ? `${h.equiposCount} ${h.equiposCount === 1 ? 'equipo lo tiene' : 'equipos lo tienen'}`
                    : 'Ningún equipo lo tiene'
                }
                alAbrir={() => abrir(h.id)}
              />
            </li>
          ))}
        </ul>
      </ListaYPanel>
    </>
  )
}

function PanelDePrograma({
  programa,
  todos,
  alAbrir,
  alCerrar,
}: {
  programa: Programa | null
  todos: Programa[]
  alAbrir: (id: number) => void
  alCerrar: () => void
}) {
  const { guardando, errores, guardar } = useGuardar('catalogos', 'tickets')
  const alMomento = useAlMomento()
  const [confirmar, dialogo] = useConfirmar()
  const [nombre, setNombre] = useState(programa?.nombre ?? '')
  const [ocupado, setOcupado] = useState(false)
  const elegir = useRef<HTMLInputElement>(null)
  const indice = todos.findIndex((h) => h.id === programa?.id)

  const ocupar = async (tarea: Promise<unknown>) => {
    setOcupado(true)
    await tarea
    setOcupado(false)
  }
  const enviar = async () => {
    const datos = {
      nombre: nombre.trim(),
      orden: programa?.orden ?? Math.max(0, ...todos.map((h) => h.orden)) + 1,
      estado: programa?.estado ?? true,
    }
    if (programa) await guardar(() => api.put(`${API}/${programa.id}`, datos), 'Programa guardado')
    else {
      const r = await guardar(() => api.post<{ id: number }>(API, datos), 'Programa creado')
      if (r) alAbrir(r.respuesta.id)
    }
  }
  const subir = (archivo: File) => {
    const envio = new FormData()
    envio.append('icono', archivo, archivo.name)
    return alMomento(() => api.post(`${API}/${programa?.id}/icono`, envio), 'Ícono cambiado')
  }
  const eliminar = async () => {
    if (!programa) return
    const si = await confirmar({
      titulo: `Eliminar ${programa.nombre}`,
      mensaje: 'Ningún equipo lo tiene guardado. No se puede deshacer.',
      textoConfirmar: 'Eliminar',
      peligroso: true,
    })
    if (si && (await alMomento(() => api.delete(`${API}/${programa.id}`), 'Programa eliminado')))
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
      <CabeceraDePanel titulo={programa?.nombre ?? 'Nuevo programa'} alCerrar={alCerrar}>
        {programa && (
          <Switch
            aria-label="Se ofrece"
            title="Se ofrece"
            checked={programa.estado}
            onCheckedChange={(si) =>
              void alMomento(
                () => api.patch(`${API}/${programa.id}/estado`),
                si ? 'Se vuelve a ofrecer' : 'Ya no se ofrece',
              )
            }
          />
        )}
      </CabeceraDePanel>
      <div className="flex min-h-0 flex-1 flex-col gap-4 overflow-y-auto p-4">
        <Campo etiqueta="Nombre" htmlFor="prog-nombre" error={errores.nombre}>
          <Input
            id="prog-nombre"
            value={nombre}
            maxLength={50}
            autoFocus={!programa}
            onChange={(e) => setNombre(e.target.value)}
          />
        </Campo>
        {programa ? (
          <Campo etiqueta="Ícono" ayuda="PNG, JPG o WEBP, hasta 2 MB.">
            <div className="flex flex-wrap items-center gap-2">
              <span className="mr-1 grid size-14 place-items-center rounded-lg border bg-white text-slate-500">
                <Icono programa={programa} className="size-8" />
              </span>
              <Button
                type="button"
                variant="outline"
                size="sm"
                disabled={ocupado}
                onClick={() => elegir.current?.click()}
              >
                <ImageUp aria-hidden />
                Cambiar
              </Button>
              {programa.icono && (
                <Button
                  type="button"
                  variant="ghost"
                  size="sm"
                  disabled={ocupado}
                  onClick={() =>
                    void ocupar(
                      alMomento(() => api.delete(`${API}/${programa.id}/icono`), 'Ícono quitado'),
                    )
                  }
                >
                  Quitar
                </Button>
              )}
            </div>
            <input
              ref={elegir}
              type="file"
              aria-label="Ícono nuevo"
              accept="image/png,image/jpeg,image/webp"
              className="sr-only"
              tabIndex={-1}
              onChange={(e) => {
                const archivo = e.target.files?.[0]
                e.target.value = ''
                if (archivo) void ocupar(subir(archivo))
              }}
            />
          </Campo>
        ) : (
          <p className="text-sm text-muted-foreground">El ícono se pone después de crearlo.</p>
        )}
        {programa && todos.length > 1 && (
          <div className="flex items-center gap-3 text-sm">
            <Mover
              nombre={programa.nombre}
              indice={indice}
              cuantos={todos.length}
              ocupado={ocupado}
              alMover={(paso) =>
                void ocupar(
                  alMomento(async () => {
                    for (const { fila, orden } of alMover(todos, indice, paso))
                      await api.put(`${API}/${fila.id}`, {
                        nombre: fila.nombre,
                        orden,
                        estado: fila.estado,
                      })
                  }, 'Orden guardado'),
                )
              }
            />
            <span className="text-muted-foreground">
              Aparece en el puesto {indice + 1} de {todos.length}
            </span>
          </div>
        )}
      </div>
      <footer className="flex items-center gap-2 border-t p-3">
        {programa && programa.equiposCount === 0 && (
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
        <Button type="submit" size="sm" className="ml-auto" disabled={guardando}>
          {guardando ? 'Guardando…' : programa ? 'Guardar' : 'Crear'}
        </Button>
      </footer>
      {dialogo}
    </form>
  )
}
