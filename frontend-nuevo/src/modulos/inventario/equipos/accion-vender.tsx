import { useState } from 'react'
import { useMutation, useQueryClient } from '@tanstack/react-query'
import { toast } from 'sonner'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { Textarea } from '@/components/ui/textarea'
import { BuscarPersona, type PersonaEncontrada } from '@/compartido/buscar-persona'
import { claseSelect } from '@/compartido/formulario'
import { Campo, FormularioDePanel, Opciones } from '@/compartido/panel'
import { api, ErrorApi } from '@/nucleo/api'
import { API_EQUIPOS, type DetalleEquipo } from './modelo'
import {
  CIERRE_PLANILLA,
  MAX_CUOTAS,
  aMes,
  cronograma,
  inicioAutomatico,
  nombreMes,
  precioEnTexto,
  type Modalidad,
  type Moneda,
} from './venta'

const MODALIDADES: { valor: Modalidad; titulo: string; detalle: string }[] = [
  {
    valor: 'PLANILLA',
    titulo: 'Descuento por planilla',
    detalle: 'En cuotas mensuales, con autorización de descuento (OSFC-TI-FT-06).',
  },
  {
    valor: 'ABONO',
    titulo: 'Abono en cuenta',
    detalle: 'El colaborador deposita y adjunta el voucher (OSF-TI-FT-06).',
  },
]

/** Para elegir otro mes de inicio: desde el mes en curso, trece meses */
const MESES_POSIBLES = Array.from({ length: 13 }, (_, i) => {
  const hoy = new Date()
  const fecha = new Date(hoy.getFullYear(), hoy.getMonth() + i, 1)
  return aMes(fecha.getFullYear(), fecha.getMonth())
})

/**
 * Vender el equipo a un colaborador con los formatos de TI: descuento por planilla (con su cronograma) o abono en
 * cuenta. El equipo queda reservado hasta que el comprador firma el formato.
 */
