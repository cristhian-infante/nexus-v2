import { useState } from 'react'
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { toast } from 'sonner'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { Skeleton } from '@/components/ui/skeleton'
import { Textarea } from '@/components/ui/textarea'
import { BuscarPersona, type PersonaEncontrada } from '@/compartido/buscar-persona'
import { claseSelect } from '@/compartido/formulario'
import { Campo, FormularioDePanel, Opciones } from '@/compartido/panel'
import { api, ErrorApi } from '@/nucleo/api'
import { fecha } from '@/nucleo/formato'
import { useSesion } from '@/nucleo/sesion'
import { API_EQUIPOS, type DetalleEquipo } from './modelo'

/** Lo que se propone al dar de baja (GET /api/inventario/bajas/equipos/{etiqueta}/borrador) */
interface BorradorBaja {
  etiqueta: string
  tipo: string | null
  modelo: string | null
  serie: string | null
  fechaInforme: string
  sucursal: string | null
  ubicacion: string | null
  unidadFuncional: string | null
  usuarioEquipo: string | null
  relacionSolicitud: string
  asignado: boolean
  anteriores: { id: number; codigo: string; estado: string; creadoEn: string }[]
}

/** Los motivos de una baja sin firma (se guardan como texto; "Otro" se explica en el detalle) */
const MOTIVOS_SIN_FIRMA = [
  'Robo o pérdida',
  'Siniestro (agua, incendio, golpe)',
  'Devuelto al proveedor (alquiler o leasing)',
  'Donación o venta',
  'Registro de prueba o duplicado',
  'Otro',
]

const ESTADOS_INFORME: Record<string, string> = {
  POR_FIRMAR: 'por firmar',
  FIRMADO: 'firmado',
  RECHAZADO: 'rechazado',
  REGISTRADO: 'sin firma',
}

/**
 * Dar de baja el equipo. Con permiso de baja: con el informe técnico (OSFC-TI-FT-03), que firma el gerente del
 * área, o sin firma (solo el motivo). Sin ese permiso, se pasa a Inactivo con su motivo.
 */
export function DarDeBaja({ e, alTerminar }: { e: DetalleEquipo; alTerminar: () => void }) {
  const { puede } = useSesion()
  return puede('inventario.equipos.dar-baja') ? (
    <ConInforme etiqueta={e.etiqueta} alTerminar={alTerminar} />
  ) : (
    <SoloMotivo etiqueta={e.etiqueta} alTerminar={alTerminar} />
  )
}

function useAlDarDeBaja(etiqueta: string, alTerminar: () => void) {
  const queryClient = useQueryClient()
  return () => {
    void queryClient.invalidateQueries({ queryKey: ['equipos'] })
    alTerminar()
    toast.success(`Equipo ${etiqueta} dado de baja.`)
  }
}

