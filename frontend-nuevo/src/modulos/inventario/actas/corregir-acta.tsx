import { useState } from 'react'
import { useQuery } from '@tanstack/react-query'
import { toast } from 'sonner'
import { Button } from '@/components/ui/button'
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog'
import { Input } from '@/components/ui/input'
import { Skeleton } from '@/components/ui/skeleton'
import { Textarea } from '@/components/ui/textarea'
import { Campo, Opciones } from '@/compartido/panel'
import { api, ErrorApi } from '@/nucleo/api'
import { avisoDeErrores, useIrAlError } from '@/compartido/ir-al-error'
import { useSesion } from '@/nucleo/sesion'
import {
  ETIQUETAS_CHECKLIST,
  MOTIVOS_DEVOLUCION,
  puntosDelChecklist,
} from '@/modulos/inventario/equipos/modelo'
import { InformeAhiMismo, type CuandoInforme } from '@/modulos/inventario/informe-tecnico/ahi-mismo'
import {
  agregarInforme,
  apiInforme,
  apiSinInforme,
  borradorDe,
} from '@/modulos/inventario/informe-tecnico/modelo'
import { averiaEditable, cuerpoDeAveria, faltaEnAveria } from './averia'
import { CamposDeAveria } from './campos-averia'
import { CamposDeEntrega } from './campos-entrega'
import {
  cuerpoDeEntrega,
  entregaEditable,
  noSePuedenVaciar,
  type DatosEntrega,
  type EntregaEditada,
} from './entrega'
import { API_ACTAS, type DetalleActa, type InformeDelActa } from './modelo'

type EstadoFisico = 'BUENO' | 'REGULAR' | 'DAÑADO'

/**
 * Corregir lo que dice el acta: los datos de la entrega y lo configurado, o cómo volvió el equipo (devolución), y las
 * observaciones.
 * `editar` cambia el acta que aún no se firma; `reenviar` genera la versión corregida de una rechazada
 * (el servidor no admite ahí los datos de la entrega: se editan en la versión nueva, que queda por firmar).
 */
