import { useState } from 'react'
import { useQuery, useQueryClient } from '@tanstack/react-query'
import { toast } from 'sonner'
import { Button } from '@/components/ui/button'
import {
  Command,
  CommandEmpty,
  CommandInput,
  CommandItem,
  CommandList,
} from '@/components/ui/command'
import { Input } from '@/components/ui/input'
import { Switch } from '@/components/ui/switch'
import { Textarea } from '@/components/ui/textarea'
import { BuscarPersona, type PersonaEncontrada } from '@/compartido/buscar-persona'
import { ahoraLocal, hoyLocal } from '@/compartido/formulario'
import { Campo, FormularioDePanel } from '@/compartido/panel'
import { Seleccion } from '@/compartido/seleccion'
import { cn } from '@/lib/utils'
import { api, ErrorApi } from '@/nucleo/api'
import { fecha } from '@/nucleo/formato'
import type { Pagina } from '@/nucleo/pagina'
import type { FilaEquipo } from '../equipos/modelo'
import {
  API_LINEAS,
  dinero,
  MOTIVOS_DEVOLUCION,
  numeroLegible,
  PARA_QUE_LINEA,
  type Linea,
  type OpcionesLineas,
} from './modelo'

/** Guardar un formulario del panel: los errores de cada campo a su sitio y lo demás, como aviso */
function useGuardar(alTerminar: () => void) {
  const queryClient = useQueryClient()
  const [guardando, setGuardando] = useState(false)
  const [errores, setErrores] = useState<Record<string, string>>({})
  const guardar = async (pedido: () => Promise<unknown>, aviso: string) => {
    setGuardando(true)
    setErrores({})
    try {
      await pedido()
      toast.success(aviso)
      void queryClient.invalidateQueries({ queryKey: ['lineas'] })
      void queryClient.invalidateQueries({ queryKey: ['equipos', 'lineas'] })
      alTerminar()
    } catch (error) {
      const e = ErrorApi.desde(error)
      if (e.estado === 422) {
        setErrores(e.errores)
      } else {
        toast.error(e.message)
      }
    } finally {
      setGuardando(false)
    }
  }
  return { guardando, errores, setErrores, guardar }
}

function Botones({
  guardando,
  texto,
  alCancelar,
}: {
  guardando: boolean
  texto: string
  alCancelar: () => void
}) {
  return (
    <>
      <Button
        type="button"
        variant="outline"
        className="flex-1"
        onClick={alCancelar}
        disabled={guardando}
      >
        Cancelar
      </Button>
      <Button type="submit" className="flex-1" disabled={guardando}>
        {guardando ? 'Guardando…' : texto}
      </Button>
    </>
  )
}

/** Los errores que no son de un campo del formulario */
const ErrorGeneral = ({ texto }: { texto?: string }) =>
  texto ? (
    <p role="alert" className="rounded-lg bg-destructive/10 px-3 py-2 text-sm text-destructive">
      {texto}
    </p>
  ) : null

const personaDeLaReserva = (linea: Linea): PersonaEncontrada | null =>
  linea.reserva && {
    id: linea.reserva.personaId,
    nombre: linea.reserva.persona,
    tipoDocumento: null,
    numeroDocumento: linea.reserva.personaDocumento,
    empresa: null,
    sede: null,
    cargo: null,
  }

