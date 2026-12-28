import { useState } from 'react'
import { useQuery } from '@tanstack/react-query'
import { Copy, ExternalLink, KeyRound, MoreHorizontal, Plus } from 'lucide-react'
import { toast } from 'sonner'
import { Button } from '@/components/ui/button'
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog'
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from '@/components/ui/dropdown-menu'
import { Skeleton } from '@/components/ui/skeleton'
import { Buscador } from '@/compartido/bandeja'
import { useConfirmar } from '@/compartido/confirmar'
import { useDeshacer } from '@/compartido/deshacer'
import { PanelLateral } from '@/compartido/panel'
import { cn } from '@/lib/utils'
import { EtiquetaDeEquipo, Fila, Filas } from '@/modulos/inventario/calidad/piezas'
import { dinero } from '@/modulos/inventario/lineas/modelo'
import { api, ErrorApi } from '@/nucleo/api'
import { fecha } from '@/nucleo/formato'
import { useSesion } from '@/nucleo/sesion'
import { FormularioLicencia, FormularioPrograma, UnirConOtro } from './formularios'
import { useGuardarSoftware } from './guardar'
import {
  API_LICENCIAS,
  API_PROGRAMAS,
  apiDe,
  conPuestoLibre,
  datosDePrograma,
  datosTecnicos,
  leFaltan,
  nombreTipoLicencia,
  TIPOS,
  type DetallePrograma,
  type EquipoConPrograma,
  type Licencia,
  type Programa,
} from './modelo'
import { IconoDePrograma, Marca, MarcaDeVigencia } from './piezas'

type Panel = { que: 'licencia'; licencia: Licencia | null } | { que: 'editar' } | { que: 'unir' }

