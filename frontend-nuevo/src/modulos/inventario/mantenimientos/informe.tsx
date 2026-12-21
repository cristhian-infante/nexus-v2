import { useState } from 'react'
import { useQuery, useQueryClient } from '@tanstack/react-query'
import { ArrowLeft, Check, FileText, Send, X } from 'lucide-react'
import { toast } from 'sonner'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { Skeleton } from '@/components/ui/skeleton'
import { Textarea } from '@/components/ui/textarea'
import { ElegirFotos } from '@/compartido/elegir-fotos'
import { DialogoFirmar, DialogoRechazar } from '@/compartido/firmar-o-rechazar'
import { Campo } from '@/compartido/panel'
import { VisorDocumento, type DocumentoAbierto } from '@/compartido/visor-documento'
import { VisorFotos } from '@/compartido/visor-fotos'
import { api, ErrorApi, urlApi } from '@/nucleo/api'
import { fecha, fechaHora } from '@/nucleo/formato'
import { cn } from '@/lib/utils'
import {
  API_MANTENIMIENTOS,
  ESTADOS_INFORME,
  TIPOS,
  TONOS,
  consultaOpciones,
  type DetalleInforme,
  type OpcionesMantenimiento,
} from './modelo'

const claveInforme = (id: number) => ['mantenimientos', 'informe', id]

/**
 * El informe de mantenimiento de un equipo. El técnico lo llena y lo envía con su firma registrada; el usuario del
 * equipo lo firma o lo rechaza con un motivo; los demás lo leen.
 */
export function InformeMantenimiento({
  id,
  alVolver,
  alCambiar,
}: {
  id: number
  /** Sin él, no hay flecha de volver (se abrió solo) */
  alVolver?: () => void
  /** Algo cambió: refrescar la lista */
  alCambiar: () => void
}) {
  const consulta = useQuery({
    queryKey: claveInforme(id),
    queryFn: () => api.get<DetalleInforme>(`${API_MANTENIMIENTOS}/informes/${id}`),
  })
  const opciones = useQuery(consultaOpciones)
  const d = consulta.data

  if (consulta.isError) {
    return (
      <p className="p-6 text-sm text-muted-foreground" role="alert">
        {ErrorApi.desde(consulta.error).message}
      </p>
    )
  }
  if (!d || !opciones.data) {
    return (
      <div className="flex flex-col gap-3 p-4">
        <Skeleton className="h-10 w-2/3" />
        <Skeleton className="h-40 w-full" />
      </div>
    )
  }
  const estado = ESTADOS_INFORME[d.estado]
  return (
    <div className="flex min-h-0 flex-1 flex-col">
      <header className="flex items-start gap-2 border-b px-4 py-3 pr-12 lg:pr-4">
        {alVolver && (
          <Button variant="ghost" size="icon" className="-ml-2 size-8" onClick={alVolver}>
            <ArrowLeft aria-hidden />
            <span className="sr-only">Volver a la programación</span>
          </Button>
        )}
        <div className="min-w-0 flex-1">
          <h2 className="text-base font-semibold">
            {d.codigo ?? 'Informe'} · {d.equipo.etiqueta}
          </h2>
          <p className="text-sm text-pretty text-muted-foreground">
            {[
              d.equipo.descripcion,
              d.cliente?.nombre ?? 'Sin usuario',
              `programado el ${fecha(d.fechaProgramada)}`,
            ]
              .filter(Boolean)
              .join(' · ')}
          </p>
        </div>
        <span
          className={cn(
            'mt-0.5 shrink-0 rounded-full px-2 py-0.5 text-xs font-medium',
            TONOS[estado.tono],
          )}
        >
          {estado.nombre}
        </span>
      </header>
      {d.puedeEditar ? (
        <EditarInforme key={d.estado} d={d} opciones={opciones.data} alCambiar={alCambiar} />
      ) : (
        <VerInforme d={d} opciones={opciones.data} alCambiar={alCambiar} />
      )}
    </div>
  )
}