/** Reservar una línea disponible, o corregir su reserva. El equipo es opcional: casi siempre va solo la línea. */
export function ReservarLinea({ linea, alTerminar }: { linea: Linea; alTerminar: () => void }) {
  const actual = linea.reserva
  const [persona, setPersona] = useState(personaDeLaReserva(linea))
  const [paraQue, setParaQue] = useState(actual?.paraQue ?? '')
  const [detalle, setDetalle] = useState(actual?.detalle ?? '')
  const [hasta, setHasta] = useState(actual?.hasta ?? '')
  const [equipo, setEquipo] = useState(
    actual?.equipoId ? { id: actual.equipoId, etiqueta: actual.equipo ?? '' } : null,
  )
  const { guardando, errores, setErrores, guardar } = useGuardar(alTerminar)

  const enviar = () => {
    const faltan: Record<string, string> = {}
    if (!persona) faltan.personaId = 'Elige para quién es la línea.'
    if (!paraQue) faltan.paraQue = 'Elige para qué se reserva.'
    if (paraQue === 'OTRO' && !detalle.trim()) faltan.detalle = 'Cuenta el motivo en una línea.'
    if (Object.keys(faltan).length) {
      setErrores(faltan)
      return
    }
    const datos = {
      personaId: persona!.id,
      paraQue,
      detalle: detalle.trim() || null,
      hasta: hasta || null,
      equipoId: equipo?.id ?? null,
    }
    const ruta = `${API_LINEAS}/${linea.id}/reserva`
    void guardar(
      () => (actual ? api.put(ruta, datos) : api.post(ruta, datos)),
      actual ? 'Reserva actualizada.' : `Línea reservada para ${persona!.nombre}.`,
    )
  }

  return (
    <FormularioDePanel
      titulo={`${actual ? 'Cambiar la reserva de' : 'Reservar'} ${numeroLegible(linea.numero)}`}
      descripcion="Se aparta para una persona: mientras tanto no se le puede asignar a otra."
      alEnviar={enviar}
      pie={
        <Botones
          guardando={guardando}
          texto={actual ? 'Guardar' : 'Reservar'}
          alCancelar={alTerminar}
        />
      }
    >
      <ErrorGeneral texto={errores.estado} />
      <Campo etiqueta="¿Para quién?" htmlFor="reserva-persona" error={errores.personaId}>
        <BuscarPersona
          id="reserva-persona"
          elegida={persona}
          alElegir={setPersona}
          invalido={!!errores.personaId}
        />
      </Campo>
      <Campo etiqueta="¿Para qué?" error={errores.paraQue}>
        <div role="radiogroup" aria-label="Para qué se reserva" className="flex flex-wrap gap-1.5">
          {PARA_QUE_LINEA.map((o) => (
            <label
              key={o.valor}
              className={cn(
                'cursor-pointer rounded-full border px-3 py-1 text-sm transition-colors hover:bg-muted has-focus-visible:outline-2 has-focus-visible:outline-ring',
                paraQue === o.valor && 'border-primary bg-primary/5 font-medium text-primary',
              )}
            >
              <input
                type="radio"
                name="para-que-linea"
                className="sr-only"
                checked={paraQue === o.valor}
                onChange={() => setParaQue(o.valor)}
              />
              {o.texto}
            </label>
          ))}
        </div>
      </Campo>
      <Campo
        etiqueta={paraQue === 'OTRO' ? 'Detalle' : 'Detalle (opcional)'}
        htmlFor="reserva-detalle"
        error={errores.detalle}
      >
        <Input
          id="reserva-detalle"
          maxLength={300}
          placeholder="P. ej., ingresa el 05/01"
          value={detalle}
          aria-invalid={!!errores.detalle || undefined}
          onChange={(e) => setDetalle(e.target.value)}
        />
      </Campo>
      <Campo
        etiqueta="¿Hasta cuándo? (opcional)"
        htmlFor="reserva-hasta"
        error={errores.hasta}
        ayuda="Si pasa la fecha, la reserva se marca como vencida; no se libera sola."
      >
        <Input
          id="reserva-hasta"
          type="date"
          min={hoyLocal()}
          className="w-44"
          value={hasta}
          aria-invalid={!!errores.hasta || undefined}
          onChange={(e) => setHasta(e.target.value)}
        />
      </Campo>
      <Campo
        etiqueta="Equipo (opcional)"
        error={errores.equipoId}
        ayuda="Solo si ya sabes con qué celular irá. Si no, se reserva solo la línea."
      >
        <ElegirEquipo elegido={equipo} alElegir={setEquipo} />
      </Campo>
    </FormularioDePanel>
  )
}

