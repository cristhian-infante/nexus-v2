import { useState } from 'react'
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { useNavigate } from '@tanstack/react-router'
import { toast } from 'sonner'
import {
  Check,
  CircleAlert,
  CircleCheck,
  PackageCheck,
  ShieldCheck,
  Truck,
  Wrench,
} from 'lucide-react'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { Textarea } from '@/components/ui/textarea'
import { hoyLocal, parteJson } from '@/compartido/formulario'
import { Campo, FormularioDePanel, Opciones } from '@/compartido/panel'
import { ElegirProveedor } from '@/compartido/proveedor'
import { api, ErrorApi } from '@/nucleo/api'
import { fecha } from '@/nucleo/formato'
import { cn } from '@/lib/utils'
import { sinProveedor } from '@/modulos/operaciones/compras/modelo'
import {
  API_EQUIPOS,
  PENDIENTES_GARANTIA,
  RESULTADOS_GARANTIA,
  type CasoGarantia,
  type CierreGarantia,
  type PropuestaGarantia,
} from './modelo'

export type PasoDeGarantia = 'enviar' | 'visita' | 'volvio'

/**
 * La garantía en curso, a la vista en la cabecera: con quién está, cuántos días va, lo que falta y cómo avanza
 * (reportado → con el proveedor → volvió), con la acción que toca a la mano.
 */
export function AvisoDeGarantia({
  caso,
  puedeGestionar,
  alElegir,
}: {
  caso: CasoGarantia
  puedeGestionar: boolean
  alElegir: (paso: PasoDeGarantia) => void
}) {
  const enviado = caso.etapa === 'ENVIADO'
  const pasos = [
    { titulo: 'Reportado', hecho: true },
    { titulo: 'Con el proveedor', hecho: enviado },
    { titulo: 'Volvió', hecho: false },
  ]
  const dias = `${caso.diasFuera} ${caso.diasFuera === 1 ? 'día' : 'días'}`

  return (
    <div
      className={cn(
        'flex flex-wrap items-center gap-x-4 gap-y-3 border-t px-4 py-3 sm:px-5',
        caso.demorado ? 'bg-red-500/5' : 'bg-amber-500/5',
      )}
    >
      <ShieldCheck
        className={cn(
          'size-5 shrink-0',
          caso.demorado ? 'text-red-600 dark:text-red-400' : 'text-amber-600 dark:text-amber-400',
        )}
        aria-hidden
      />
      <div className="min-w-0 flex-1 basis-64">
        <p className="text-sm font-medium text-pretty">
          Garantía con {caso.proveedor}
          {caso.numeroCaso ? ` · caso ${caso.numeroCaso}` : ''}
          <span className="font-normal text-muted-foreground tabular-nums">
            {' · '}
            {enviado ? `${dias} fuera` : `${dias} esperando al proveedor (sigue en uso)`}
          </span>
          {caso.demorado && (
            <span className="ml-1.5 rounded-full bg-red-500/15 px-2 py-0.5 text-[11px] font-medium text-red-700 dark:text-red-400">
              Demorado
            </span>
          )}
        </p>
        <ol
          className="mt-1.5 flex flex-wrap items-center gap-x-2 gap-y-1"
          aria-label="Avance del caso"
        >
          {pasos.map((p, i) => (
            <li key={p.titulo} className="flex items-center gap-1.5 text-xs">
              <span
                className={cn(
                  'grid size-4 place-items-center rounded-full',
                  p.hecho
                    ? 'bg-emerald-600 text-white'
                    : 'border bg-background text-muted-foreground',
                )}
                aria-hidden
              >
                {p.hecho ? (
                  <Check className="size-2.5" />
                ) : (
                  <span className="text-[9px]">{i + 1}</span>
                )}
              </span>
              <span className={cn(!p.hecho && 'text-muted-foreground')}>
                {p.titulo}
                <span className="sr-only">{p.hecho ? ': hecho' : ': pendiente'}</span>
              </span>
              {i < pasos.length - 1 && <span className="h-px w-4 bg-border" aria-hidden />}
            </li>
          ))}
        </ol>
        {caso.pendiente && (
          <p className="mt-1 text-xs font-medium text-amber-700 dark:text-amber-400">
            Falta: {caso.pendiente}
            {caso.pendienteEstimada ? ` (estimado ${fecha(caso.pendienteEstimada)})` : ''}
          </p>
        )}
      </div>
      {puedeGestionar && (
        <div className="flex w-full gap-2 sm:w-auto">
          {enviado ? (
            <>
              <Button
                variant="outline"
                size="sm"
                className="flex-1"
                onClick={() => alElegir('visita')}
              >
                <Wrench aria-hidden />
                Registrar avance
              </Button>
              <Button size="sm" className="flex-1" onClick={() => alElegir('volvio')}>
                <PackageCheck aria-hidden />
                Registrar que volvió
              </Button>
            </>
          ) : (
            <>
              <Button
                variant="outline"
                size="sm"
                className="flex-1"
                onClick={() => alElegir('enviar')}
              >
                <Truck aria-hidden />
                Se lo llevó
              </Button>
              <Button size="sm" className="flex-1" onClick={() => alElegir('visita')}>
                <Wrench aria-hidden />
                Registrar visita
              </Button>
            </>
          )}
        </div>
      )}
    </div>
  )
}