function Fotos({ d, editable }: { d: DetalleInforme; editable: boolean }) {
  const queryClient = useQueryClient()
  const [abierta, setAbierta] = useState<number | null>(null)
  const [subiendo, setSubiendo] = useState(false)
  const ruta = (e: number) =>
    urlApi(`${API_MANTENIMIENTOS}/informes/${d.id}/evidencias/${e}/imagen`)

  const subir = async (archivos: File[]) => {
    setSubiendo(true)
    try {
      for (const archivo of archivos) {
        const datos = new FormData()
        datos.append('archivo', archivo)
        const nuevo = await api.post<DetalleInforme>(
          `${API_MANTENIMIENTOS}/informes/${d.id}/evidencias`,
          datos,
        )
        queryClient.setQueryData(claveInforme(d.id), nuevo)
      }
    } catch (e) {
      toast.error(ErrorApi.desde(e).message)
    } finally {
      setSubiendo(false)
    }
  }

  const quitar = async (indice: number) => {
    const foto = d.evidencias[indice]
    try {
      const nuevo = await api.delete<DetalleInforme>(
        `${API_MANTENIMIENTOS}/informes/${d.id}/evidencias/${foto.id}`,
      )
      queryClient.setQueryData(claveInforme(d.id), nuevo)
      setAbierta(null)
    } catch (e) {
      toast.error(ErrorApi.desde(e).message)
    }
  }

  if (!editable && d.evidencias.length === 0) return null
  return (
    <section>
      <h3 className="mb-1.5 text-xs font-medium tracking-wide text-muted-foreground uppercase">
        Fotos {d.evidencias.length > 0 && `(${d.evidencias.length})`}
      </h3>
      {d.evidencias.length > 0 && (
        <ul className="mb-2 grid grid-cols-4 gap-2 sm:grid-cols-5">
          {d.evidencias.map((e, i) => (
            <li key={e.id}>
              <button
                type="button"
                onClick={() => setAbierta(i)}
                className="block aspect-square w-full overflow-hidden rounded-md border bg-muted"
              >
                <img src={ruta(e.id)} alt={`Foto ${i + 1}`} className="size-full object-cover" />
              </button>
            </li>
          ))}
        </ul>
      )}
      {editable && (
        <ElegirFotos
          compacto
          deshabilitado={subiendo}
          alElegir={(a) => void subir(a)}
          alRechazar={(motivo) => toast.error(motivo)}
        />
      )}
      <VisorFotos
        fotos={d.evidencias.map((e, i) => ({
          url: ruta(e.id),
          titulo: `Foto ${i + 1} de ${d.evidencias.length}`,
          detalle: e.notas,
        }))}
        indice={abierta}
        alCambiar={setAbierta}
        alEliminar={editable ? (i) => void quitar(i) : undefined}
      />
    </section>
  )
}

