import { useState } from 'react'
import { useQuery } from '@tanstack/react-query'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { Textarea } from '@/components/ui/textarea'
import { useConfirmar } from '@/compartido/confirmar'
import { hoyLocal, parteJson } from '@/compartido/formulario'
import { Campo, FormularioDePanel, Opciones, PanelLateral } from '@/compartido/panel'
import { api } from '@/nucleo/api'
import { useSesion } from '@/nucleo/sesion'
import { CLAVE_CALIDAD, unirTexto, useGuardar } from './guardar'
import { Estado } from './piezas'

interface Cabecera {
  usuarioNombre: string | null
  usuarioDocumento: string | null
  tipo: string | null
  marca: string | null
  modelo: string | null
  serie: string | null
  caracteristicas: string | null
}

const ACTIVIDADES = {
  TRABAJO: 'Trabajo de oficina',
  NAVEGACION: 'Navegación web',
  CORREO: 'Correo electrónico',
  JUEGOS: 'Juegos',
}
const PROGRAMAS = {
  OFFICE: 'Microsoft Office',
  CHROME: 'Google Chrome',
  FIREFOX: 'Mozilla Firefox',
}

/** Averías sin informe: redactarlo o subir su PDF en el panel, o seguir sin él */
export function RedactarInforme({
  asignacionId,
  etiqueta,
}: {
  asignacionId: number
  etiqueta: string
}) {
  const { puede } = useSesion()
  const [abierto, setAbierto] = useState(false)
  const [confirmar, dialogo] = useConfirmar()
  const { guardando, guardar } = useGuardar()
  if (!puede('inventario.asignaciones.devolver')) return null

  const seguirSin = async () => {
    const si = await confirmar({
      titulo: 'Seguir sin informe técnico',
      mensaje: `El acta de devolución de ${etiqueta} se podrá firmar sin él.`,
      textoConfirmar: 'Seguir sin informe',
    })
    if (!si) return
    void guardar(
      () => api.post(`/api/inventario/asignaciones/${asignacionId}/sin-informe-tecnico`),
      'El acta ya no espera el informe.',
    )
  }

  return (
    <div className="flex flex-wrap gap-2">
      <Button variant="ghost" size="sm" disabled={guardando} onClick={() => void seguirSin()}>
        Seguir sin informe
      </Button>
      <Button variant="outline" size="sm" onClick={() => setAbierto(true)}>
        Hacer el informe
      </Button>
      <PanelLateral abierto={abierto} alCerrar={() => setAbierto(false)} ancho="lg">
        <CargarInforme
          asignacionId={asignacionId}
          etiqueta={etiqueta}
          alTerminar={() => setAbierto(false)}
        />
      </PanelLateral>
      {dialogo}
    </div>
  )
}

interface Props {
  asignacionId: number
  etiqueta: string
  alTerminar: () => void
}

function CargarInforme(props: Props) {
  const vista = useQuery({
    queryKey: [...CLAVE_CALIDAD, 'informe', props.asignacionId],
    queryFn: () =>
      api.get<{ cabecera: Cabecera }>(
        `/api/inventario/asignaciones/${props.asignacionId}/informe-tecnico`,
      ),
  })
  return vista.data ? (
    <FormularioInforme {...props} cabecera={vista.data.cabecera} />
  ) : (
    <Estado error={vista.error} />
  )
}