/** Manejo común: al guardar se recarga todo lo del equipo (cambió de estado) */
function useGuardarGarantia<T>(
  accion: () => Promise<T>,
  alGuardar: (resultado: T) => void,
  setErrores: (errores: Record<string, string>) => void,
) {
  const queryClient = useQueryClient()
  return useMutation({
    mutationFn: accion,
    onSuccess: (resultado) => {
      void queryClient.invalidateQueries({ queryKey: ['equipos'] })
      alGuardar(resultado)
    },
    onError: (error) => {
      const respuesta = ErrorApi.desde(error)
      if (respuesta.estado === 422 && Object.keys(respuesta.errores).length) {
        setErrores(respuesta.errores)
      } else {
        toast.error(respuesta.message)
      }
    },
  })
}

const Botones = ({
  cancelar,
  texto,
  ocupado,
}: {
  cancelar: () => void
  texto: string
  ocupado: boolean
}) => (
  <>
    <Button type="button" variant="outline" className="flex-1" onClick={cancelar}>
      Cancelar
    </Button>
    <Button type="submit" className="flex-1" disabled={ocupado}>
      {ocupado ? 'Guardando…' : texto}
    </Button>
  </>
)

/** Abrir el caso con el proveedor: se propone el de la última compra y se avisa si la garantía está vigente */
export function AbrirGarantia({
  etiqueta,
  alTerminar,
}: {
  etiqueta: string
  alTerminar: () => void
}) {
  const url = `${API_EQUIPOS}/${encodeURIComponent(etiqueta)}/garantias`
  const propuesta = useQuery({
    queryKey: ['equipos', 'garantias', etiqueta, 'propuesta'],
    queryFn: () => api.get<PropuestaGarantia>(`${url}/propuesta`).catch(() => null),
    gcTime: 0,
  })
  const p = propuesta.data
  const [campos, setCampos] = useState<Record<string, string> | null>(null)
  const [errores, setErrores] = useState<Record<string, string>>({})
  if (propuesta.isFetched && !campos) {
    setCampos({
      proveedor: p && !sinProveedor(p) ? (p.proveedor ?? '') : '',
      contacto: p?.contacto ?? '',
      numeroCaso: '',
      fechaReporte: hoyLocal(),
      falla: '',
    })
  }
  const c = campos ?? {}
  const poner = (campo: string) => (evento: { target: { value: string } }) =>
    setCampos((previos) => ({ ...previos, [campo]: evento.target.value }))

  const abrir = useGuardarGarantia(
    () =>
      api.post<CasoGarantia>(url, {
        proveedor: c.proveedor,
        contacto: c.contacto || null,
        numeroCaso: c.numeroCaso || null,
        falla: c.falla,
        fechaReporte: c.fechaReporte || null,
      }),
    () => {
      toast.success(
        'Caso de garantía abierto. El equipo sigue en uso hasta que el proveedor se lo lleve.',
      )
      alTerminar()
    },
    setErrores,
  )

  const enviar = () => {
    const faltan: Record<string, string> = {}
    if (!c.proveedor?.trim()) faltan.proveedor = 'Elige el proveedor.'
    if (!c.falla?.trim()) faltan.falla = 'Cuenta qué tiene el equipo.'
    setErrores(faltan)
    if (!Object.keys(faltan).length) {
      abrir.mutate()
    }
  }

  return (
    <FormularioDePanel
      titulo={`Enviar ${etiqueta} a garantía`}
      descripcion="Abre el caso con el proveedor. El equipo queda En garantía hasta que vuelva."
      alEnviar={enviar}
      pie={<Botones cancelar={alTerminar} texto="Abrir caso" ocupado={abrir.isPending} />}
    >
      {p?.garantiaHasta ? (
        <p
          className={cn(
            'flex items-start gap-2 rounded-lg px-3 py-2 text-sm',
            p.garantiaVigente
              ? 'bg-emerald-500/10 text-emerald-800 dark:text-emerald-300'
              : 'bg-red-500/10 text-red-800 dark:text-red-300',
          )}
        >
          {p.garantiaVigente ? (
            <CircleCheck className="mt-0.5 size-4 shrink-0" aria-hidden />
          ) : (
            <CircleAlert className="mt-0.5 size-4 shrink-0" aria-hidden />
          )}
          Garantía {p.garantiaVigente ? 'vigente hasta' : 'vencida el'} {fecha(p.garantiaHasta)}
          {p.compra ? ` · según la compra ${p.compra}` : ''}
        </p>
      ) : (
        propuesta.isFetched && (
          <p className="rounded-lg bg-muted/50 px-3 py-2 text-sm text-muted-foreground">
            El equipo no tiene registrada una compra con garantía: revisa que la cubra.
          </p>
        )
      )}
      <div className="grid gap-3 sm:grid-cols-2">
        <Campo etiqueta="Proveedor" htmlFor="g-proveedor" error={errores.proveedor}>
          <ElegirProveedor
            id="g-proveedor"
            valor={c.proveedor ?? ''}
            alCambiar={(value) => poner('proveedor')({ target: { value } })}
            invalido={!!errores.proveedor}
          />
        </Campo>
        <Campo etiqueta="N° de caso del proveedor" htmlFor="g-caso">
          <Input
            id="g-caso"
            maxLength={100}
            placeholder="Si ya te lo dieron"
            value={c.numeroCaso ?? ''}
            onChange={poner('numeroCaso')}
          />
        </Campo>
        <Campo etiqueta="Contacto del proveedor" htmlFor="g-contacto">
          <Input
            id="g-contacto"
            maxLength={255}
            value={c.contacto ?? ''}
            onChange={poner('contacto')}
          />
        </Campo>
        <Campo etiqueta="Fecha de reporte" htmlFor="g-fecha" error={errores.fechaReporte}>
          <Input
            id="g-fecha"
            type="date"
            max={hoyLocal()}
            value={c.fechaReporte ?? ''}
            onChange={poner('fechaReporte')}
          />
        </Campo>
      </div>
      <Campo etiqueta="Falla reportada" htmlFor="g-falla" error={errores.falla}>
        <Textarea
          id="g-falla"
          rows={3}
          maxLength={2000}
          placeholder="Qué tiene el equipo y qué se probó"
          value={c.falla ?? ''}
          aria-invalid={!!errores.falla || undefined}
          onChange={poner('falla')}
        />
      </Campo>
      {errores.general && <p className="text-sm text-destructive">{errores.general}</p>}
    </FormularioDePanel>
  )
}