export function CorregirActa({
  acta,
  modo,
  informe,
  alCerrar,
  alEditar,
  alReenviar,
}: {
  acta: DetalleActa
  modo: 'editar' | 'reenviar'
  /** En una devolución, cómo va su informe técnico (null: aún no se sabe) */
  informe: InformeDelActa | null
  alCerrar: () => void
  alEditar: (acta: DetalleActa) => void
  /** El id de la versión nueva */
  alReenviar: (id: number) => void
}) {
  const entrega = acta.tipo === 'ENTREGA'
  const [checklist, setChecklist] = useState<Record<string, boolean>>(
    // Un acta sin checklist se puede completar con los puntos de siempre
    () =>
      acta.checklist ??
      Object.fromEntries(Object.keys(ETIQUETAS_CHECKLIST).map((clave) => [clave, false])),
  )
  const [observaciones, setObservaciones] = useState(acta.observacionesAdmin ?? '')
  const [motivo, setMotivo] = useState(acta.motivoDevolucion ?? '')
  const [estadoFisico, setEstadoFisico] = useState<EstadoFisico | null>(
    (acta.estadoFisico as EstadoFisico | null) ?? null,
  )
  const [accesorios, setAccesorios] = useState((acta.accesorios ?? []).join(', '))
  const [averia, setAveria] = useState(() => averiaEditable(acta))
  const { puede } = useSesion()
  const esAveria = !entrega && motivo === 'AVERIA'
  // El que ya se hizo se corrige desde su tarjeta, en el acta
  const pideInforme =
    esAveria &&
    informe !== null &&
    !informe.informe &&
    puede('inventario.asignaciones.devolver') &&
    puede('inventario.asignaciones.ver')
  const [cuandoInforme, setCuandoInforme] = useState<CuandoInforme>(
    informe?.sinInforme ? 'SIN' : 'AHORA',
  )
  const [borrador, setBorrador] = useState(() => borradorDe(null))
  const [errores, setErrores] = useState<Record<string, string>>({})
  const [enviando, setEnviando] = useState(false)
  const irAlError = useIrAlError<HTMLDivElement>()

  const conDatos = entrega && modo === 'editar'
  const consulta = useQuery({
    queryKey: ['actas', acta.id, 'datos-entrega'],
    queryFn: () => api.get<DatosEntrega>(`${API_ACTAS}/${acta.id}/datos-entrega`),
    enabled: conDatos,
    // Se corrige en el formulario: que no quede de una vez anterior ni cambie mientras se escribe
    gcTime: 0,
    staleTime: Infinity,
  })
  const originales = consulta.data
  const [editada, setEditada] = useState<EntregaEditada | null>(null)
  const datos = editada ?? (originales ? entregaEditable(originales) : null)

  const guardar = async () => {
    irAlError.alEnviar()
    if (conDatos && datos && originales) {
      const faltan = noSePuedenVaciar(datos, originales)
      if (Object.keys(faltan).length) return setErrores(faltan)
    }
    const envioDelInforme = new FormData()
    const faltan = {
      ...(esAveria ? faltaEnAveria(averia) : {}),
      ...(pideInforme && cuandoInforme === 'AHORA'
        ? agregarInforme(envioDelInforme, borrador)
        : null),
    }
    if (Object.keys(faltan).length) return setErrores(faltan)
    // El informe va aparte: con el motivo ya guardado como avería
    const guardarInforme = async () => {
      if (!pideInforme) return
      const id = acta.asignacionId
      if (cuandoInforme === 'AHORA') await api.post(apiInforme(id), envioDelInforme)
      else if (cuandoInforme === 'SIN' && !informe.sinInforme) await api.post(apiSinInforme(id), {})
      else if (cuandoInforme === 'DESPUES' && informe.sinInforme)
        await api.delete(apiSinInforme(id))
    }
    const cuerpo = entrega
      ? {
          checklist,
          observacionesAdmin: observaciones.trim(),
          ...(conDatos && datos && originales ? cuerpoDeEntrega(datos, originales) : {}),
        }
      : {
          observacionesAdmin: observaciones.trim(),
          motivoDevolucion: motivo || null,
          ...(esAveria ? cuerpoDeAveria(averia) : {}),
          estadoFisico,
          accesorios: accesorios
            .split(',')
            .map((a) => a.trim())
            .filter(Boolean),
        }
    setErrores({})
    setEnviando(true)
    try {
      if (modo === 'editar') {
        const corregida = await api.put<DetalleActa>(`${API_ACTAS}/${acta.id}`, cuerpo)
        try {
          await guardarInforme()
        } finally {
          // El acta ya cambió aunque el informe falle: se muestra y el formulario queda abierto para reintentar
          alEditar(corregida)
        }
      } else {
        const { id } = await api.post<{ id: number }>(`${API_ACTAS}/${acta.id}/regenerar`, cuerpo)
        try {
          await guardarInforme()
        } catch (e) {
          toast.error(
            `El acta se reenvió, pero falta el informe técnico: ${ErrorApi.desde(e).message}`,
          )
        }
        alReenviar(id)
      }
      alCerrar()
    } catch (e) {
      const respuesta = ErrorApi.desde(e)
      setErrores(
        Object.keys(respuesta.errores).length ? respuesta.errores : { general: respuesta.message },
      )
    } finally {
      setEnviando(false)
    }
  }

  return (
    <Dialog open onOpenChange={(abierto) => !abierto && alCerrar()}>
      <DialogContent className="max-h-[92dvh] overflow-y-auto sm:max-w-xl">
        <DialogHeader>
          <DialogTitle>
            {modo === 'editar' ? 'Editar el acta' : `Corregir y reenviar ${acta.codigo}`}
          </DialogTitle>
          <DialogDescription>
            {modo === 'editar'
              ? 'Corrige el acta antes de que la firmen. La persona ve el cambio al abrirla.'
              : `Se genera la versión ${acta.version + 1} con un código nuevo y le llega a la persona para firmar.`}
          </DialogDescription>
        </DialogHeader>

        {acta.motivoRechazo && modo === 'reenviar' && (
          <p className="rounded-lg bg-destructive/10 px-3 py-2 text-sm text-pretty text-destructive">
            La rechazó porque: “{acta.motivoRechazo}”
          </p>
        )}

        <div ref={irAlError.zona} className="flex flex-col gap-4">
          {conDatos &&
            (datos && originales ? (
              <CamposDeEntrega
                valor={datos}
                alCambiar={setEditada}
                esComputo={originales.esComputo}
                errores={errores}
              />
            ) : consulta.error ? (
              <p className="text-sm text-destructive" role="alert">
                {ErrorApi.desde(consulta.error).message}
              </p>
            ) : (
              <Skeleton className="h-72 w-full" />
            ))}
          {entrega ? (
            <Campo etiqueta="Se entregó configurado con" error={errores.checklist}>
              <div className="grid gap-1.5 sm:grid-cols-2">
                {puntosDelChecklist(checklist).map(({ clave, etiqueta }) => (
                  <label key={clave} className="flex items-center gap-2 text-sm">
                    <input
                      type="checkbox"
                      className="size-4 accent-primary"
                      checked={checklist[clave]}
                      onChange={(e) =>
                        setChecklist((previo) => ({ ...previo, [clave]: e.target.checked }))
                      }
                    />
                    {etiqueta}
                  </label>
                ))}
              </div>
            </Campo>
          ) : (
            <>
              <Campo etiqueta="Motivo de la devolución" error={errores.motivoDevolucion}>
                <Opciones
                  nombre="corregir-motivo"
                  valor={motivo || null}
                  columnas={3}
                  opciones={Object.entries(MOTIVOS_DEVOLUCION).map(([valor, titulo]) => ({
                    valor,
                    titulo,
                  }))}
                  alElegir={setMotivo}
                />
              </Campo>
              {esAveria && (
                <CamposDeAveria
                  valor={averia}
                  alCambiar={setAveria}
                  firmado={acta.precioFirmado}
                  errores={errores}
                />
              )}
              <Campo etiqueta="Cómo volvió" error={errores.estadoFisico}>
                <Opciones<EstadoFisico>
                  nombre="corregir-estado"
                  valor={estadoFisico}
                  columnas={3}
                  opciones={[
                    { valor: 'BUENO', titulo: 'Bueno' },
                    { valor: 'REGULAR', titulo: 'Regular' },
                    { valor: 'DAÑADO', titulo: 'Dañado' },
                  ]}
                  alElegir={setEstadoFisico}
                />
              </Campo>
              <Campo
                etiqueta="Accesorios que devolvió"
                htmlFor="corregir-accesorios"
                ayuda="Separados por comas"
                error={errores.accesorios}
              >
                <Input
                  id="corregir-accesorios"
                  value={accesorios}
                  placeholder="Cargador, mouse"
                  onChange={(e) => setAccesorios(e.target.value)}
                />
              </Campo>
            </>
          )}
          <Campo
            etiqueta="Observaciones de TI"
            htmlFor="corregir-observaciones"
            error={errores.observacionesAdmin}
          >
            <Textarea
              id="corregir-observaciones"
              rows={3}
              maxLength={1000}
              value={observaciones}
              onChange={(e) => setObservaciones(e.target.value)}
            />
          </Campo>
          {pideInforme && (
            <InformeAhiMismo
              asignacionId={acta.asignacionId}
              cuando={cuandoInforme}
              alCambiarCuando={setCuandoInforme}
              borrador={borrador}
              alCambiar={setBorrador}
              errores={errores}
            />
          )}
          {irAlError.cuantos > 0 && (
            <p className="text-sm text-destructive" role="alert">
              {avisoDeErrores(irAlError.cuantos)}
            </p>
          )}
          {errores.general && (
            <p className="text-sm text-destructive" role="alert">
              {errores.general}
            </p>
          )}
        </div>

        <DialogFooter>
          <Button variant="outline" onClick={alCerrar}>
            Volver
          </Button>
          <Button disabled={enviando || (conDatos && !datos)} onClick={() => void guardar()}>
            {modo === 'editar' ? 'Guardar' : 'Reenviar para firmar'}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  )
}
