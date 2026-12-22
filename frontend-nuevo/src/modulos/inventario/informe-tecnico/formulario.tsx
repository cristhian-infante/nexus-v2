import { useState } from 'react'
import { useQuery } from '@tanstack/react-query'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { SheetTitle } from '@/components/ui/sheet'
import { Skeleton } from '@/components/ui/skeleton'
import { Textarea } from '@/components/ui/textarea'
import { hoyLocal } from '@/compartido/formulario'
import { useGuardar } from '@/compartido/guardar'
import { Campo, FormularioDePanel, Opciones, PanelLateral } from '@/compartido/panel'
import { api, ErrorApi } from '@/nucleo/api'
import { fecha } from '@/nucleo/formato'
import {
  ACTIVIDADES,
  PROGRAMAS,
  agregarInforme,
  apiInforme,
  borradorDe,
  type Borrador,
  type CabeceraInforme,
  type DatosInforme,
  type VistaInforme,
} from './modelo'

interface Props {
  asignacionId: number
  etiqueta: string
  alCerrar: () => void
}

/** Hacer o corregir el informe técnico de una devolución por avería, sin salir de donde se está */
export function PanelDeInforme({ abierto, ...props }: Props & { abierto: boolean }) {
  return (
    <PanelLateral abierto={abierto} alCerrar={props.alCerrar} ancho="xl">
      <CargarInforme {...props} />
    </PanelLateral>
  )
}

function CargarInforme(props: Props) {
  const vista = useQuery({
    queryKey: ['asignaciones', 'informe', props.asignacionId],
    queryFn: () => api.get<VistaInforme>(apiInforme(props.asignacionId)),
    // Siempre se parte de lo último guardado
    gcTime: 0,
  })
  if (vista.data) return <FormularioInforme {...props} vista={vista.data} />
  return (
    <div className="flex flex-col gap-3 p-4">
      <SheetTitle>Informe técnico de {props.etiqueta}</SheetTitle>
      {vista.isError ? (
        <p role="alert" className="text-sm text-muted-foreground">
          {ErrorApi.desde(vista.error).message}
        </p>
      ) : (
        <>
          <Skeleton className="h-16 w-full" />
          <Skeleton className="h-40 w-full" />
        </>
      )}
    </div>
  )
}

function FormularioInforme({
  asignacionId,
  etiqueta,
  alCerrar,
  vista: { cabecera, informe },
}: Props & { vista: VistaInforme }) {
  const { guardando, errores, guardar, setErrores } = useGuardar('actas', 'equipos', 'asignaciones')
  const [borrador, setBorrador] = useState(() => borradorDe(informe))
  const redactar = borrador.modo === 'REDACTAR'

  const enviar = async () => {
    const envio = new FormData()
    const falta = agregarInforme(envio, borrador)
    if (falta) return setErrores(falta)
    const listo = await guardar(
      () => api.post(apiInforme(asignacionId), envio),
      redactar
        ? 'Informe guardado. La persona lo firma desde su acta de devolución.'
        : 'PDF del informe guardado.',
    )
    if (listo) alCerrar()
  }

  return (
    <FormularioDePanel
      titulo={`Informe técnico de ${etiqueta}`}
      descripcion={[
        cabecera.usuarioNombre,
        [cabecera.marca, cabecera.modelo].filter(Boolean).join(' '),
        cabecera.serie && `serie ${cabecera.serie}`,
      ]
        .filter(Boolean)
        .join(' · ')}
      alEnviar={() => void enviar()}
      pie={
        <>
          <Button type="button" variant="outline" className="flex-1" onClick={alCerrar}>
            Cancelar
          </Button>
          <Button className="flex-1" disabled={guardando}>
            {guardando ? 'Guardando…' : redactar ? 'Guardar y enviar a firmar' : 'Guardar PDF'}
          </Button>
        </>
      }
    >
      {informe?.validacion === 'RECHAZADO' && informe.motivoRechazo && (
        <p className="rounded-lg border border-destructive/30 bg-destructive/10 p-3 text-sm text-pretty text-destructive">
          La persona no estuvo de acuerdo: “{informe.motivoRechazo}”
        </p>
      )}
      {informe?.validacion === 'VALIDADO' && (
        <p className="rounded-lg border border-amber-500/40 bg-amber-500/10 p-3 text-sm text-pretty text-amber-900 dark:text-amber-200">
          La persona ya lo firmó. Si lo cambias, esa firma se borra
          {redactar ? ' y tendrá que firmarlo otra vez.' : '.'}
        </p>
      )}
      <div className={redactar ? 'grid gap-5 lg:grid-cols-[minmax(0,1fr)_17rem]' : undefined}>
        <CamposDelInforme
          borrador={borrador}
          alCambiar={setBorrador}
          caracteristicas={cabecera.caracteristicas}
          errores={errores}
        />
        {redactar && <AsiQueda cabecera={cabecera} d={borrador.datos} />}
      </div>
    </FormularioDePanel>
  )
}