/** El proveedor se llevó el equipo: desde esa fecha se cuentan los días fuera */
export function EnviarGarantia({
  caso,
  alTerminar,
}: {
  caso: CasoGarantia
  alTerminar: () => void
}) {
  const [fechaEnvio, setFechaEnvio] = useState(hoyLocal())
  const [numeroCaso, setNumeroCaso] = useState(caso.numeroCaso ?? '')
  const [errores, setErrores] = useState<Record<string, string>>({})
  const enviar = useGuardarGarantia(
    () =>
      api.post<CasoGarantia>(`/api/inventario/garantias/${caso.id}/enviar`, {
        fechaEnvio: fechaEnvio || null,
        numeroCaso: numeroCaso || null,
      }),
    () => {
      toast.success('Marcado como enviado al proveedor.')
      alTerminar()
    },
    setErrores,
  )

  return (
    <FormularioDePanel
      titulo="El proveedor se llevó el equipo"
      descripcion="Pasa a En reparación (sigue asignado a su persona) y desde esta fecha se cuentan los días que está fuera."
      alEnviar={() => enviar.mutate()}
      pie={<Botones cancelar={alTerminar} texto="Guardar" ocupado={enviar.isPending} />}
    >
      <div className="grid gap-3 sm:grid-cols-2">
        <Campo etiqueta="Fecha de envío" htmlFor="g-envio" error={errores.fechaEnvio}>
          <Input
            id="g-envio"
            type="date"
            max={hoyLocal()}
            value={fechaEnvio}
            onChange={(evento) => setFechaEnvio(evento.target.value)}
          />
        </Campo>
        <Campo etiqueta="N° de caso del proveedor" htmlFor="g-caso-envio">
          <Input
            id="g-caso-envio"
            maxLength={100}
            value={numeroCaso}
            onChange={(evento) => setNumeroCaso(evento.target.value)}
          />
        </Campo>
      </div>
    </FormularioDePanel>
  )
}

