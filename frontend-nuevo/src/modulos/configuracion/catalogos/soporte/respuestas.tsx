import { useRef, useState } from 'react'
import { useQuery } from '@tanstack/react-query'
import { Plus, Trash2 } from 'lucide-react'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { Textarea } from '@/components/ui/textarea'
import { useConfirmar } from '@/compartido/confirmar'
import { useGuardar } from '@/compartido/guardar'
import { Campo } from '@/compartido/panel'
import { Encabezado } from '@/diseno/encabezado'
import {
  API_RESPUESTAS,
  completar,
  consultaRespuestas,
  type RespuestaRapida,
} from '@/modulos/soporte/tickets/modelo'
import { api } from '@/nucleo/api'
import { useSesion } from '@/nucleo/sesion'
import { useAbierto, useAlMomento } from './datos'
import { CabeceraDePanel, FilaDeLista, ListaYPanel } from './piezas'

const DATOS = [
  { dato: '{nombre}', titulo: 'nombre de quien reportó' },
  { dato: '{codigo}', titulo: 'código del ticket' },
  { dato: '{tecnico}', titulo: 'nombre de quien responde' },
]

/** Respuestas rápidas: los mismos textos que se usan al responder un ticket */
export function RespuestasRapidas() {
  const { id, abrir } = useAbierto()
  const { data, error } = useQuery(consultaRespuestas)
  const abierta = data?.find((r) => r.id === id) ?? null
  return (
    <>
      <Encabezado titulo="Respuestas rápidas" detalle={data?.length || undefined}>
        <Button size="sm" className="h-8" onClick={() => abrir('nuevo')}>
          <Plus aria-hidden />
          Nueva respuesta
        </Button>
      </Encabezado>
      <ListaYPanel
        nombre="Respuestas rápidas"
        error={error}
        cargando={!data}
        sinElegir="Elige una respuesta para cambiarla."
        alCerrar={() => abrir(undefined)}
        panel={
          abierta || id === 'nuevo' ? (
            <Respuesta
              key={id}
              respuesta={abierta}
              alAbrir={abrir}
              alCerrar={() => abrir(undefined)}
            />
          ) : null
        }
      >
        {data?.length ? (
          <ul className="divide-y border-b">
            {data.map((r) => (
              <li key={r.id}>
                <FilaDeLista
                  abierta={r.id === id}
                  nombre={r.titulo}
                  detalle={r.cuerpo}
                  alAbrir={() => abrir(r.id)}
                />
              </li>
            ))}
          </ul>
        ) : (
          <div className="m-auto flex max-w-80 flex-col items-center gap-3 p-8 text-center text-sm">
            <p className="text-pretty text-muted-foreground">
              Aún no hay respuestas rápidas. Guarda los textos que TI más repite y úsalos con un
              clic al responder un ticket.
            </p>
            <Button variant="outline" size="sm" onClick={() => abrir('nuevo')}>
              Escribir la primera
            </Button>
          </div>
        )}
      </ListaYPanel>
    </>
  )
}

function Respuesta({
  respuesta,
  alAbrir,
  alCerrar,
}: {
  respuesta: RespuestaRapida | null
  alAbrir: (id: number) => void
  alCerrar: () => void
}) {
  const { usuario } = useSesion()
  const { guardando, errores, guardar } = useGuardar('tickets')
  const alMomento = useAlMomento()
  const [confirmar, dialogo] = useConfirmar()
  const [titulo, setTitulo] = useState(respuesta?.titulo ?? '')
  const [cuerpo, setCuerpo] = useState(respuesta?.cuerpo ?? '')
  const campo = useRef<HTMLTextAreaElement>(null)

  const agregar = (dato: string) => {
    const e = campo.current
    const desde = e?.selectionStart ?? cuerpo.length
    setCuerpo(cuerpo.slice(0, desde) + dato + cuerpo.slice(e?.selectionEnd ?? desde))
    requestAnimationFrame(() => {
      e?.focus()
      e?.setSelectionRange(desde + dato.length, desde + dato.length)
    })
  }
  const enviar = async () => {
    const datos = { titulo, cuerpo }
    const r = await guardar(
      () =>
        respuesta
          ? api.put<RespuestaRapida>(`${API_RESPUESTAS}/${respuesta.id}`, datos)
          : api.post<RespuestaRapida>(API_RESPUESTAS, datos),
      'Respuesta guardada',
    )
    if (r && !respuesta) alAbrir(r.respuesta.id)
  }
  const eliminar = async () => {
    if (!respuesta) return
    const si = await confirmar({
      titulo: `Eliminar "${respuesta.titulo}"`,
      mensaje: 'Deja de estar disponible para todo el equipo de TI.',
      textoConfirmar: 'Eliminar',
      peligroso: true,
    })
    if (
      si &&
      (await alMomento(
        () => api.delete(`${API_RESPUESTAS}/${respuesta.id}`),
        'Respuesta eliminada',
      ))
    )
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
      <CabeceraDePanel titulo={respuesta?.titulo ?? 'Nueva respuesta'} alCerrar={alCerrar} />
      <div className="flex min-h-0 flex-1 flex-col gap-4 overflow-y-auto p-4">
        <Campo etiqueta="Nombre" htmlFor="resp-titulo" error={errores.titulo}>
          <Input
            id="resp-titulo"
            value={titulo}
            maxLength={80}
            autoFocus={!respuesta}
            placeholder="Pedir más datos"
            onChange={(e) => setTitulo(e.target.value)}
          />
        </Campo>
        <Campo etiqueta="Texto" htmlFor="resp-cuerpo" error={errores.cuerpo}>
          <Textarea
            ref={campo}
            id="resp-cuerpo"
            className="min-h-32"
            value={cuerpo}
            maxLength={4000}
            onChange={(e) => setCuerpo(e.target.value)}
          />
          <div role="group" aria-label="Agregar un dato" className="flex flex-wrap gap-1.5">
            {DATOS.map((d) => (
              <button
                key={d.dato}
                type="button"
                onClick={() => agregar(d.dato)}
                className="rounded-full bg-accent px-2.5 py-1 text-xs text-accent-foreground transition-colors hover:bg-accent/70"
              >
                + {d.titulo}
              </button>
            ))}
          </div>
        </Campo>
        {cuerpo.trim() && (
          <div className="rounded-lg bg-muted p-3">
            <p className="mb-2 text-xs text-muted-foreground">Así llega</p>
            <p className="rounded-lg border bg-card p-3 text-sm break-words whitespace-pre-wrap">
              {completar(cuerpo, {
                nombre: 'Rosa',
                codigo: 'TIC-00012',
                tecnico: usuario.nombre,
              })}
            </p>
          </div>
        )}
      </div>
      <footer className="flex items-center gap-2 border-t p-3">
        {respuesta && (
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
          {guardando ? 'Guardando…' : 'Guardar'}
        </Button>
      </footer>
      {dialogo}
    </form>
  )
}