function EditarInforme({
  d,
  opciones,
  alCambiar,
}: {
  d: DetalleInforme
  opciones: OpcionesMantenimiento
  alCambiar: () => void
}) {
  const queryClient = useQueryClient()
  const [datos, setDatos] = useState({
    tipo: d.tipo,
    tareas: d.tareas ?? {},
    descripcion: d.descripcion ?? '',
    accionesRealizadas: d.accionesRealizadas ?? '',
    repuestosUtilizados: d.repuestosUtilizados ?? '',
    proximoMantenimiento: d.proximoMantenimiento ?? '',
  })
  const [errores, setErrores] = useState<Record<string, string>>({})
  const [ocupado, setOcupado] = useState<'guardar' | 'enviar' | null>(null)
  const poner = (cambios: Partial<typeof datos>) => {
    setDatos((p) => ({ ...p, ...cambios }))
    setErrores({})
  }

  const guardar = async () => {
    const nuevo = await api.put<DetalleInforme>(`${API_MANTENIMIENTOS}/informes/${d.id}`, {
      ...datos,
      descripcion: datos.descripcion.trim() || null,
      accionesRealizadas: datos.accionesRealizadas.trim() || null,
      repuestosUtilizados: datos.repuestosUtilizados.trim() || null,
      proximoMantenimiento: datos.proximoMantenimiento || null,
    })
    queryClient.setQueryData(claveInforme(d.id), nuevo)
    return nuevo
  }

  const accion = async (cual: 'guardar' | 'enviar') => {
    setOcupado(cual)
    try {
      await guardar()
      if (cual === 'enviar') {
        const enviado = await api.post<DetalleInforme>(
          `${API_MANTENIMIENTOS}/informes/${d.id}/enviar`,
        )
        queryClient.setQueryData(claveInforme(d.id), enviado)
        toast.success(
          enviado.estado === 'POR_FIRMAR'
            ? `Enviado a ${enviado.cliente?.nombre ?? 'su usuario'} para que lo firme.`
            : 'Informe cerrado: el equipo no tiene usuario.',
        )
        alCambiar()
      } else {
        toast.success('Borrador guardado.')
      }
    } catch (e) {
      const error = ErrorApi.desde(e)
      if (Object.keys(error.errores).length) setErrores(error.errores)
      else toast.error(error.message)
    } finally {
      setOcupado(null)
    }
  }

  const marcadas = Object.values(datos.tareas).filter(Boolean).length
  return (
    <>
      <div className="flex min-h-0 flex-1 flex-col gap-5 overflow-y-auto p-4">
        {d.motivoRechazo && (
          <p className="rounded-lg bg-destructive/10 px-3 py-2 text-sm text-pretty text-destructive">
            {d.cliente?.nombre ?? 'El usuario'} lo rechazó: “{d.motivoRechazo}”. Corrígelo y vuelve
            a enviarlo.
          </p>
        )}
        <Campo etiqueta="Tipo" htmlFor="informe-tipo">
          <div id="informe-tipo" className="flex gap-1.5" role="radiogroup" aria-label="Tipo">
            {opciones.tipos.map((t) => (
              <button
                key={t.valor}
                type="button"
                role="radio"
                aria-checked={datos.tipo === t.valor}
                onClick={() => poner({ tipo: t.valor })}
                className={cn(
                  'rounded-full border px-3 py-1 text-sm',
                  datos.tipo === t.valor
                    ? 'border-transparent bg-foreground text-background'
                    : 'hover:bg-muted',
                )}
              >
                {t.nombre}
              </button>
            ))}
          </div>
        </Campo>
        <fieldset>
          <legend className="mb-1.5 flex w-full items-baseline text-sm font-medium">
            Qué se hizo
            <span className="ml-auto text-xs font-normal text-muted-foreground tabular-nums">
              {marcadas} de {opciones.tareas.length}
            </span>
          </legend>
          <div className="grid gap-x-4 gap-y-1 sm:grid-cols-2">
            {opciones.tareas.map((t) => (
              <label key={t.clave} className="flex items-start gap-2 py-0.5 text-sm">
                <input
                  type="checkbox"
                  className="mt-0.5 size-4 shrink-0 accent-primary"
                  checked={!!datos.tareas[t.clave]}
                  onChange={(e) =>
                    poner({ tareas: { ...datos.tareas, [t.clave]: e.target.checked } })
                  }
                />
                {t.nombre}
              </label>
            ))}
          </div>
          {errores.tareas && <p className="mt-1 text-sm text-destructive">{errores.tareas}</p>}
        </fieldset>
        <Campo
          etiqueta="Cómo encontraste el equipo"
          htmlFor="informe-descripcion"
          error={errores.descripcion}
        >
          <Textarea
            id="informe-descripcion"
            rows={2}
            value={datos.descripcion}
            aria-invalid={!!errores.descripcion || undefined}
            onChange={(e) => poner({ descripcion: e.target.value })}
          />
        </Campo>
        <Campo etiqueta="Qué hiciste" htmlFor="informe-acciones" error={errores.accionesRealizadas}>
          <Textarea
            id="informe-acciones"
            rows={2}
            value={datos.accionesRealizadas}
            aria-invalid={!!errores.accionesRealizadas || undefined}
            onChange={(e) => poner({ accionesRealizadas: e.target.value })}
          />
        </Campo>
        <div className="grid gap-4 sm:grid-cols-2">
          <Campo
            etiqueta="Repuestos (opcional)"
            htmlFor="informe-repuestos"
            error={errores.repuestosUtilizados}
          >
            <Input
              id="informe-repuestos"
              value={datos.repuestosUtilizados}
              onChange={(e) => poner({ repuestosUtilizados: e.target.value })}
            />
          </Campo>
          <Campo
            etiqueta="Próximo mantenimiento"
            htmlFor="informe-proximo"
            error={errores.proximoMantenimiento}
          >
            <Input
              id="informe-proximo"
              type="date"
              value={datos.proximoMantenimiento}
              onChange={(e) => poner({ proximoMantenimiento: e.target.value })}
            />
          </Campo>
        </div>
        <Fotos d={d} editable />
        {errores.general && <p className="text-sm text-destructive">{errores.general}</p>}
      </div>
      <footer className="flex flex-wrap justify-end gap-2 border-t p-3">
        <Button variant="outline" disabled={!!ocupado} onClick={() => void accion('guardar')}>
          {ocupado === 'guardar' ? 'Guardando…' : 'Guardar borrador'}
        </Button>
        <Button disabled={!!ocupado} onClick={() => void accion('enviar')}>
          <Send aria-hidden />
          {ocupado === 'enviar'
            ? 'Enviando…'
            : d.cliente
              ? `Firmar y enviar a ${d.cliente.nombre.split(' ')[0]}`
              : 'Firmar y cerrar'}
        </Button>
      </footer>
    </>
  )
}