export function VenderEquipo({ e, alTerminar }: { e: DetalleEquipo; alTerminar: () => void }) {
  const queryClient = useQueryClient()
  const automatico = inicioAutomatico()
  const [modalidad, setModalidad] = useState<Modalidad>('PLANILLA')
  const [moneda, setMoneda] = useState<Moneda>('USD')
  const [comprador, setComprador] = useState<PersonaEncontrada | null>(null)
  const [precio, setPrecio] = useState('')
  const [cuotas, setCuotas] = useState(1)
  const [mesInicio, setMesInicio] = useState('')
  const [campos, setCampos] = useState({
    cargo: '',
    ciudad: 'Lima',
    estadoEquipo: 'Usado',
    capacidad: '',
    numero: '',
    imei: e.categoriaActivo === 'MOVIL' ? (e.numeroSerie ?? '') : '',
    accesorios: '',
    observaciones: '',
  })
  const [errores, setErrores] = useState<Record<string, string>>({})
  const planilla = modalidad === 'PLANILLA'
  const monto = Number(precio)
  const simbolo = moneda === 'USD' ? 'US$' : 'S/'
  const lista = planilla && monto >= 1 ? cronograma(monto, cuotas, mesInicio || automatico) : []
  const poner = (campo: keyof typeof campos) => (evento: { target: { value: string } }) =>
    setCampos((previos) => ({ ...previos, [campo]: evento.target.value }))

  const vender = useMutation({
    mutationFn: () =>
      api.post<{ actaId: number; codigo: string }>(
        `${API_EQUIPOS}/${encodeURIComponent(e.etiqueta)}/vender`,
        {
          personaId: comprador?.id,
          modalidad,
          moneda,
          precio: precio === '' ? null : monto,
          cuotas: planilla ? cuotas : null,
          mesInicio: planilla ? mesInicio || null : null,
          ciudad: planilla ? campos.ciudad : null,
          cargo: planilla ? campos.cargo : null,
          estadoEquipo: campos.estadoEquipo,
          capacidad: campos.capacidad,
          numero: campos.numero,
          imei: campos.imei,
          accesorios: campos.accesorios,
          observaciones: campos.observaciones,
        },
      ),
    onSuccess: (resultado) => {
      void queryClient.invalidateQueries({ queryKey: ['equipos'] })
      toast.success(
        `Venta registrada: ${e.etiqueta} queda reservado hasta que el comprador firme el formato ${resultado.codigo}.`,
      )
      alTerminar()
    },
    onError: (error) => {
      const respuesta = ErrorApi.desde(error)
      if (respuesta.estado === 422) {
        setErrores(respuesta.errores)
      } else {
        toast.error(respuesta.message)
      }
    },
  })

  return (
    <FormularioDePanel
      titulo={`Vender ${e.etiqueta}`}
      descripcion="El equipo queda reservado hasta que el comprador firme el formato de venta."
      alEnviar={() =>
        comprador ? vender.mutate() : setErrores({ personaId: 'Elige al comprador.' })
      }
      pie={
        <>
          <Button type="button" variant="outline" className="flex-1" onClick={alTerminar}>
            Cancelar
          </Button>
          <Button type="submit" className="flex-1" disabled={vender.isPending}>
            {vender.isPending ? 'Registrando…' : 'Registrar venta'}
          </Button>
        </>
      }
    >
      <Opciones
        nombre="modalidad"
        valor={modalidad}
        alElegir={setModalidad}
        opciones={MODALIDADES}
      />
      {errores.modalidad && <p className="text-sm text-destructive">{errores.modalidad}</p>}

      <Campo etiqueta="Comprador" htmlFor="venta-comprador" error={errores.personaId}>
        <BuscarPersona
          id="venta-comprador"
          elegida={comprador}
          alElegir={(persona) => {
            setComprador(persona)
            // El cargo de la autorización sale de la ficha del comprador (se puede corregir)
            setCampos((previos) => ({ ...previos, cargo: persona?.cargo ?? '' }))
            setErrores((previos) => ({ ...previos, personaId: '' }))
          }}
          invalido={!!errores.personaId}
        />
      </Campo>

      {planilla && (
        <div className="grid gap-3 sm:grid-cols-2">
          <Campo etiqueta="Cargo" htmlFor="venta-cargo" error={errores.cargo}>
            <Input
              id="venta-cargo"
              maxLength={150}
              placeholder="El de su ficha"
              value={campos.cargo}
              onChange={poner('cargo')}
            />
          </Campo>
          <Campo etiqueta="Ciudad de firma" htmlFor="venta-ciudad" error={errores.ciudad}>
            <Input
              id="venta-ciudad"
              maxLength={80}
              value={campos.ciudad}
              onChange={poner('ciudad')}
            />
          </Campo>
        </div>
      )}

      <div className="grid grid-cols-2 gap-3">
        <Campo etiqueta="Moneda" htmlFor="venta-moneda">
          <select
            id="venta-moneda"
            className={claseSelect}
            value={moneda}
            onChange={(evento) => setMoneda(evento.target.value as Moneda)}
          >
            <option value="USD">Dólares (US$)</option>
            <option value="PEN">Soles (S/)</option>
          </select>
        </Campo>
        <Campo
          etiqueta={`${planilla ? 'Precio total' : 'Precio pactado'} (${simbolo})`}
          htmlFor="venta-precio"
          error={errores.precio}
        >
          <Input
            id="venta-precio"
            type="number"
            min={1}
            step="0.01"
            inputMode="decimal"
            className="tabular-nums"
            value={precio}
            aria-invalid={!!errores.precio || undefined}
            onChange={(evento) => setPrecio(evento.target.value)}
          />
        </Campo>
        {planilla && (
          <>
            <Campo etiqueta="Cuotas" htmlFor="venta-cuotas" error={errores.cuotas}>
              <select
                id="venta-cuotas"
                className={claseSelect}
                value={cuotas}
                onChange={(evento) => setCuotas(Number(evento.target.value))}
              >
                {Array.from({ length: MAX_CUOTAS }, (_, i) => i + 1).map((n) => (
                  <option key={n} value={n}>
                    {n}
                  </option>
                ))}
              </select>
            </Campo>
            <Campo etiqueta="Primer descuento" htmlFor="venta-inicio" error={errores.mesInicio}>
              <select
                id="venta-inicio"
                className={claseSelect}
                value={mesInicio}
                onChange={(evento) => setMesInicio(evento.target.value)}
              >
                <option value="">Automático: {nombreMes(automatico)}</option>
                {MESES_POSIBLES.map((m) => (
                  <option key={m} value={m}>
                    {nombreMes(m)}
                  </option>
                ))}
              </select>
            </Campo>
          </>
        )}
      </div>

      {monto >= 1 && (
        <p className="rounded-lg bg-muted/50 px-3 py-2 text-sm">
          <span className="text-muted-foreground">Son:</span> {precioEnTexto(monto, moneda)}
        </p>
      )}
      {lista.length > 0 && (
        <div className="flex flex-col gap-2">
          <p className="text-xs text-pretty text-muted-foreground">
            La planilla cierra el {CIERRE_PLANILLA} de cada mes: hoy la primera cuota sería en{' '}
            {nombreMes(automatico)}.
          </p>
          <div className="max-h-48 overflow-auto rounded-md border">
            <table className="w-full text-sm">
              <thead className="sticky top-0 bg-muted text-xs text-muted-foreground">
                <tr>
                  <th className="px-3 py-1.5 text-left font-medium">Cuota</th>
                  <th className="px-3 py-1.5 text-left font-medium">Periodo</th>
                  <th className="px-3 py-1.5 text-right font-medium">Monto</th>
                </tr>
              </thead>
              <tbody className="divide-y">
                {lista.map((c) => (
                  <tr key={c.item}>
                    <td className="px-3 py-1 tabular-nums">{c.item}</td>
                    <td className="px-3 py-1">{c.periodo}</td>
                    <td className="px-3 py-1 text-right tabular-nums">
                      {simbolo} {c.monto.toFixed(2)}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      )}

      <fieldset className="flex flex-col gap-3 rounded-lg border p-3">
        <legend className="px-1 text-xs font-medium text-muted-foreground">
          Datos del equipo en el formato
        </legend>
        <div className="grid gap-3 sm:grid-cols-2">
          <Campo etiqueta="Estado" htmlFor="venta-estado">
            <Input
              id="venta-estado"
              maxLength={40}
              value={campos.estadoEquipo}
              onChange={poner('estadoEquipo')}
            />
          </Campo>
          <Campo etiqueta="Capacidad" htmlFor="venta-capacidad">
            <Input
              id="venta-capacidad"
              maxLength={60}
              placeholder="La del modelo (SSD / HDD)"
              value={campos.capacidad}
              onChange={poner('capacidad')}
            />
          </Campo>
          {e.categoriaActivo === 'MOVIL' && (
            <>
              <Campo etiqueta="Número" htmlFor="venta-numero">
                <Input
                  id="venta-numero"
                  maxLength={20}
                  inputMode="tel"
                  value={campos.numero}
                  onChange={poner('numero')}
                />
              </Campo>
              <Campo etiqueta="IMEI" htmlFor="venta-imei">
                <Input
                  id="venta-imei"
                  maxLength={20}
                  inputMode="numeric"
                  value={campos.imei}
                  onChange={poner('imei')}
                />
              </Campo>
            </>
          )}
          <Campo etiqueta="Accesorios" htmlFor="venta-accesorios" className="sm:col-span-2">
            <Input
              id="venta-accesorios"
              maxLength={200}
              placeholder="P. ej.: Cargador"
              value={campos.accesorios}
              onChange={poner('accesorios')}
            />
          </Campo>
        </div>
      </fieldset>

      <Campo etiqueta="Observaciones (opcional)" htmlFor="venta-observaciones">
        <Textarea
          id="venta-observaciones"
          rows={2}
          maxLength={2000}
          value={campos.observaciones}
          onChange={poner('observaciones')}
        />
      </Campo>
      {errores.equipo && <p className="text-sm text-destructive">{errores.equipo}</p>}
    </FormularioDePanel>
  )
}