/** Buscar un celular por su etiqueta, modelo o serie */
function ElegirEquipo({
  elegido,
  alElegir,
}: {
  elegido: { id: number; etiqueta: string } | null
  alElegir: (equipo: { id: number; etiqueta: string } | null) => void
}) {
  const [texto, setTexto] = useState('')
  const buscado = texto.trim()
  const equipos = useQuery({
    queryKey: ['equipos', 'para-linea', buscado],
    queryFn: () => api.get<Pagina<FilaEquipo>>('/api/inventario/equipos', { busqueda: buscado }),
    enabled: buscado.length >= 3 && !elegido,
    placeholderData: (previo) => previo,
  })
  if (elegido) {
    return (
      <div className="flex items-center justify-between gap-3 rounded-lg border border-primary/40 bg-primary/5 px-2.5 py-1.5">
        <span className="text-sm font-medium">{elegido.etiqueta}</span>
        <Button type="button" variant="ghost" size="sm" onClick={() => alElegir(null)}>
          Quitar
        </Button>
      </div>
    )
  }
  return (
    <Command shouldFilter={false} className="h-auto rounded-lg border">
      <CommandInput
        aria-label="Buscar equipo"
        placeholder="Etiqueta, modelo o serie"
        value={texto}
        onValueChange={setTexto}
      />
      {buscado.length >= 3 && (
        <CommandList className="max-h-48">
          <CommandEmpty>{equipos.isLoading ? 'Buscando…' : 'Nada coincide.'}</CommandEmpty>
          {(equipos.data?.datos ?? []).map((e) => (
            <CommandItem
              key={e.id}
              value={String(e.id)}
              onSelect={() => alElegir({ id: e.id, etiqueta: e.etiqueta })}
            >
              <span className="min-w-0">
                <span className="block truncate font-medium">{e.etiqueta}</span>
                <span className="block truncate text-xs text-muted-foreground">
                  {[e.tipoActivo, e.fabricante, e.modelo, e.asignadoA && `lo tiene ${e.asignadoA}`]
                    .filter(Boolean)
                    .join(' · ')}
                </span>
              </span>
            </CommandItem>
          ))}
        </CommandList>
      )}
    </Command>
  )
}

/** Entregar la línea (sin un equipo nuevo). Reservada: a la persona de la reserva. De otra persona: forzando. */
export function AsignarLinea({ linea, alTerminar }: { linea: Linea; alTerminar: () => void }) {
  const reservada = linea.estado === 'RESERVADA'
  const [persona, setPersona] = useState(personaDeLaReserva(linea))
  const [cuando, setCuando] = useState(ahoraLocal)
  const [motivo, setMotivo] = useState('')
  const [notas, setNotas] = useState('')
  const { guardando, errores, setErrores, guardar } = useGuardar(alTerminar)
  const forzar = linea.estado === 'ASIGNADA' && !!persona && persona.id !== linea.personaId
  const equipo = linea.equipo ?? linea.reserva?.equipo

  const enviar = () => {
    const faltan: Record<string, string> = {}
    if (!persona) faltan.personaId = 'Elige a la persona.'
    if (forzar && !motivo.trim()) faltan.motivoForzar = 'Cuenta por qué no se devolvió antes.'
    if (Object.keys(faltan).length) {
      setErrores(faltan)
      return
    }
    void guardar(
      () =>
        api.post(`${API_LINEAS}/asignar`, {
          lineaId: linea.id,
          personaId: persona!.id,
          fechaAsignacion: cuando ? `${cuando}:00` : null,
          forzar,
          motivoForzar: motivo.trim() || null,
          observaciones: notas.trim() || null,
        }),
      `Línea asignada a ${persona!.nombre}.`,
    )
  }

  return (
    <FormularioDePanel
      titulo={`Asignar ${numeroLegible(linea.numero)}`}
      descripcion={
        equipo
          ? `Se entrega la línea; el chip está en ${equipo}. El equipo se asigna aparte, con su acta.`
          : 'Se entrega solo la línea (el chip), sin equipo.'
      }
      alEnviar={enviar}
      pie={<Botones guardando={guardando} texto="Asignar" alCancelar={alTerminar} />}
    >
      <ErrorGeneral texto={errores.lineas ?? errores.lineaId} />
      <Campo etiqueta="¿A quién?" htmlFor="asignar-persona" error={errores.personaId}>
        {reservada ? (
          <p className="rounded-lg border border-primary/40 bg-primary/5 p-2.5 text-sm font-medium">
            {persona?.nombre}
            <span className="block text-xs font-normal text-muted-foreground">
              La línea está reservada para esta persona. Para dársela a otra, libérala primero.
            </span>
          </p>
        ) : (
          <BuscarPersona
            id="asignar-persona"
            elegida={persona}
            alElegir={setPersona}
            invalido={!!errores.personaId}
          />
        )}
      </Campo>
      {forzar && (
        <Campo
          etiqueta={`¿Por qué no la devolvió ${linea.persona}?`}
          htmlFor="asignar-motivo"
          error={errores.motivoForzar}
          ayuda="Su asignación se cierra y queda anotado en el historial."
        >
          <Input
            id="asignar-motivo"
            value={motivo}
            aria-invalid={!!errores.motivoForzar || undefined}
            onChange={(e) => setMotivo(e.target.value)}
          />
        </Campo>
      )}
      <Campo etiqueta="Fecha de entrega" htmlFor="asignar-fecha" error={errores.fechaAsignacion}>
        <Input
          id="asignar-fecha"
          type="datetime-local"
          className="w-56"
          value={cuando}
          onChange={(e) => setCuando(e.target.value)}
        />
      </Campo>
      <Campo etiqueta="Observaciones (opcional)" htmlFor="asignar-notas">
        <Textarea
          id="asignar-notas"
          rows={3}
          value={notas}
          onChange={(e) => setNotas(e.target.value)}
        />
      </Campo>
    </FormularioDePanel>
  )
}

