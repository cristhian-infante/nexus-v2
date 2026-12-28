import { useState } from 'react'
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { toast } from 'sonner'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { EntradaDeRed } from '@/compartido/entrada-de-red'
import { errorDeImei, errorDeIp, errorDeMac, formatearMac } from '@/compartido/red'
import { Skeleton } from '@/components/ui/skeleton'
import { Textarea } from '@/components/ui/textarea'
import { Seleccion } from '@/compartido/seleccion'
import { Campo, FormularioDePanel } from '@/compartido/panel'
import { api, ErrorApi } from '@/nucleo/api'
import { consultaEquipo } from './consultas'
import {
  API_EQUIPOS,
  DATOS_POR_CATEGORIA,
  type CategoriaActivo,
  type DetalleEquipo,
  type OpcionesEquipo,
} from './modelo'

/** La etiqueta que le tocaría con otra empresa o tipo (GET /siguiente-etiqueta) */
interface SiguienteEtiqueta {
  etiqueta: string | null
  aviso: string | null
}

type Campos = {
  empresaId: string
  sedeId: string
  fabricanteId: string
  tipoActivoId: string
  modeloId: string
  numeroSerie: string
  imei2: string
  color: string
  notasCondicion: string
  ip: string
  macWifi: string
  macEthernet: string
  nombrePc: string
  nombreUsuarioPc: string
  dominio: string
  sistemaOperativoId: string
}

const texto = (valor: number | string | null | undefined) => (valor == null ? '' : String(valor))
const numero = (valor: string) => (valor ? Number(valor) : null)

const camposDe = (e: DetalleEquipo): Campos => ({
  empresaId: texto(e.empresa?.id),
  sedeId: texto(e.sede?.id),
  fabricanteId: texto(e.fabricante?.id),
  tipoActivoId: texto(e.tipoActivo?.id),
  modeloId: texto(e.modelo?.id),
  numeroSerie: texto(e.numeroSerie),
  imei2: texto(e.imei2),
  color: texto(e.color),
  notasCondicion: texto(e.notasCondicion),
  ip: texto(e.ip),
  macWifi: formatearMac(texto(e.macWifi)),
  macEthernet: formatearMac(texto(e.macEthernet)),
  nombrePc: texto(e.nombrePc),
  nombreUsuarioPc: texto(e.nombreUsuarioPc),
  dominio: texto(e.dominio),
  sistemaOperativoId: texto(e.sistemaOperativo?.id),
})

/**
 * Editar los datos del equipo sin salir de donde se está (lista o ficha): el equipo y, según su categoría, la red y
 * el PC. El software, los accesos remotos y la VPN se editan en su pestaña: aquí se reenvían tal cual.
 */
export function EditarEquipo({
  etiqueta,
  alTerminar,
}: {
  etiqueta: string
  /** Con la etiqueta con la que quedó (cambia si se corrigió) */
  alTerminar: (etiqueta?: string) => void
}) {
  const detalle = useQuery(consultaEquipo(etiqueta))
  const opciones = useQuery({
    queryKey: ['equipos', 'opciones'],
    queryFn: () => api.get<OpcionesEquipo>(`${API_EQUIPOS}/opciones`),
    staleTime: 5 * 60_000,
  })

  if (!detalle.data || !opciones.data) {
    return (
      <div className="flex flex-col gap-3 p-4" aria-label="Cargando">
        <Skeleton className="h-6 w-48" />
        {Array.from({ length: 6 }, (_, i) => (
          <Skeleton key={i} className="h-9 w-full" />
        ))}
      </div>
    )
  }
  return <Formulario e={detalle.data} opciones={opciones.data} alTerminar={alTerminar} />
}

type DatoDeRed = 'ip' | 'macWifi' | 'macEthernet'