function ConInforme({ etiqueta, alTerminar }: { etiqueta: string; alTerminar: () => void }) {
  const terminado = useAlDarDeBaja(etiqueta, alTerminar)
  const borrador = useQuery({
    queryKey: ['bajas', 'borrador', etiqueta],
    queryFn: () =>
      api.get<BorradorBaja>(
        `/api/inventario/bajas/equipos/${encodeURIComponent(etiqueta)}/borrador`,
      ),
    gcTime: 0,
  })
  const b = borrador.data
  const [conFirma, setConFirma] = useState<'SI' | 'NO'>('SI')
  const [campos, setCampos] = useState<Record<string, string> | null>(null)
  const [firmante, setFirmante] = useState<PersonaEncontrada | null>(null)
  const [errores, setErrores] = useState<Record<string, string>>({})

  // Los datos propuestos llegan una vez; desde ahí se editan
  if (b && !campos) {
    setCampos({
      sucursal: b.sucursal ?? '',
      fechaInforme: b.fechaInforme,
      ubicacion: b.ubicacion ?? '',
      unidadFuncional: b.unidadFuncional ?? '',
      usuarioEquipo: b.usuarioEquipo ?? '',
      relacionSolicitud: b.relacionSolicitud,
      detalleRevision: '',
      conceptoTecnico: '',
      motivo: '',
    })
  }
  const c = campos ?? {}
  const poner = (campo: string) => (evento: { target: { value: string } }) =>
    setCampos((previos) => ({ ...previos, [campo]: evento.target.value }))

  const guardar = useMutation({
    mutationFn: () =>
      api.post<{ id: number }>(
        `/api/inventario/bajas/equipos/${encodeURIComponent(etiqueta)}`,
        conFirma === 'NO'
          ? {
              conFirma: false,
              fechaInforme: c.fechaInforme || null,
              relacionSolicitud: c.motivo,
              detalleRevision: c.detalleRevision,
            }
          : {
              fechaInforme: c.fechaInforme || null,
              sucursal: c.sucursal,
              ubicacion: c.ubicacion,
              unidadFuncional: c.unidadFuncional,
              usuarioEquipo: c.usuarioEquipo,
              relacionSolicitud: c.relacionSolicitud,
              detalleRevision: c.detalleRevision,
              conceptoTecnico: c.conceptoTecnico,
              firmantePersonaId: firmante?.id ?? null,
              comentario: null,
            },
      ),
    onSuccess: () => {
      terminado()
      if (conFirma === 'SI' && firmante) {
        toast.info(`El informe se envió a ${firmante.nombre} para su firma.`)
      }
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
      titulo={`Dar de baja ${etiqueta}`}
      descripcion="El equipo pasa a inactivo. Elige si la baja lleva el informe técnico firmado o solo su motivo."
      alEnviar={() => guardar.mutate()}
      pie={
        <>
          <Button type="button" variant="outline" className="flex-1" onClick={alTerminar}>
            Cancelar
          </Button>
          <Button
            type="submit"
            variant="destructive"
            className="flex-1"
            disabled={guardar.isPending || !b || b.asignado}
          >
            {guardar.isPending
              ? 'Guardando…'
              : conFirma === 'SI'
                ? 'Dar de baja y enviar a firmar'
                : 'Dar de baja'}
          </Button>
        </>
      }
    >
      <Opciones
        nombre="tipo-baja"
        valor={conFirma}
        alElegir={setConFirma}
        opciones={[
          {
            valor: 'SI',
            titulo: 'Con informe técnico',
            detalle: 'Formato OSFC-TI-FT-03: se envía al gerente del área para que lo firme.',
          },
          {
            valor: 'NO',
            titulo: 'Sin firma',
            detalle: 'Solo el motivo y el porqué. Nadie firma; queda registrada al instante.',
          },
        ]}
      />

      {!b ? (
        borrador.isError ? (
          <p className="text-sm text-destructive">{ErrorApi.desde(borrador.error).message}</p>
        ) : (
          <Skeleton className="h-40 w-full" />
        )
      ) : (
        <>
          {b.asignado && (
            <p className="rounded-md bg-amber-500/10 p-3 text-sm text-amber-800 dark:text-amber-300">
              El equipo está asignado: registra su devolución antes de darlo de baja.
            </p>
          )}
          <dl className="grid grid-cols-2 gap-x-4 gap-y-2 rounded-lg border bg-muted/30 p-3 text-sm">
            {[
              ['Tipo', b.tipo],
              ['Modelo', b.modelo],
              ['Serie', b.serie],
              ['Placa de inventario', b.etiqueta],
            ].map(([titulo, valor]) => (
              <div key={titulo} className="min-w-0">
                <dt className="text-xs text-muted-foreground">{titulo}</dt>
                <dd className="truncate">{valor ?? '—'}</dd>
              </div>
            ))}
          </dl>

          {conFirma === 'NO' ? (
            <>
              <div className="grid gap-3 sm:grid-cols-2">
                <Campo etiqueta="Motivo" htmlFor="baja-motivo" error={errores.relacionSolicitud}>
                  <select
                    id="baja-motivo"
                    className={claseSelect}
                    value={c.motivo ?? ''}
                    onChange={poner('motivo')}
                  >
                    <option value="">Elige el motivo…</option>
                    {MOTIVOS_SIN_FIRMA.map((m) => (
                      <option key={m}>{m}</option>
                    ))}
                  </select>
                </Campo>
                <Campo etiqueta="Fecha" htmlFor="baja-fecha" error={errores.fechaInforme}>
                  <Input
                    id="baja-fecha"
                    type="date"
                    value={c.fechaInforme ?? ''}
                    onChange={poner('fechaInforme')}
                  />
                </Campo>
              </div>
              <Campo
                etiqueta="¿Por qué se da de baja?"
                htmlFor="baja-porque"
                error={errores.detalleRevision}
              >
                <Textarea
                  id="baja-porque"
                  rows={4}
                  placeholder="P. ej.: se lo robaron en la planta; hay denuncia policial N° …"
                  value={c.detalleRevision ?? ''}
                  onChange={poner('detalleRevision')}
                />
              </Campo>
            </>
          ) : (
            <>
              <div className="grid gap-3 sm:grid-cols-2">
                <Campo etiqueta="Sucursal" htmlFor="baja-sucursal">
                  <Input id="baja-sucursal" value={c.sucursal ?? ''} onChange={poner('sucursal')} />
                </Campo>
                <Campo
                  etiqueta="Fecha de informe"
                  htmlFor="baja-fecha-informe"
                  error={errores.fechaInforme}
                >
                  <Input
                    id="baja-fecha-informe"
                    type="date"
                    value={c.fechaInforme ?? ''}
                    onChange={poner('fechaInforme')}
                  />
                </Campo>
                <Campo etiqueta="Ubicación" htmlFor="baja-ubicacion">
                  <Input
                    id="baja-ubicacion"
                    value={c.ubicacion ?? ''}
                    onChange={poner('ubicacion')}
                  />
                </Campo>
                <Campo etiqueta="Unidad funcional" htmlFor="baja-unidad">
                  <Input
                    id="baja-unidad"
                    placeholder="ADMINISTRACION"
                    value={c.unidadFuncional ?? ''}
                    onChange={poner('unidadFuncional')}
                  />
                </Campo>
              </div>
              <Campo etiqueta="Usuario" htmlFor="baja-usuario">
                <Input
                  id="baja-usuario"
                  value={c.usuarioEquipo ?? ''}
                  onChange={poner('usuarioEquipo')}
                />
              </Campo>
              <Campo
                etiqueta="Relación solicitud"
                htmlFor="baja-relacion"
                error={errores.relacionSolicitud}
              >
                <Input
                  id="baja-relacion"
                  value={c.relacionSolicitud ?? ''}
                  onChange={poner('relacionSolicitud')}
                />
              </Campo>
              <Campo
                etiqueta="Detalle de la revisión del equipo"
                htmlFor="baja-detalle"
                error={errores.detalleRevision}
              >
                <Textarea
                  id="baja-detalle"
                  rows={3}
                  placeholder="Estado actual del equipo y por qué se da de baja"
                  value={c.detalleRevision ?? ''}
                  onChange={poner('detalleRevision')}
                />
              </Campo>
              <Campo
                etiqueta="Concepto técnico"
                htmlFor="baja-concepto"
                error={errores.conceptoTecnico}
              >
                <Textarea
                  id="baja-concepto"
                  rows={2}
                  placeholder="OBSOLESCENCIA, placa madre averiada…"
                  value={c.conceptoTecnico ?? ''}
                  onChange={poner('conceptoTecnico')}
                />
              </Campo>
              <Campo
                etiqueta="Firma del gerente de área"
                htmlFor="baja-firmante"
                error={errores.firmantePersonaId}
                ayuda="Escribe su DNI o nombre: le llegará el aviso para revisar y firmar el informe."
              >
                <BuscarPersona
                  id="baja-firmante"
                  elegida={firmante}
                  alElegir={setFirmante}
                  invalido={!!errores.firmantePersonaId}
                />
              </Campo>
            </>
          )}

          {b.anteriores.length > 0 && (
            <p className="text-xs text-muted-foreground">
              Informes anteriores de este equipo:{' '}
              {b.anteriores
                .map(
                  (a) =>
                    `${a.codigo} (${ESTADOS_INFORME[a.estado] ?? a.estado.toLowerCase()}, ${fecha(a.creadoEn)})`,
                )
                .join(' · ')}
            </p>
          )}
          {errores.general && <p className="text-sm text-destructive">{errores.general}</p>}
        </>
      )}
    </FormularioDePanel>
  )
}

/** Sin permiso de baja: pasa a Inactivo con su motivo (como "Cambiar estado") */
function SoloMotivo({ etiqueta, alTerminar }: { etiqueta: string; alTerminar: () => void }) {
  const terminado = useAlDarDeBaja(etiqueta, alTerminar)
  const [motivo, setMotivo] = useState('')
  const [error, setError] = useState<string>()
  const guardar = useMutation({
    mutationFn: () =>
      api.patch<DetalleEquipo>(`${API_EQUIPOS}/${encodeURIComponent(etiqueta)}/estado`, {
        estado: 'INACTIVO',
        motivo: motivo.trim(),
      }),
    onSuccess: terminado,
    onError: (fallo) => {
      const respuesta = ErrorApi.desde(fallo)
      if (respuesta.estado === 422) {
        setError(Object.values(respuesta.errores)[0])
      } else {
        toast.error(respuesta.message)
      }
    },
  })

  return (
    <FormularioDePanel
      titulo={`Dar de baja ${etiqueta}`}
      descripcion="El equipo pasa a inactivo. El motivo queda en su historial."
      alEnviar={() =>
        motivo.trim() ? guardar.mutate() : setError('Cuenta por qué se da de baja.')
      }
      pie={
        <>
          <Button type="button" variant="outline" className="flex-1" onClick={alTerminar}>
            Cancelar
          </Button>
          <Button
            type="submit"
            variant="destructive"
            className="flex-1"
            disabled={guardar.isPending}
          >
            {guardar.isPending ? 'Guardando…' : 'Dar de baja'}
          </Button>
        </>
      }
    >
      <Campo etiqueta="¿Por qué se da de baja?" htmlFor="baja-motivo-simple" error={error}>
        <Textarea
          id="baja-motivo-simple"
          rows={4}
          maxLength={500}
          value={motivo}
          aria-invalid={!!error || undefined}
          onChange={(evento) => setMotivo(evento.target.value)}
        />
      </Campo>
    </FormularioDePanel>
  )
}