/** El programa abierto: sus licencias con los puestos usados y los equipos que lo tienen */
export function FichaDePrograma({
  programa,
  programas,
  alCambiar,
}: {
  programa: Programa
  programas: Programa[]
  /** Se abre otro (al unirlo) o ninguno (al eliminarlo) */
  alCambiar: (id: number | undefined) => void
}) {
  const { ficha: f, slug } = programa
  const { puede } = useSesion()
  const permiso = (que: string) => puede(`inventario.${slug}.${que}`)
  const [panel, setPanel] = useState<Panel | null>(null)
  const [confirmar, dialogo] = useConfirmar()
  const { guardando, guardar } = useGuardarSoftware()
  const deshacer = useDeshacer()
  const detalle = useQuery({
    queryKey: ['software', 'detalle', f.id],
    queryFn: () => api.get<DetallePrograma>(`${API_PROGRAMAS}/${f.id}`),
  })
  const cerrar = () => setPanel(null)
  const faltan = leFaltan(programa)
  const { licencias, equipos } = detalle.data ?? {}

  const cambiarNecesita = () =>
    guardar(
      () =>
        api.put(`${apiDe(slug)}/${f.id}`, {
          ...datosDePrograma(f),
          requiereLicencia: !f.requiereLicencia,
        }),
      f.requiereLicencia
        ? `${f.nombreMostrar} ya no necesita licencia.`
        : `${f.nombreMostrar} necesita licencia.`,
    )
  const cambiarEstado = () =>
    guardar(
      () => api.patch(`${apiDe(slug)}/${f.id}/estado`),
      f.estado ? 'Desactivado: ya no se puede elegir en los equipos.' : 'Activado.',
    )
  const eliminar = async () => {
    const si = await confirmar({
      titulo: `Eliminar ${f.nombreMostrar}`,
      mensaje: 'Va a la papelera: desde ahí se puede restaurar.',
      textoConfirmar: 'Eliminar',
      peligroso: true,
    })
    if (!si) return
    const listo = await guardar(
      async () => {
        // El servidor solo elimina los que están desactivados
        if (f.estado) await api.patch(`${apiDe(slug)}/${f.id}/estado`)
        await api.delete(`${apiDe(slug)}/${f.id}`)
      },
      `${f.nombreMostrar} está en la papelera.`,
      deshacer(slug, f.id),
    )
    if (listo) alCambiar(undefined)
  }

  const posibles: (false | { texto: string; hacer: () => void; peligro?: boolean })[] = [
    permiso('editar') && { texto: 'Editar', hacer: () => setPanel({ que: 'editar' }) },
    permiso('editar') && {
      texto: f.requiereLicencia ? 'No necesita licencia' : 'Necesita licencia',
      hacer: () => void cambiarNecesita(),
    },
    permiso('editar') &&
      permiso('eliminar') && { texto: 'Unir con otro…', hacer: () => setPanel({ que: 'unir' }) },
    permiso('cambiar-estado') && {
      texto: f.estado ? 'Desactivar' : 'Activar',
      hacer: () => void cambiarEstado(),
    },
    // Instalado en algún equipo no se puede eliminar
    f.instalaciones === 0 &&
      permiso('eliminar') &&
      (!f.estado || permiso('cambiar-estado')) && {
        texto: 'Eliminar',
        hacer: () => void eliminar(),
        peligro: true,
      },
  ]
  const acciones = posibles.filter((a) => a !== false)

  const tecnicos = datosTecnicos(f)

  return (
    <div className="flex min-h-0 flex-1 flex-col">
      <header className="flex items-center gap-3 border-b px-4 py-3 pr-14 lg:pr-4">
        <IconoDePrograma programa={programa} grande />
        <div className="min-w-0 flex-1">
          <h2 className="font-semibold wrap-anywhere">{f.nombreMostrar}</h2>
          <p className="text-sm text-muted-foreground tabular-nums">
            {[
              f.esAntivirus ? 'Antivirus' : TIPOS[slug].uno,
              f.fabricante,
              f.arquitectura,
              `${f.instalaciones} ${f.instalaciones === 1 ? 'equipo' : 'equipos'}`,
            ]
              .filter(Boolean)
              .join(' · ')}
          </p>
        </div>
        {!f.estado && <Marca tono="neutro">Desactivado</Marca>}
        {acciones.length > 0 && (
          <DropdownMenu>
            <DropdownMenuTrigger asChild>
              <Button
                variant="ghost"
                size="icon"
                aria-label={`Acciones de ${f.nombreMostrar}`}
                disabled={guardando}
              >
                <MoreHorizontal aria-hidden />
              </Button>
            </DropdownMenuTrigger>
            <DropdownMenuContent align="end" className="w-52">
              {acciones.map((a) => (
                <DropdownMenuItem
                  key={a.texto}
                  variant={a.peligro ? 'destructive' : 'default'}
                  onSelect={a.hacer}
                >
                  {a.texto}
                </DropdownMenuItem>
              ))}
            </DropdownMenuContent>
          </DropdownMenu>
        )}
      </header>

      <div className="relative min-h-0 flex-1 overflow-y-auto">
        {(f.descripcion || tecnicos.length > 0) && (
          <section aria-label="Datos" className="border-b p-4 text-sm">
            {f.descripcion && (
              <p className="mb-2 text-pretty whitespace-pre-line">{f.descripcion}</p>
            )}
            <dl className="grid grid-cols-[auto_minmax(0,1fr)] gap-x-4 gap-y-1.5">
              {tecnicos.map(([nombre, valor]) => (
                <div key={nombre} className="contents">
                  <dt className="text-muted-foreground">{nombre}</dt>
                  <dd className="wrap-anywhere">{valor}</dd>
                </div>
              ))}
            </dl>
          </section>
        )}
        {detalle.isError ? (
          <p role="alert" className="p-6 text-sm text-muted-foreground">
            {ErrorApi.desde(detalle.error).message}
          </p>
        ) : !equipos ? (
          <div className="flex flex-col gap-3 p-4">
            <Skeleton className="h-20 w-full" />
            <Skeleton className="h-40 w-full" />
          </div>
        ) : (
          <>
            {licencias && (
              <section aria-label="Licencias" className="border-b p-4">
                <div className="flex items-center justify-between gap-3">
                  <h3 className="text-sm font-medium">Licencias</h3>
                  {puede('inventario.licencias.crear') && (
                    <Button
                      size="sm"
                      variant={faltan > 0 || !licencias.length ? 'default' : 'outline'}
                      onClick={() => setPanel({ que: 'licencia', licencia: null })}
                    >
                      <Plus aria-hidden />
                      Registrar licencia
                    </Button>
                  )}
                </div>
                {licencias.length === 0 ? (
                  <p className="mt-1 text-sm text-muted-foreground">
                    {f.requiereLicencia
                      ? 'Necesita licencia y no tiene ninguna registrada.'
                      : 'Todavía no hay ninguna registrada.'}
                  </p>
                ) : (
                  <ul className="mt-2 divide-y">
                    {licencias.map((l) => (
                      <li key={l.id} className="py-3 last:pb-0">
                        <TarjetaDeLicencia
                          licencia={l}
                          alEditar={() => setPanel({ que: 'licencia', licencia: l })}
                        />
                      </li>
                    ))}
                  </ul>
                )}
              </section>
            )}
            <EquiposDelPrograma
              key={f.id}
              equipos={equipos}
              licencias={licencias ?? []}
              conLicencias={faltan > 0 || !!licencias?.length || f.requiereLicencia}
            />
          </>
        )}
      </div>

      <PanelLateral abierto={!!panel} alCerrar={cerrar} ancho="lg">
        {panel?.que === 'licencia' && (
          <FormularioLicencia programa={f} licencia={panel.licencia} alTerminar={cerrar} />
        )}
        {panel?.que === 'editar' && <FormularioPrograma programa={programa} alTerminar={cerrar} />}
        {panel?.que === 'unir' && (
          <UnirConOtro
            programa={programa}
            programas={programas}
            alTerminar={cerrar}
            alUnir={alCambiar}
          />
        )}
      </PanelLateral>
      {dialogo}
    </div>
  )
}