/** Redactarlo o subir su PDF (también al registrar la devolución) */
export function CamposDelInforme({
  borrador: { modo, datos: d },
  borrador,
  alCambiar,
  caracteristicas,
  errores,
}: {
  borrador: Borrador
  alCambiar: (nuevo: Borrador) => void
  /** Las del modelo del equipo, si no se escriben otras */
  caracteristicas: string | null
  errores: Record<string, string>
}) {
  const poner = (cambios: Partial<DatosInforme>) =>
    alCambiar({ ...borrador, datos: { ...d, ...cambios } })
  // Un error en lo opcional no debe quedar escondido
  const [verMas, setVerMas] = useState(
    !!(d.softwareReciente || d.ultimoUsoFecha || d.ultimoUsoHora),
  )
  const errorEnMas =
    errores.informeResumen || errores.informeSoftwareReciente || errores.informeUltimoUso

  return (
    <div className="flex min-w-0 flex-col gap-4">
      <Opciones
        nombre="informe-modo"
        valor={modo}
        alElegir={(nuevo) => alCambiar({ ...borrador, modo: nuevo })}
        opciones={[
          { valor: 'REDACTAR', titulo: 'Redactarlo', detalle: 'La persona lo firma.' },
          { valor: 'SUBIR', titulo: 'Subir su PDF', detalle: 'No necesita su firma.' },
        ]}
      />
      {modo === 'SUBIR' ? (
        <Campo
          etiqueta="PDF del informe"
          htmlFor="informe-pdf"
          ayuda="Hasta 10 MB"
          error={errores.informePdf}
        >
          <Input
            id="informe-pdf"
            type="file"
            accept="application/pdf"
            aria-invalid={!!errores.informePdf || undefined}
            onChange={(e) => alCambiar({ ...borrador, archivo: e.target.files?.[0] ?? null })}
          />
        </Campo>
      ) : (
        <>
          <Campo
            etiqueta="Problema y diagnóstico"
            htmlFor="informe-descripcion"
            error={errores.informeDescripcion}
          >
            <Textarea
              id="informe-descripcion"
              rows={6}
              maxLength={5000}
              placeholder="Qué le pasó al equipo, qué se revisó y la conclusión"
              value={d.descripcion ?? ''}
              aria-invalid={!!errores.informeDescripcion || undefined}
              onChange={(e) => poner({ descripcion: e.target.value })}
            />
          </Campo>
          <Marcar
            titulo="Qué hacía cuando falló"
            opciones={ACTIVIDADES}
            marcadas={d.actividades ?? []}
            alMarcar={(actividades) => poner({ actividades })}
            otro={d.actividadesOtro ?? ''}
            alEscribir={(actividadesOtro) => poner({ actividadesOtro })}
            error={errores.informeActividades ?? errores.informeActividadesOtro}
          />
          <Marcar
            titulo="Qué programas usaba"
            opciones={PROGRAMAS}
            marcadas={d.programas ?? []}
            alMarcar={(programas) => poner({ programas })}
            otro={d.programasOtro ?? ''}
            alEscribir={(programasOtro) => poner({ programasOtro })}
            error={errores.informeProgramas ?? errores.informeProgramasOtro}
          />
          <div className="grid gap-4 sm:grid-cols-[9.5rem_minmax(0,1fr)]">
            <Campo etiqueta="Fecha" htmlFor="informe-fecha">
              <Input
                id="informe-fecha"
                type="date"
                value={d.fecha ?? ''}
                onChange={(e) => poner({ fecha: e.target.value })}
              />
            </Campo>
            <Campo
              etiqueta="Características"
              htmlFor="informe-caracteristicas"
              error={errores.informeCaracteristicas}
            >
              <Input
                id="informe-caracteristicas"
                maxLength={500}
                placeholder="Procesador, RAM, disco, sistema"
                value={d.caracteristicas ?? caracteristicas ?? ''}
                onChange={(e) => poner({ caracteristicas: e.target.value })}
              />
            </Campo>
          </div>
          <details
            open={verMas || !!errorEnMas}
            onToggle={(e) => setVerMas(e.currentTarget.open)}
            className="rounded-lg border p-3"
          >
            <summary className="cursor-pointer text-sm font-medium">Más datos (opcional)</summary>
            <div className="mt-3 flex flex-col gap-4">
              <Campo etiqueta="Resumen" htmlFor="informe-resumen" error={errores.informeResumen}>
                <Textarea
                  id="informe-resumen"
                  rows={2}
                  maxLength={2000}
                  value={d.resumen ?? ''}
                  onChange={(e) => poner({ resumen: e.target.value })}
                />
              </Campo>
              <Campo
                etiqueta="Software instalado o actualizado hace poco"
                htmlFor="informe-software"
                error={errores.informeSoftwareReciente}
              >
                <Textarea
                  id="informe-software"
                  rows={2}
                  maxLength={1000}
                  value={d.softwareReciente ?? ''}
                  onChange={(e) => poner({ softwareReciente: e.target.value })}
                />
              </Campo>
              <Campo
                etiqueta="Último día que funcionó bien"
                htmlFor="informe-ultimo"
                error={errores.informeUltimoUso}
              >
                <div className="grid grid-cols-2 gap-2">
                  <Input
                    id="informe-ultimo"
                    type="date"
                    max={hoyLocal()}
                    value={d.ultimoUsoFecha ?? ''}
                    onChange={(e) => poner({ ultimoUsoFecha: e.target.value })}
                  />
                  <Input
                    type="time"
                    aria-label="Hora"
                    value={(d.ultimoUsoHora ?? '').slice(0, 5)}
                    onChange={(e) => poner({ ultimoUsoHora: e.target.value })}
                  />
                </div>
              </Campo>
            </div>
          </details>
        </>
      )}
    </div>
  )
}