/** La persona devuelve la línea: vuelve a estar disponible */
export function DevolverLinea({ linea, alTerminar }: { linea: Linea; alTerminar: () => void }) {
  const [motivo, setMotivo] = useState('')
  const [cuando, setCuando] = useState(ahoraLocal)
  const [notas, setNotas] = useState('')
  const { guardando, errores, setErrores, guardar } = useGuardar(alTerminar)
  const enviar = () => {
    if (!motivo) {
      setErrores({ motivoDevolucion: 'Elige el motivo.' })
      return
    }
    void guardar(
      () =>
        api.post(`${API_LINEAS}/${linea.id}/devolver`, {
          fechaDevolucion: cuando ? `${cuando}:00` : null,
          motivoDevolucion: motivo,
          observaciones: notas.trim() || null,
        }),
      'Línea devuelta: ya está disponible.',
    )
  }
  return (
    <FormularioDePanel
      titulo={`Devolver ${numeroLegible(linea.numero)}`}
      descripcion={`La tiene ${linea.persona}. Al devolverla queda disponible.`}
      alEnviar={enviar}
      pie={<Botones guardando={guardando} texto="Devolver" alCancelar={alTerminar} />}
    >
      <ErrorGeneral texto={errores.general} />
      <Campo etiqueta="Motivo" htmlFor="devolver-motivo" error={errores.motivoDevolucion}>
        <Seleccion
          id="devolver-motivo"
          valor={motivo}
          alCambiar={setMotivo}
          opciones={MOTIVOS_DEVOLUCION}
          invalido={!!errores.motivoDevolucion}
        />
      </Campo>
      <Campo
        etiqueta="Fecha de devolución"
        htmlFor="devolver-fecha"
        error={errores.fechaDevolucion}
      >
        <Input
          id="devolver-fecha"
          type="datetime-local"
          className="w-56"
          value={cuando}
          onChange={(e) => setCuando(e.target.value)}
        />
      </Campo>
      <Campo etiqueta="Observaciones (opcional)" htmlFor="devolver-notas">
        <Textarea
          id="devolver-notas"
          rows={3}
          value={notas}
          onChange={(e) => setNotas(e.target.value)}
        />
      </Campo>
    </FormularioDePanel>
  )
}