function VerInforme({
  d,
  opciones,
  alCambiar,
}: {
  d: DetalleInforme
  opciones: OpcionesMantenimiento
  alCambiar: () => void
}) {
  const queryClient = useQueryClient()
  const [documento, setDocumento] = useState<DocumentoAbierto | null>(null)
  const [firmando, setFirmando] = useState(false)
  const [rechazando, setRechazando] = useState(false)
  const hechas = opciones.tareas.filter((t) => d.tareas?.[t.clave])
  const enviado = d.estado !== 'PENDIENTE' && d.estado !== 'CANCELADO'

  if (d.estado === 'PENDIENTE') {
    return (
      <p className="p-4 text-sm text-pretty text-muted-foreground">
        El técnico {d.tecnico ? `(${d.tecnico}) ` : ''}aún no llena este informe.
      </p>
    )
  }
  return (
    <>
      <div className="flex min-h-0 flex-1 flex-col gap-5 overflow-y-auto p-4">
        {d.puedeFirmar && (
          <p className="rounded-lg bg-amber-500/12 px-3 py-2 text-sm text-pretty text-amber-900 dark:text-amber-200">
            Revisa lo que se hizo en tu equipo y fírmalo. Si algo no está bien, recházalo con el
            motivo.
          </p>
        )}
        {d.estado === 'RECHAZADO' && d.motivoRechazo && (
          <p className="rounded-lg bg-destructive/10 px-3 py-2 text-sm text-destructive">
            Rechazado: “{d.motivoRechazo}”
          </p>
        )}
        <dl className="grid grid-cols-2 gap-x-4 gap-y-2 text-sm">
          <div>
            <dt className="text-xs text-muted-foreground">Tipo</dt>
            <dd>{TIPOS[d.tipo] ?? d.tipo}</dd>
          </div>
          <div>
            <dt className="text-xs text-muted-foreground">Técnico</dt>
            <dd>{d.tecnico ?? '—'}</dd>
          </div>
          <div>
            <dt className="text-xs text-muted-foreground">Fecha</dt>
            <dd>{fecha(d.fechaMantenimiento ?? d.fechaProgramada)}</dd>
          </div>
          <div>
            <dt className="text-xs text-muted-foreground">Próximo mantenimiento</dt>
            <dd>{d.proximoMantenimiento ? fecha(d.proximoMantenimiento) : '—'}</dd>
          </div>
        </dl>
        <section>
          <h3 className="mb-1.5 text-xs font-medium tracking-wide text-muted-foreground uppercase">
            Qué se hizo
          </h3>
          <ul className="grid gap-x-4 gap-y-0.5 text-sm sm:grid-cols-2">
            {hechas.map((t) => (
              <li key={t.clave} className="flex items-start gap-1.5">
                <Check className="mt-0.5 size-4 shrink-0 text-emerald-600" aria-hidden />
                {t.nombre}
              </li>
            ))}
          </ul>
        </section>
        {[
          ['Cómo se encontró', d.descripcion],
          ['Qué se hizo', d.accionesRealizadas],
          ['Repuestos', d.repuestosUtilizados],
          ['Observaciones del usuario', d.observacionesCliente],
        ].map(
          ([titulo, texto]) =>
            texto && (
              <section key={titulo}>
                <h3 className="mb-1 text-xs font-medium tracking-wide text-muted-foreground uppercase">
                  {titulo}
                </h3>
                <p className="text-sm whitespace-pre-line">{texto}</p>
              </section>
            ),
        )}
        <Fotos d={d} editable={false} />
        <p className="text-xs text-muted-foreground">
          {d.enviadoEn && `Enviado el ${fechaHora(d.enviadoEn)}`}
          {d.firmadoEn && ` · firmado el ${fechaHora(d.firmadoEn)}`}
        </p>
      </div>
      <footer className="flex flex-wrap justify-end gap-2 border-t p-3">
        {enviado && d.codigo && (
          <Button
            variant="outline"
            onClick={() =>
              setDocumento({
                ruta: `${API_MANTENIMIENTOS}/informes/${d.id}/pdf`,
                titulo: `Informe ${d.codigo}`,
              })
            }
          >
            <FileText aria-hidden />
            Ver PDF
          </Button>
        )}
        {d.puedeFirmar && (
          <>
            <Button variant="outline" onClick={() => setRechazando(true)}>
              <X aria-hidden />
              Rechazar
            </Button>
            <Button onClick={() => setFirmando(true)}>Firmar</Button>
          </>
        )}
      </footer>
      <VisorDocumento documento={documento} alCerrar={() => setDocumento(null)} />
      {firmando && (
        <DialogoFirmar
          titulo={`Firmar el informe ${d.codigo ?? ''}`}
          descripcion={`Confirmas que se hizo el mantenimiento de ${d.equipo.etiqueta} como dice el informe.`}
          alCerrar={() => setFirmando(false)}
          alFirmar={async (firma, observaciones) => {
            const nuevo = await api.post<DetalleInforme>(
              `${API_MANTENIMIENTOS}/informes/${d.id}/firmar`,
              { firma, observaciones },
            )
            queryClient.setQueryData(claveInforme(d.id), nuevo)
            toast.success('Informe firmado.')
            alCambiar()
          }}
        />
      )}
      {rechazando && (
        <DialogoRechazar
          titulo="Rechazar el informe"
          descripcion="El técnico lo corrige con tu motivo y te lo vuelve a enviar."
          alCerrar={() => setRechazando(false)}
          alRechazar={async (motivo) => {
            const nuevo = await api.post<DetalleInforme>(
              `${API_MANTENIMIENTOS}/informes/${d.id}/rechazar`,
              { motivo },
            )
            queryClient.setQueryData(claveInforme(d.id), nuevo)
            toast.success('Rechazado. El técnico verá tu motivo.')
            alCambiar()
          }}
        />
      )}
    </>
  )
}