function Formulario({
  e,
  opciones,
  alTerminar,
}: {
  e: DetalleEquipo
  opciones: OpcionesEquipo
  alTerminar: (etiqueta?: string) => void
}) {
  const queryClient = useQueryClient()
  const [c, setCampos] = useState<Campos>(() => camposDe(e))
  const [corregir, setCorregir] = useState(true)
  const [errores, setErrores] = useState<Record<string, string>>({})
  const poner = (campo: keyof Campos) => (valor: string) =>
    setCampos((previos) => ({ ...previos, [campo]: valor }))
  const escribir = (campo: keyof Campos) => (evento: { target: { value: string } }) =>
    poner(campo)(evento.target.value)

  const [imeiRevisado, setImeiRevisado] = useState({ numeroSerie: false, imei2: false })
  const errorDelImei = (campo: keyof typeof imeiRevisado) =>
    imeiRevisado[campo] ? errorDeImei(c[campo]) : undefined

  // MAC e IP: se avisa al salir del campo, sin esperar a guardar
  const [revisados, setRevisados] = useState<Partial<Record<DatoDeRed, boolean>>>({})
  const errorDeRed = (campo: DatoDeRed) =>
    errores[campo] ||
    (revisados[campo] ? (campo === 'ip' ? errorDeIp : errorDeMac)(c[campo]) : undefined)
  const escribirDeRed = (campo: DatoDeRed) => (valor: string) => {
    poner(campo)(valor)
    setErrores((previos) => ({ ...previos, [campo]: '' }))
  }

  const tipo = opciones.tiposActivo.find((t) => String(t.id) === c.tipoActivoId)
  const categoria: CategoriaActivo =
    tipo?.categoria ?? (e.categoriaActivo as CategoriaActivo | null) ?? 'COMPUTO'
  // Una tableta sin chip guarda su serie, con letras: a esa no se le da formato de IMEI
  const conImei = categoria === 'MOVIL' && /^\d+$/.test(e.numeroSerie ?? '')
  const lleva = (campo: (typeof DATOS_POR_CATEGORIA)[CategoriaActivo][number]) =>
    DATOS_POR_CATEGORIA[categoria].includes(campo)
  const fabricante = opciones.fabricantes.find((f) => String(f.id) === c.fabricanteId)
  // Los tipos del fabricante y los modelos de ambos; si el servidor no los relaciona, se muestran todos
  const tiposDelFabricante = fabricante?.tipoActivoIds
  const tipos = tiposDelFabricante
    ? opciones.tiposActivo.filter((t) => tiposDelFabricante.includes(t.id))
    : opciones.tiposActivo
  const modelos = opciones.modelos.filter(
    (m) =>
      (m.fabricanteId === undefined || String(m.fabricanteId) === c.fabricanteId) &&
      (m.tipoActivoId === undefined || String(m.tipoActivoId) === c.tipoActivoId),
  )

  // Otra empresa u otro tipo: la etiqueta ya no les corresponde y se propone la que tocaría
  const cambioDeEtiqueta =
    !!c.empresaId &&
    !!c.tipoActivoId &&
    (c.empresaId !== texto(e.empresa?.id) || c.tipoActivoId !== texto(e.tipoActivo?.id))
  const siguiente = useQuery({
    queryKey: ['equipos', 'siguiente-etiqueta', c.empresaId, c.tipoActivoId],
    queryFn: () =>
      api.get<SiguienteEtiqueta>(`${API_EQUIPOS}/siguiente-etiqueta`, {
        empresaId: c.empresaId,
        tipoActivoId: c.tipoActivoId,
      }),
    enabled: cambioDeEtiqueta,
  })

  const guardar = useMutation({
    mutationFn: () =>
      api.put<DetalleEquipo>(
        `${API_EQUIPOS}/${encodeURIComponent(e.etiqueta)}${cambioDeEtiqueta && corregir ? '?corregirEtiqueta=true' : ''}`,
        {
          empresaId: numero(c.empresaId),
          sedeId: numero(c.sedeId),
          fabricanteId: numero(c.fabricanteId),
          tipoActivoId: numero(c.tipoActivoId),
          modeloId: numero(c.modeloId),
          numeroSerie: c.numeroSerie,
          imei2: categoria === 'MOVIL' ? c.imei2 : '',
          color: c.color,
          notasCondicion: c.notasCondicion,
          // Lo que su categoría no lleva va vacío (p. ej. al pasar de laptop a celular)
          ip: lleva('ip') ? c.ip : '',
          macWifi: lleva('macWifi') ? c.macWifi : '',
          macEthernet: lleva('macEthernet') ? c.macEthernet : '',
          nombrePc: lleva('pc') ? c.nombrePc : '',
          nombreUsuarioPc: lleva('pc') ? c.nombreUsuarioPc : '',
          dominio: lleva('dominio') ? c.dominio : '',
          sistemaOperativoId: lleva('sistemaOperativo') ? numero(c.sistemaOperativoId) : null,
          // Lo de la pestaña Software y configuración, tal cual
          osLicenciado: e.osLicenciado,
          aplicaciones: e.aplicaciones.map((a) => a.id),
          vpn: e.vpn || null,
          accesosRemotos: e.accesosRemotos,
          ultimoMantenimiento: e.ultimoMantenimiento || null,
        },
      ),
    onSuccess: (guardado) => {
      queryClient.setQueryData(consultaEquipo(guardado.etiqueta).queryKey, guardado)
      void queryClient.invalidateQueries({ queryKey: ['equipos'] })
      toast.success(
        guardado.etiqueta !== e.etiqueta
          ? `Equipo actualizado: su etiqueta ahora es ${guardado.etiqueta}. Reimprime su QR.`
          : `${e.etiqueta} actualizado.`,
      )
      alTerminar(guardado.etiqueta)
    },
    onError: (error) => {
      const respuesta = ErrorApi.desde(error)
      if (respuesta.estado === 422) {
        setErrores(respuesta.errores)
        toast.error('Revisa los datos marcados.')
      } else {
        toast.error(respuesta.message)
      }
    },
  })

  const lista = (items: { id: number; nombre: string }[]) =>
    items.map((i) => ({ valor: String(i.id), titulo: i.nombre }))

  const color = (
    <Campo etiqueta="Color" htmlFor="editar-color" error={errores.color}>
      <Input id="editar-color" value={c.color} onChange={escribir('color')} />
    </Campo>
  )

  return (
    <FormularioDePanel
      titulo={`Editar ${e.etiqueta}`}
      descripcion="Los cambios quedan en su historial."
      alEnviar={() => guardar.mutate()}
      pie={
        <>
          <Button type="button" variant="outline" className="flex-1" onClick={() => alTerminar()}>
            Cancelar
          </Button>
          <Button type="submit" className="flex-1" disabled={guardar.isPending}>
            {guardar.isPending ? 'Guardando…' : 'Guardar'}
          </Button>
        </>
      }
    >
      {cambioDeEtiqueta && (
        <div className="rounded-lg border border-amber-500/40 bg-amber-500/10 p-3 text-sm">
          <p className="font-medium text-pretty">
            Cambiaste la empresa o el tipo: la etiqueta{' '}
            <span className="font-mono">{e.etiqueta}</span> ya no les corresponde.
          </p>
          <label className="mt-2 flex cursor-pointer items-start gap-2">
            <input
              type="checkbox"
              className="mt-0.5 size-4 accent-primary"
              checked={corregir}
              onChange={(evento) => setCorregir(evento.target.checked)}
            />
            <span className="text-pretty">
              Corregirla a{' '}
              <span className="font-mono font-medium">{siguiente.data?.etiqueta ?? '…'}</span> al
              guardar. Solo si aún no tiene asignaciones ni actas; luego reimprime su QR.
            </span>
          </label>
          {siguiente.data?.aviso && <p className="mt-1 text-xs">{siguiente.data.aviso}</p>}
          {errores.etiqueta && <p className="mt-1 text-sm text-destructive">{errores.etiqueta}</p>}
        </div>
      )}

      <p className="text-xs font-medium text-muted-foreground">Equipo</p>
      <div className="grid gap-3 sm:grid-cols-2">
        <Campo etiqueta="Empresa" htmlFor="editar-empresa" error={errores.empresaId}>
          <Seleccion
            id="editar-empresa"
            valor={c.empresaId}
            alCambiar={poner('empresaId')}
            invalido={!!errores.empresaId}
            opciones={lista(opciones.empresas)}
          />
        </Campo>
        <Campo etiqueta="Sede" htmlFor="editar-sede" error={errores.sedeId}>
          <Seleccion
            id="editar-sede"
            valor={c.sedeId}
            alCambiar={poner('sedeId')}
            invalido={!!errores.sedeId}
            opciones={lista(opciones.sedes)}
          />
        </Campo>
        <Campo etiqueta="Fabricante" htmlFor="editar-fabricante" error={errores.fabricanteId}>
          <Seleccion
            id="editar-fabricante"
            valor={c.fabricanteId}
            alCambiar={(valor) =>
              setCampos((previos) => ({ ...previos, fabricanteId: valor, modeloId: '' }))
            }
            invalido={!!errores.fabricanteId}
            opciones={lista(opciones.fabricantes)}
          />
        </Campo>
        <Campo etiqueta="Tipo de activo" htmlFor="editar-tipo" error={errores.tipoActivoId}>
          <Seleccion
            id="editar-tipo"
            valor={c.tipoActivoId}
            alCambiar={(valor) =>
              setCampos((previos) => ({ ...previos, tipoActivoId: valor, modeloId: '' }))
            }
            invalido={!!errores.tipoActivoId}
            opciones={lista(tipos)}
          />
        </Campo>
        <Campo
          etiqueta="Modelo"
          htmlFor="editar-modelo"
          error={errores.modeloId}
          className="sm:col-span-2"
        >
          <Seleccion
            id="editar-modelo"
            valor={c.modeloId}
            alCambiar={poner('modeloId')}
            invalido={!!errores.modeloId}
            placeholder={
              modelos.length ? 'Elige el modelo' : 'Sin modelos para ese fabricante y tipo'
            }
            disabled={!modelos.length}
            opciones={lista(modelos)}
          />
        </Campo>
        <Campo
          etiqueta={categoria === 'MOVIL' ? 'IMEI 1' : 'N° de serie'}
          htmlFor="editar-serie"
          error={errores.numeroSerie || (conImei && errorDelImei('numeroSerie')) || undefined}
        >
          {conImei ? (
            <EntradaDeRed
              tipo="imei"
              id="editar-serie"
              value={c.numeroSerie}
              aria-invalid={!!(errores.numeroSerie || errorDelImei('numeroSerie')) || undefined}
              alCambiar={poner('numeroSerie')}
              onBlur={() => setImeiRevisado((r) => ({ ...r, numeroSerie: true }))}
            />
          ) : (
            <Input
              id="editar-serie"
              className="font-mono"
              value={c.numeroSerie}
              aria-invalid={!!errores.numeroSerie || undefined}
              onChange={escribir('numeroSerie')}
            />
          )}
        </Campo>
        {categoria === 'MOVIL' ? (
          <>
            <Campo
              etiqueta="IMEI 2"
              htmlFor="editar-imei2"
              error={errores.imei2 || errorDelImei('imei2')}
            >
              <EntradaDeRed
                tipo="imei"
                id="editar-imei2"
                value={c.imei2}
                aria-invalid={!!(errores.imei2 || errorDelImei('imei2')) || undefined}
                alCambiar={poner('imei2')}
                onBlur={() => setImeiRevisado((r) => ({ ...r, imei2: true }))}
              />
            </Campo>
            {color}
          </>
        ) : (
          color
        )}
      </div>
      <Campo
        etiqueta="Notas de condición (opcional)"
        htmlFor="editar-notas"
        error={errores.notasCondicion}
      >
        <Textarea
          id="editar-notas"
          rows={2}
          placeholder="Rayón en la tapa, batería que dura poco…"
          value={c.notasCondicion}
          onChange={escribir('notasCondicion')}
        />
      </Campo>

      <p className="text-xs font-medium text-muted-foreground">
        {categoria === 'COMPUTO' ? 'Red y PC' : 'Red'}
      </p>
      <div className="grid gap-3 sm:grid-cols-2">
        {lleva('pc') && (
          <>
            <Campo etiqueta="Nombre del PC" htmlFor="editar-pc" error={errores.nombrePc}>
              <Input id="editar-pc" value={c.nombrePc} onChange={escribir('nombrePc')} />
            </Campo>
            <Campo
              etiqueta="Usuario del PC"
              htmlFor="editar-usuario-pc"
              error={errores.nombreUsuarioPc}
            >
              <Input
                id="editar-usuario-pc"
                value={c.nombreUsuarioPc}
                onChange={escribir('nombreUsuarioPc')}
              />
            </Campo>
          </>
        )}
        {lleva('ip') && (
          <Campo etiqueta="IP" htmlFor="editar-ip" error={errorDeRed('ip')}>
            <EntradaDeRed
              tipo="ip"
              id="editar-ip"
              value={c.ip}
              aria-invalid={!!errorDeRed('ip')}
              alCambiar={escribirDeRed('ip')}
              onBlur={() => setRevisados((r) => ({ ...r, ip: true }))}
            />
          </Campo>
        )}
        {lleva('dominio') && (
          <Campo etiqueta="Dominio" htmlFor="editar-dominio" error={errores.dominio}>
            <Input id="editar-dominio" value={c.dominio} onChange={escribir('dominio')} />
          </Campo>
        )}
        {lleva('macWifi') && (
          <Campo etiqueta="MAC WiFi" htmlFor="editar-mac-wifi" error={errorDeRed('macWifi')}>
            <EntradaDeRed
              tipo="mac"
              id="editar-mac-wifi"
              value={c.macWifi}
              aria-invalid={!!errorDeRed('macWifi')}
              alCambiar={escribirDeRed('macWifi')}
              onBlur={() => setRevisados((r) => ({ ...r, macWifi: true }))}
            />
          </Campo>
        )}
        {lleva('macEthernet') && (
          <Campo
            etiqueta="MAC Ethernet"
            htmlFor="editar-mac-ethernet"
            error={errorDeRed('macEthernet')}
          >
            <EntradaDeRed
              tipo="mac"
              id="editar-mac-ethernet"
              value={c.macEthernet}
              aria-invalid={!!errorDeRed('macEthernet')}
              alCambiar={escribirDeRed('macEthernet')}
              onBlur={() => setRevisados((r) => ({ ...r, macEthernet: true }))}
            />
          </Campo>
        )}
        {lleva('sistemaOperativo') && opciones.sistemasOperativos && (
          <Campo
            etiqueta="Sistema operativo"
            htmlFor="editar-so"
            error={errores.sistemaOperativoId}
            className="sm:col-span-2"
          >
            <Seleccion
              id="editar-so"
              valor={c.sistemaOperativoId}
              alCambiar={poner('sistemaOperativoId')}
              opciones={lista(opciones.sistemasOperativos)}
            />
          </Campo>
        )}
      </div>
      <p className="text-xs text-pretty text-muted-foreground">
        Las aplicaciones, los accesos remotos y la VPN se editan en su pestaña Software y
        configuración.
      </p>
    </FormularioDePanel>
  )
}