function TarjetaDeLicencia({
  licencia: l,
  alEditar,
}: {
  licencia: Licencia
  alEditar: () => void
}) {
  const { puede } = useSesion()
  const permiso = (que: string) => puede(`inventario.licencias.${que}`)
  const { guardando, guardar } = useGuardarSoftware()
  const deshacer = useDeshacer()
  const [confirmar, dialogo] = useConfirmar()
  const [clave, setClave] = useState<{ texto: string | null; error?: string } | null>(null)
  const nombre = [nombreTipoLicencia(l.tipoLicencia), l.proveedor].filter(Boolean).join(' · ')

  const verClave = async () => {
    try {
      const { clave: texto } = await api.get<{ clave: string | null }>(
        `${API_LICENCIAS}/${l.id}/clave`,
      )
      setClave({ texto })
    } catch (e) {
      setClave({ texto: null, error: ErrorApi.desde(e).message })
    }
  }
  const copiar = async () => {
    try {
      await navigator.clipboard.writeText(clave?.texto ?? '')
      toast.success('Clave copiada.')
    } catch {
      toast.error('No se pudo copiar: selecciónala y cópiala a mano.')
    }
  }
  const eliminar = async () => {
    const si = await confirmar({
      titulo: 'Eliminar la licencia',
      mensaje: 'Va a la papelera: desde ahí se puede restaurar.',
      textoConfirmar: 'Eliminar',
      peligroso: true,
    })
    if (!si) return
    await guardar(
      async () => {
        // El servidor solo elimina las que están desactivadas
        if (l.estado) await api.patch(`${API_LICENCIAS}/${l.id}/estado`)
        await api.delete(`${API_LICENCIAS}/${l.id}`)
      },
      'La licencia está en la papelera.',
      deshacer('licencias', l.id),
    )
  }

  const conAcciones =
    (l.tieneClave && permiso('ver-clave')) ||
    !!l.documentoUrl ||
    permiso('editar') ||
    permiso('cambiar-estado') ||
    permiso('eliminar')

  return (
    <article aria-label={nombre} className={cn('text-sm', !l.estado && 'opacity-70')}>
      <div className="flex items-center gap-2">
        <h4 className="min-w-0 flex-1 font-medium wrap-anywhere">{nombre}</h4>
        {l.estado ? (
          <MarcaDeVigencia vigencia={l.vigencia} dias={l.diasParaVencer} />
        ) : (
          <Marca tono="neutro">Desactivada</Marca>
        )}
        {conAcciones && (
          <DropdownMenu>
            <DropdownMenuTrigger asChild>
              <Button
                variant="ghost"
                size="icon"
                className="size-8"
                aria-label={`Acciones de la licencia ${nombre}`}
                disabled={guardando}
              >
                <MoreHorizontal aria-hidden />
              </Button>
            </DropdownMenuTrigger>
            <DropdownMenuContent align="end" className="w-48">
              {l.tieneClave && permiso('ver-clave') && (
                <DropdownMenuItem onSelect={() => void verClave()}>
                  <KeyRound aria-hidden />
                  Ver clave
                </DropdownMenuItem>
              )}
              {l.documentoUrl && (
                <DropdownMenuItem asChild>
                  <a href={l.documentoUrl} target="_blank" rel="noopener noreferrer">
                    <ExternalLink aria-hidden />
                    Abrir documento
                  </a>
                </DropdownMenuItem>
              )}
              {permiso('editar') && <DropdownMenuItem onSelect={alEditar}>Editar</DropdownMenuItem>}
              {permiso('cambiar-estado') && (
                <DropdownMenuItem
                  onSelect={() =>
                    void guardar(
                      () => api.patch(`${API_LICENCIAS}/${l.id}/estado`),
                      l.estado ? 'Licencia desactivada.' : 'Licencia activada.',
                    )
                  }
                >
                  {l.estado ? 'Desactivar' : 'Activar'}
                </DropdownMenuItem>
              )}
              {/* Con equipos usándola no se puede eliminar */}
              {permiso('eliminar') && l.enUso === 0 && (!l.estado || permiso('cambiar-estado')) && (
                <>
                  <DropdownMenuSeparator />
                  <DropdownMenuItem variant="destructive" onSelect={() => void eliminar()}>
                    Eliminar
                  </DropdownMenuItem>
                </>
              )}
            </DropdownMenuContent>
          </DropdownMenu>
        )}
      </div>
      <div
        role="meter"
        aria-label="Puestos en uso"
        aria-valuemin={0}
        aria-valuemax={l.cantidadPuestos}
        aria-valuenow={Math.min(l.enUso, l.cantidadPuestos)}
        className="mt-2 h-1.5 overflow-hidden rounded-full bg-muted"
      >
        <div
          className={cn(
            'h-full rounded-full',
            l.vigencia === 'vencida' ? 'bg-destructive' : 'bg-primary',
          )}
          style={{ width: `${Math.min(100, (l.enUso / l.cantidadPuestos) * 100)}%` }}
        />
      </div>
      <p className="mt-1.5 text-xs text-pretty text-muted-foreground tabular-nums">
        {[
          `${l.enUso} de ${l.cantidadPuestos} puestos en uso`,
          l.fechaVencimiento && `hasta el ${fecha(l.fechaVencimiento)}`,
          l.costo !== null && dinero(l.costo, l.moneda ?? 'PEN'),
          l.numeroDocumento,
        ]
          .filter(Boolean)
          .join(' · ')}
      </p>
      {l.observaciones && (
        <p className="mt-1 text-xs text-pretty whitespace-pre-line">{l.observaciones}</p>
      )}

      <Dialog open={!!clave} onOpenChange={(a) => !a && setClave(null)}>
        <DialogContent className="sm:max-w-md">
          <DialogHeader>
            <DialogTitle>Clave de la licencia</DialogTitle>
            <DialogDescription>
              {l.software} · {nombre}
            </DialogDescription>
          </DialogHeader>
          {clave?.texto ? (
            <div className="flex items-start gap-2">
              <code className="min-w-0 flex-1 rounded-lg bg-muted p-3 text-sm wrap-anywhere whitespace-pre-wrap select-all">
                {clave.texto}
              </code>
              <Button
                variant="outline"
                size="icon"
                aria-label="Copiar la clave"
                onClick={() => void copiar()}
              >
                <Copy aria-hidden />
              </Button>
            </div>
          ) : (
            <p role="alert" className="text-sm text-muted-foreground">
              {clave?.error ?? 'No tiene una clave guardada.'}
            </p>
          )}
        </DialogContent>
      </Dialog>
      {dialogo}
    </article>
  )
}