function FormularioInforme({
  asignacionId,
  etiqueta,
  alTerminar,
  cabecera,
}: Props & { cabecera: Cabecera }) {
  const { guardando, errores, guardar, setErrores } = useGuardar()
  const [modo, setModo] = useState<'REDACTAR' | 'SUBIR'>('REDACTAR')
  const [archivo, setArchivo] = useState<File | null>(null)
  const [d, setD] = useState({
    fecha: hoyLocal(),
    caracteristicas: cabecera.caracteristicas ?? '',
    resumen: 'Este informe técnico examina el equipo mencionado anteriormente.',
    descripcion: '',
    actividades: [] as string[],
    actividadesOtro: '',
    programas: [] as string[],
    programasOtro: '',
    softwareReciente: '',
    ultimoUsoFecha: '',
    ultimoUsoHora: '',
  })
  const poner = (cambios: Partial<typeof d>) => setD((previo) => ({ ...previo, ...cambios }))

  const enviar = async () => {
    const envio = new FormData()
    if (modo === 'SUBIR') {
      if (!archivo) return setErrores({ informePdf: 'Elige el PDF del informe.' })
      envio.append('informePdf', archivo)
    } else {
      // Lo que quedó vacío va como null
      envio.append(
        'informe',
        parteJson(
          Object.fromEntries(
            Object.entries(d).map(([campo, valor]) => [
              campo,
              typeof valor === 'string' ? valor.trim() || null : valor,
            ]),
          ),
        ),
      )
    }
    const listo = await guardar(
      () => api.post(`/api/inventario/asignaciones/${asignacionId}/informe-tecnico`, envio),
      `Informe técnico de ${etiqueta} guardado.`,
    )
    if (listo) alTerminar()
  }

  return (
    <FormularioDePanel
      titulo={`Informe técnico de ${etiqueta}`}
      descripcion={unirTexto(
        cabecera.usuarioNombre,
        [cabecera.marca, cabecera.modelo].filter(Boolean).join(' '),
        cabecera.serie && `serie ${cabecera.serie}`,
      )}
      alEnviar={() => void enviar()}
      pie={
        <>
          <Button type="button" variant="outline" className="flex-1" onClick={alTerminar}>
            Cancelar
          </Button>
          <Button className="flex-1" disabled={guardando}>
            {guardando ? 'Guardando…' : 'Guardar informe'}
          </Button>
        </>
      }
    >
      <Opciones
        nombre="informe-modo"
        valor={modo}
        alElegir={setModo}
        opciones={[
          { valor: 'REDACTAR', titulo: 'Redactarlo', detalle: 'Sale con el formato de TI.' },
          { valor: 'SUBIR', titulo: 'Subir su PDF', detalle: 'Si ya lo tienes hecho.' },
        ]}
      />
      {errores.informe && <p className="text-sm text-destructive">{errores.informe}</p>}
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
            onChange={(e) => setArchivo(e.target.files?.[0] ?? null)}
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
              value={d.descripcion}
              aria-invalid={!!errores.informeDescripcion || undefined}
              onChange={(e) => poner({ descripcion: e.target.value })}
            />
          </Campo>
          <Campo etiqueta="Resumen" htmlFor="informe-resumen" error={errores.informeResumen}>
            <Textarea
              id="informe-resumen"
              rows={2}
              maxLength={2000}
              value={d.resumen}
              onChange={(e) => poner({ resumen: e.target.value })}
            />
          </Campo>
          <div className="grid gap-4 sm:grid-cols-[10rem_1fr]">
            <Campo etiqueta="Fecha" htmlFor="informe-fecha">
              <Input
                id="informe-fecha"
                type="date"
                value={d.fecha}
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
                value={d.caracteristicas}
                onChange={(e) => poner({ caracteristicas: e.target.value })}
              />
            </Campo>
          </div>
          <Marcar
            titulo="Qué hacía cuando falló"
            opciones={ACTIVIDADES}
            marcadas={d.actividades}
            alMarcar={(actividades) => poner({ actividades })}
            otro={d.actividadesOtro}
            alEscribir={(actividadesOtro) => poner({ actividadesOtro })}
            error={errores.informeActividades ?? errores.informeActividadesOtro}
          />
          <Marcar
            titulo="Qué programas usaba"
            opciones={PROGRAMAS}
            marcadas={d.programas}
            alMarcar={(programas) => poner({ programas })}
            otro={d.programasOtro}
            alEscribir={(programasOtro) => poner({ programasOtro })}
            error={errores.informeProgramas ?? errores.informeProgramasOtro}
          />
          <Campo
            etiqueta="Software instalado o actualizado hace poco"
            htmlFor="informe-software"
            error={errores.informeSoftwareReciente}
          >
            <Textarea
              id="informe-software"
              rows={2}
              maxLength={1000}
              value={d.softwareReciente}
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
                value={d.ultimoUsoFecha}
                onChange={(e) => poner({ ultimoUsoFecha: e.target.value })}
              />
              <Input
                type="time"
                aria-label="Hora"
                value={d.ultimoUsoHora}
                onChange={(e) => poner({ ultimoUsoHora: e.target.value })}
              />
            </div>
          </Campo>
        </>
      )}
    </FormularioDePanel>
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