/** Registrar una línea o corregir sus datos (el estado y la persona van aparte) */
export function EditarLinea({
  linea,
  alTerminar,
  alCrear,
}: {
  linea: Linea | null
  alTerminar: () => void
  alCrear?: (id: number) => void
}) {
  const [v, setV] = useState({
    numero: linea?.numero ?? '',
    planId: linea ? String(linea.planId) : '',
    contratoId: linea?.contratoId ? String(linea.contratoId) : '',
    empresaId: linea?.empresaId ? String(linea.empresaId) : '',
    aplicaDescuento: linea?.aplicaDescuento ?? false,
    iccid: linea?.iccid ?? '',
    equipoEtiqueta: linea?.equipo ?? '',
    fechaActivacion: linea?.fechaActivacion ?? '',
    observaciones: linea?.observaciones ?? '',
  })
  const poner = (cambios: Partial<typeof v>) => setV((a) => ({ ...a, ...cambios }))
  const { guardando, errores, guardar } = useGuardar(alTerminar)
  const opciones = useQuery({
    queryKey: ['lineas', 'opciones'],
    queryFn: () => api.get<OpcionesLineas>(`${API_LINEAS}/opciones`),
  })
  const o = opciones.data
  const plan = o?.planes.find((p) => String(p.id) === v.planId)
  // Los contratos del operador del plan; el que ya tiene se ve aunque esté inactivo
  const contratos = (o?.contratos ?? [])
    .filter((c) => !plan || c.operadorId === plan.operadorId)
    .map((c) => ({
      valor: String(c.id),
      titulo: `${c.codigo}${c.fechaFin ? ` · vence ${fecha(c.fechaFin)}` : ''}`,
    }))
  const conActual = (
    lista: { valor: string; titulo: string }[],
    valor: number | null | undefined,
    titulo: string | null | undefined,
  ) =>
    o && valor && titulo && !lista.some((x) => x.valor === String(valor))
      ? [{ valor: String(valor), titulo }, ...lista]
      : lista

  const enviar = () =>
    void guardar(
      async () => {
        const datos = {
          numero: v.numero,
          planId: v.planId ? Number(v.planId) : null,
          contratoId: v.contratoId ? Number(v.contratoId) : null,
          empresaId: v.empresaId ? Number(v.empresaId) : null,
          aplicaDescuento: v.aplicaDescuento,
          iccid: v.iccid.trim() || null,
          equipoEtiqueta: v.equipoEtiqueta.trim() || null,
          fechaActivacion: v.fechaActivacion || null,
          observaciones: v.observaciones.trim() || null,
        }
        if (linea) {
          await api.put(`${API_LINEAS}/${linea.id}`, datos)
        } else {
          const { id } = await api.post<{ id: number }>(API_LINEAS, datos)
          alCrear?.(id)
        }
      },
      linea ? 'Cambios guardados.' : 'Línea registrada: está disponible.',
    )

  return (
    <FormularioDePanel
      titulo={linea ? `Editar ${numeroLegible(linea.numero)}` : 'Nueva línea'}
      descripcion={linea ? undefined : 'Entra disponible; después se asigna o se reserva.'}
      alEnviar={enviar}
      pie={
        <Botones
          guardando={guardando}
          texto={linea ? 'Guardar' : 'Registrar'}
          alCancelar={alTerminar}
        />
      }
    >
      {opciones.isError && <ErrorGeneral texto={ErrorApi.desde(opciones.error).message} />}
      <Campo etiqueta="Número" htmlFor="linea-numero" error={errores.numero}>
        <Input
          id="linea-numero"
          inputMode="tel"
          placeholder="987 654 321"
          value={v.numero}
          aria-invalid={!!errores.numero || undefined}
          onChange={(e) => poner({ numero: e.target.value })}
        />
      </Campo>
      <Campo etiqueta="Plan" htmlFor="linea-plan" error={errores.planId}>
        <Seleccion
          id="linea-plan"
          valor={v.planId}
          // Otro plan puede ser de otro operador: su contrato ya no vale
          alCambiar={(planId) => {
            const nuevo = o?.planes.find((p) => String(p.id) === planId)
            const contrato = o?.contratos.find((c) => String(c.id) === v.contratoId)
            poner({
              planId,
              ...(contrato && nuevo && contrato.operadorId !== nuevo.operadorId
                ? { contratoId: '' }
                : {}),
              ...(nuevo && nuevo.cargoConDescuento == null ? { aplicaDescuento: false } : {}),
            })
          }}
          invalido={!!errores.planId}
          placeholder={opciones.isLoading ? 'Cargando…' : 'Elige el plan'}
          opciones={conActual(
            (o?.planes ?? []).map((p) => ({
              valor: String(p.id),
              titulo: `${p.operador} · ${p.nombre} · ${dinero(p.cargoFijo, p.moneda)}`,
            })),
            linea?.planId,
            linea && `${linea.operador} · ${linea.plan}`,
          )}
        />
      </Campo>
      {(v.aplicaDescuento || plan?.cargoConDescuento != null) && (
        <Campo etiqueta="Descuento" error={errores.aplicaDescuento}>
          <label className="flex items-center gap-2.5 text-sm">
            <Switch
              checked={v.aplicaDescuento}
              onCheckedChange={(aplicaDescuento) => poner({ aplicaDescuento })}
            />
            Paga con descuento
            {plan?.cargoConDescuento != null &&
              `: ${dinero(plan.cargoConDescuento, plan.moneda)} al mes`}
          </label>
        </Campo>
      )}
      <Campo etiqueta="Empresa" htmlFor="linea-empresa" error={errores.empresaId}>
        <Seleccion
          id="linea-empresa"
          valor={v.empresaId}
          alCambiar={(empresaId) => poner({ empresaId })}
          invalido={!!errores.empresaId}
          placeholder={opciones.isLoading ? 'Cargando…' : 'Elige la empresa'}
          opciones={conActual(
            (o?.empresas ?? []).map((e) => ({ valor: String(e.id), titulo: e.nombre })),
            linea?.empresaId,
            linea?.empresa,
          )}
        />
      </Campo>
      <Campo etiqueta="Contrato (opcional)" htmlFor="linea-contrato" error={errores.contratoId}>
        <Seleccion
          id="linea-contrato"
          valor={v.contratoId}
          alCambiar={(contratoId) => poner({ contratoId })}
          invalido={!!errores.contratoId}
          opciones={[
            { valor: '', titulo: 'Sin contrato' },
            ...conActual(
              contratos,
              v.contratoId === String(linea?.contratoId) ? linea?.contratoId : null,
              linea?.contrato,
            ),
          ]}
        />
      </Campo>
      <Campo etiqueta="ICCID del chip (opcional)" htmlFor="linea-iccid" error={errores.iccid}>
        <Input
          id="linea-iccid"
          className="font-mono"
          maxLength={22}
          value={v.iccid}
          aria-invalid={!!errores.iccid || undefined}
          onChange={(e) => poner({ iccid: e.target.value })}
        />
      </Campo>
      <Campo
        etiqueta="Equipo donde está el chip (opcional)"
        htmlFor="linea-equipo"
        error={errores.equipoId}
        ayuda={
          linea?.estado === 'ASIGNADA'
            ? 'Está asignada: su equipo cambia al asignar o devolver.'
            : 'La etiqueta del celular o módem.'
        }
      >
        <Input
          id="linea-equipo"
          disabled={linea?.estado === 'ASIGNADA'}
          value={v.equipoEtiqueta}
          aria-invalid={!!errores.equipoId || undefined}
          onChange={(e) => poner({ equipoEtiqueta: e.target.value })}
        />
      </Campo>
      <Campo etiqueta="Fecha de activación (opcional)" htmlFor="linea-activacion">
        <Input
          id="linea-activacion"
          type="date"
          className="w-44"
          value={v.fechaActivacion}
          onChange={(e) => poner({ fechaActivacion: e.target.value })}
        />
      </Campo>
      <Campo
        etiqueta="Observaciones (opcional)"
        htmlFor="linea-observaciones"
        error={errores.observaciones}
      >
        <Textarea
          id="linea-observaciones"
          rows={3}
          value={v.observaciones}
          onChange={(e) => poner({ observaciones: e.target.value })}
        />
      </Campo>
    </FormularioDePanel>
  )
}