function EquiposDelPrograma({
  equipos,
  licencias,
  conLicencias,
}: {
  equipos: EquipoConPrograma[]
  licencias: Licencia[]
  /** Si no necesita ni tiene licencias, no se habla de ellas en cada equipo */
  conLicencias: boolean
}) {
  const { puede } = useSesion()
  const { guardando, guardar } = useGuardarSoftware()
  const [buscado, setBuscado] = useState('')
  const [soloSin, setSoloSin] = useState(false)
  const porId = new Map(licencias.map((l) => [l.id, l]))
  /** La licencia que de verdad lo cubre: activa y sin vencer */
  const cubre = (e: EquipoConPrograma) => {
    const l = e.licenciaId ? porId.get(e.licenciaId) : undefined
    return l?.estado && l.vigencia !== 'vencida' ? l : undefined
  }
  const sin = equipos.filter((e) => !cubre(e))
  const libres = licencias.filter(conPuestoLibre)
  const editar = conLicencias && puede('inventario.licencias.editar')
  const lista = conLicencias && soloSin ? sin : equipos

  const dar = (e: EquipoConPrograma, l: Licencia) =>
    void guardar(
      () => api.post(`${API_LICENCIAS}/${l.id}/equipos`, { equipos: [e.id] }),
      `${e.etiqueta} ya tiene licencia.`,
    )
  const quitar = (e: EquipoConPrograma) =>
    void guardar(
      () => api.delete(`${API_LICENCIAS}/${e.licenciaId}/equipos/${e.id}`),
      `${e.etiqueta} se quedó sin licencia.`,
    )

  return (
    <section aria-label="Equipos">
      <div className="flex flex-wrap items-center gap-2 px-4 pt-4 pb-2">
        <h3 className="text-sm font-medium">Equipos</h3>
        {conLicencias && (
          <div className="flex gap-1">
            {[false, true].map((solo) => (
              <button
                key={String(solo)}
                type="button"
                aria-pressed={soloSin === solo}
                onClick={() => setSoloSin(solo)}
                className={cn(
                  'rounded-full px-2.5 py-1 text-xs tabular-nums transition-colors max-md:h-10 max-md:px-3.5 max-md:text-sm',
                  soloSin === solo
                    ? 'bg-accent font-medium text-accent-foreground'
                    : 'text-muted-foreground hover:bg-muted',
                )}
              >
                {solo ? `Sin licencia ${sin.length}` : `Todos ${equipos.length}`}
              </button>
            ))}
          </div>
        )}
        <span className="flex-1" />
        {equipos.length > 0 && (
          <Buscador
            ref={null}
            conAtajo={false}
            etiqueta="Buscar equipos"
            ejemplo="Equipo o persona"
            valor={buscado}
            alCambiar={setBuscado}
          />
        )}
      </div>
      {lista.length === 0 ? (
        <p className="px-4 pt-2 pb-6 text-sm text-muted-foreground">
          {equipos.length ? 'Todos tienen licencia.' : 'Ningún equipo lo tiene instalado.'}
        </p>
      ) : (
        <Filas
          key={`${buscado}${soloSin}`}
          filas={lista}
          buscado={buscado}
          clave={(e) => e.id}
          texto={(e) => `${e.etiqueta} ${e.persona ?? ''} ${e.nombrePc ?? ''}`}
        >
          {(e) => {
            const suya = cubre(e)
            return (
              <Fila
                titulo={
                  puede('inventario.equipos.ver-detalle') && !e.enPapelera ? (
                    <EtiquetaDeEquipo etiqueta={e.etiqueta} />
                  ) : (
                    e.etiqueta
                  )
                }
                detalle={[
                  e.persona ?? 'Sin asignar',
                  e.enPapelera && 'en la papelera',
                  suya && `licencia ${nombreTipoLicencia(suya.tipoLicencia).toLowerCase()}`,
                ]
                  .filter(Boolean)
                  .join(' · ')}
              >
                {conLicencias && !suya && <Marca tono="pronto">Sin licencia</Marca>}
                {editar && suya && (
                  <Button size="sm" variant="ghost" disabled={guardando} onClick={() => quitar(e)}>
                    Quitar
                  </Button>
                )}
                {editar && !suya && libres.length === 1 && (
                  <Button
                    size="sm"
                    variant="outline"
                    disabled={guardando}
                    onClick={() => dar(e, libres[0])}
                  >
                    Dar licencia
                  </Button>
                )}
                {editar && !suya && libres.length > 1 && (
                  <DropdownMenu>
                    <DropdownMenuTrigger asChild>
                      <Button size="sm" variant="outline" disabled={guardando}>
                        Dar licencia
                      </Button>
                    </DropdownMenuTrigger>
                    <DropdownMenuContent align="end">
                      {libres.map((l) => (
                        <DropdownMenuItem key={l.id} onSelect={() => dar(e, l)}>
                          {[nombreTipoLicencia(l.tipoLicencia), l.proveedor]
                            .filter(Boolean)
                            .join(' · ')}{' '}
                          ({l.cantidadPuestos - l.enUso} libres)
                        </DropdownMenuItem>
                      ))}
                    </DropdownMenuContent>
                  </DropdownMenu>
                )}
              </Fila>
            )
          }}
        </Filas>
      )}
    </section>
  )
}