/**
 * Una visita del técnico o la devolución del proveedor: si quedó solucionado se cierra el caso con su resultado; si
 * no, queda abierto con lo que falta. Se puede adjuntar el formato que dejó el técnico.
 */
export function IntervencionGarantia({
  caso,
  volvio,
  alTerminar,
}: {
  caso: CasoGarantia
  /** Se entró por "Registrar que volvió": empieza como solucionado */
  volvio: boolean
  alTerminar: () => void
}) {
  const navigate = useNavigate()
  const [fechaIntervencion, setFechaIntervencion] = useState(hoyLocal())
  const [detalle, setDetalle] = useState('')
  const [solucionado, setSolucionado] = useState<'SI' | 'NO' | null>(volvio ? 'SI' : null)
  const [resultado, setResultado] = useState<string | null>(null)
  const [serieNueva, setSerieNueva] = useState('')
  const [pendienteTipo, setPendienteTipo] = useState<string | null>(null)
  const [pendiente, setPendiente] = useState('')
  const [fechaEstimada, setFechaEstimada] = useState('')
  const [formato, setFormato] = useState<File | null>(null)
  const [solucion, setSolucion] = useState('')
  const [errores, setErrores] = useState<Record<string, string>>({})
  const resuelto = solucionado === 'SI'
  const anteriores = caso.intervenciones ?? []

  const guardar = useGuardarGarantia(
    () => {
      const datos = new FormData()
      datos.append(
        'datos',
        parteJson({
          fecha: fechaIntervencion || null,
          detalle,
          solucionado: solucionado === null ? null : resuelto,
          resultado: resuelto ? resultado : null,
          numeroSerieNuevo: resuelto && resultado === 'REEMPLAZADO' ? serieNueva : null,
          pendienteTipo: solucionado === 'NO' ? pendienteTipo : null,
          pendiente: solucionado === 'NO' ? pendiente : null,
          fechaEstimada: solucionado === 'NO' ? fechaEstimada || null : null,
          solucion: resuelto ? solucion : null,
        }),
      )
      if (formato) {
        datos.append('archivo', formato)
      }
      return api.post<CierreGarantia>(`/api/inventario/garantias/${caso.id}/intervenciones`, datos)
    },
    (cierre) => {
      alTerminar()
      if (cierre.equipoNuevo) {
        toast.success(
          cierre.personaId
            ? `Se registró ${cierre.equipoNuevo}. Asígnaselo a la misma persona para generar su acta.`
            : `Se registró ${cierre.equipoNuevo} como disponible.`,
        )
        void navigate({
          to: '/inventario/equipos/$etiqueta',
          params: { etiqueta: cierre.equipoNuevo },
        })
      } else {
        toast.success(
          resuelto
            ? 'Intervención registrada: caso de garantía cerrado.'
            : 'Intervención registrada: el caso sigue abierto con lo que falta.',
        )
      }
    },
    setErrores,
  )

  const enviar = () => {
    const faltan: Record<string, string> = {}
    if (!detalle.trim()) faltan.detalle = 'Cuenta qué hizo el proveedor.'
    if (!solucionado) faltan.solucionado = 'Indica si quedó solucionado.'
    if (resuelto && !resultado) faltan.resultado = 'Elige qué hizo el proveedor con el equipo.'
    if (resuelto && resultado === 'REEMPLAZADO' && !serieNueva.trim())
      faltan.numeroSerieNuevo = 'Escribe la serie del equipo nuevo.'
    if (resuelto && !solucion.trim()) faltan.solucion = 'Escribe qué resolvió la falla reportada.'
    if (solucionado === 'NO' && !pendienteTipo) faltan.pendienteTipo = 'Elige qué falta.'
    setErrores(faltan)
    if (!Object.keys(faltan).length) {
      guardar.mutate()
    }
  }

  return (
    <FormularioDePanel
      titulo={
        caso.etapa === 'REPORTADO'
          ? 'Visita del técnico del proveedor'
          : volvio
            ? 'El proveedor devolvió el equipo'
            : 'Avance del proveedor'
      }
      descripcion={`${caso.proveedor}${caso.numeroCaso ? ` · caso ${caso.numeroCaso}` : ''}`}
      alEnviar={enviar}
      pie={
        <Botones
          cancelar={alTerminar}
          texto={resuelto ? 'Guardar y cerrar caso' : 'Guardar'}
          ocupado={guardar.isPending}
        />
      }
    >
      <div className="rounded-lg bg-muted/40 p-3 text-sm">
        <p className="text-[11px] font-medium text-muted-foreground">Falla reportada</p>
        <p className="mt-0.5 whitespace-pre-line">{caso.falla}</p>
        {anteriores.length > 0 ? (
          <ol className="mt-2 flex flex-col gap-1.5 border-t pt-2" aria-label="Visitas anteriores">
            {anteriores.map((v, i) => (
              <li key={v.id} className="text-xs">
                <span className="text-muted-foreground tabular-nums">
                  Visita {i + 1} · {fecha(v.fecha)}:{' '}
                </span>
                {v.detalle}
                {v.pendiente && (
                  <span className="text-amber-700 dark:text-amber-400">
                    {' '}
                    · faltaba: {v.pendiente}
                  </span>
                )}
              </li>
            ))}
          </ol>
        ) : (
          caso.pendiente && (
            <p className="mt-2 text-xs font-medium text-amber-700 dark:text-amber-400">
              Faltaba: {caso.pendiente}
            </p>
          )
        )}
      </div>

      <Campo
        etiqueta="Fecha"
        htmlFor="g-fecha-int"
        error={errores.fecha ?? errores.fechaDevolucion}
        className="sm:w-48"
      >
        <Input
          id="g-fecha-int"
          type="date"
          max={hoyLocal()}
          value={fechaIntervencion}
          onChange={(evento) => setFechaIntervencion(evento.target.value)}
        />
      </Campo>
      <Campo etiqueta="¿Qué hizo?" htmlFor="g-detalle" error={errores.detalle}>
        <Textarea
          id="g-detalle"
          rows={2}
          maxLength={2000}
          placeholder="P. ej.: cambió el teclado; la pantalla también está dañada"
          value={detalle}
          aria-invalid={!!errores.detalle || undefined}
          onChange={(evento) => setDetalle(evento.target.value)}
        />
      </Campo>

      <Campo etiqueta="¿Quedó solucionado?" error={errores.solucionado}>
        <Opciones
          nombre="solucionado"
          valor={solucionado}
          alElegir={setSolucionado}
          opciones={[
            { valor: 'SI', titulo: 'Sí, se cierra el caso' },
            { valor: 'NO', titulo: 'No, falta algo' },
          ]}
        />
      </Campo>

      {resuelto && (
        <Campo etiqueta="¿Qué hizo el proveedor con el equipo?" error={errores.resultado}>
          <Opciones
            nombre="resultado"
            columnas={1}
            valor={resultado}
            alElegir={setResultado}
            opciones={RESULTADOS_GARANTIA}
          />
        </Campo>
      )}
      {resuelto && resultado === 'REEMPLAZADO' && (
        <Campo
          etiqueta="N° de serie del equipo nuevo"
          htmlFor="g-serie"
          error={errores.numeroSerieNuevo ?? errores.numeroSerie}
          ayuda="Se registra con los mismos datos y la siguiente etiqueta. Si este estaba asignado, se devuelve con su acta y luego asignas el nuevo a la misma persona."
        >
          <Input
            id="g-serie"
            maxLength={255}
            value={serieNueva}
            onChange={(evento) => setSerieNueva(evento.target.value)}
          />
        </Campo>
      )}
      {resuelto && (
        <Campo
          etiqueta="Solución del caso"
          htmlFor="g-solucion"
          error={errores.solucion}
          ayuda="Qué resolvió la falla reportada, aunque haya sido en una visita anterior. Es lo que se verá como resumen del caso."
        >
          <div className="flex flex-wrap gap-1.5">
            {anteriores.map((v, i) => (
              <button
                key={v.id}
                type="button"
                className="max-w-full truncate rounded-full border bg-background px-3 py-1 text-xs hover:bg-muted"
                onClick={() => setSolucion(v.detalle)}
              >
                Usar visita {i + 1}: {v.detalle}
              </button>
            ))}
            <button
              type="button"
              className="rounded-full border bg-background px-3 py-1 text-xs hover:bg-muted disabled:opacity-50"
              disabled={!detalle.trim()}
              onClick={() => setSolucion(detalle)}
            >
              Usar esta visita
            </button>
          </div>
          <Textarea
            id="g-solucion"
            rows={2}
            maxLength={2000}
            placeholder="P. ej.: se cambió la placa y el puerto HDMI volvió a funcionar"
            value={solucion}
            aria-invalid={!!errores.solucion || undefined}
            onChange={(evento) => setSolucion(evento.target.value)}
          />
        </Campo>
      )}

      {solucionado === 'NO' && (
        <div className="flex flex-col gap-3 rounded-lg border border-amber-500/30 bg-amber-500/5 p-3">
          <div className="flex flex-wrap gap-1.5" role="radiogroup" aria-label="Qué falta">
            {PENDIENTES_GARANTIA.map((t) => (
              <button
                key={t.valor}
                type="button"
                role="radio"
                aria-checked={pendienteTipo === t.valor}
                className={cn(
                  'rounded-full border px-3 py-1 text-xs font-medium',
                  pendienteTipo === t.valor
                    ? 'border-primary bg-primary text-primary-foreground'
                    : 'bg-background',
                )}
                onClick={() => setPendienteTipo(t.valor)}
              >
                {t.titulo}
              </button>
            ))}
          </div>
          {errores.pendienteTipo && (
            <p className="text-sm text-destructive">{errores.pendienteTipo}</p>
          )}
          <div className="grid gap-3 sm:grid-cols-[1fr_11rem]">
            <Campo etiqueta="¿Qué falta?" htmlFor="g-pendiente" error={errores.pendiente}>
              <Input
                id="g-pendiente"
                maxLength={500}
                placeholder="P. ej.: pantalla nueva"
                value={pendiente}
                onChange={(evento) => setPendiente(evento.target.value)}
              />
            </Campo>
            <Campo etiqueta="Fecha estimada" htmlFor="g-estimada" error={errores.fechaEstimada}>
              <Input
                id="g-estimada"
                type="date"
                min={fechaIntervencion}
                value={fechaEstimada}
                onChange={(evento) => setFechaEstimada(evento.target.value)}
              />
            </Campo>
          </div>
          <p className="text-xs text-muted-foreground">
            El caso sigue abierto con el mismo número; cuando el proveedor vuelva, registras otro
            avance.
          </p>
        </div>
      )}

      <Campo
        etiqueta="Formato del proveedor (PDF, opcional)"
        htmlFor="g-formato"
        error={errores.archivo}
        ayuda="El que deja el técnico en esta visita."
      >
        <Input
          id="g-formato"
          type="file"
          accept="application/pdf"
          className="py-1.5"
          onChange={(evento) => setFormato(evento.target.files?.[0] ?? null)}
        />
      </Campo>
    </FormularioDePanel>
  )
}