function Marcar({
  titulo,
  opciones,
  marcadas,
  alMarcar,
  otro,
  alEscribir,
  error,
}: {
  titulo: string
  opciones: Record<string, string>
  marcadas: string[]
  alMarcar: (marcadas: string[]) => void
  otro: string
  alEscribir: (texto: string) => void
  error?: string
}) {
  return (
    <Campo etiqueta={titulo} error={error}>
      <div className="flex flex-wrap gap-x-4 gap-y-2">
        {Object.entries(opciones).map(([clave, nombre]) => (
          <label key={clave} className="flex items-center gap-2 text-sm">
            <input
              type="checkbox"
              className="size-4 accent-primary"
              checked={marcadas.includes(clave)}
              onChange={(e) =>
                alMarcar(
                  e.target.checked ? [...marcadas, clave] : marcadas.filter((m) => m !== clave),
                )
              }
            />
            {nombre}
          </label>
        ))}
      </div>
      <Input
        aria-label={`${titulo}: otro`}
        placeholder="Otro"
        maxLength={500}
        value={otro}
        onChange={(e) => alEscribir(e.target.value)}
      />
    </Campo>
  )
}

/** El documento mientras se escribe, en el orden del formato (el PDF lo arma el servidor) */
function AsiQueda({ cabecera: c, d }: { cabecera: CabeceraInforme; d: DatosInforme }) {
  const marcadas = (
    opciones: Record<string, string>,
    claves: string[] | null,
    otro: string | null,
  ) => [...(claves ?? []).map((clave) => opciones[clave]), otro?.trim()].filter(Boolean).join(', ')
  return (
    <section aria-label="Así va quedando" className="min-w-0 self-start lg:sticky lg:top-0">
      <p className="mb-1.5 text-sm font-medium">Así va quedando</p>
      {/* Hoja blanca siempre: es el papel */}
      <div className="flex flex-col gap-2.5 rounded-lg border bg-white p-4 text-[11px] leading-normal wrap-anywhere text-neutral-900">
        <p className="border-b border-neutral-300 pb-2 text-center text-xs font-semibold">
          INFORME TÉCNICO
          <span className="block text-[10px] font-normal text-neutral-500">OSFC-TI-FT-01</span>
        </p>
        <p className="text-right">{d.fecha ? fecha(d.fecha) : ''}</p>
        <div>
          <Dato nombre="Usuario" valor={c.usuarioNombre} />
          <Dato nombre="DNI" valor={c.usuarioDocumento} />
          <Dato nombre="Equipo" valor={[c.marca, c.modelo].filter(Boolean).join(' ')} />
          <Dato nombre="Serie" valor={c.serie} />
          <Dato nombre="Características" valor={d.caracteristicas?.trim() || c.caracteristicas} />
        </div>
        <Bloque titulo="Resumen" texto={d.resumen} />
        <Bloque titulo="Problema y diagnóstico" texto={d.descripcion} />
        <Bloque
          titulo="Qué hacía"
          texto={marcadas(ACTIVIDADES, d.actividades, d.actividadesOtro)}
        />
        <Bloque titulo="Programas" texto={marcadas(PROGRAMAS, d.programas, d.programasOtro)} />
        <Bloque titulo="Software reciente" texto={d.softwareReciente} />
        <Bloque
          titulo="Último día que funcionó"
          texto={[d.ultimoUsoFecha && fecha(d.ultimoUsoFecha), d.ultimoUsoHora?.slice(0, 5)]
            .filter(Boolean)
            .join(' ')}
        />
        <div className="mt-6 grid grid-cols-2 gap-3 text-center text-[10px]">
          <span className="border-t border-neutral-500 pt-1">Encargado de TI</span>
          <span className="border-t border-neutral-500 pt-1">Usuario</span>
        </div>
      </div>
    </section>
  )
}

const Dato = ({ nombre, valor }: { nombre: string; valor: string | null }) => (
  <p>
    <b className="font-semibold">{nombre}:</b> {valor || '—'}
  </p>
)

const Bloque = ({ titulo, texto }: { titulo: string; texto: string | null }) => (
  <div>
    <p className="font-semibold">{titulo}</p>
    <p className="whitespace-pre-wrap">
      {texto?.trim() || <span className="text-neutral-400">Sin llenar</span>}
    </p>
  </div>
)
