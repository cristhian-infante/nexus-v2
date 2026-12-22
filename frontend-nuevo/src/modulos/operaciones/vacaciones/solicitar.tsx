import { useState } from 'react'
import { useQuery } from '@tanstack/react-query'
import { Button } from '@/components/ui/button'
import { Textarea } from '@/components/ui/textarea'
import { useGuardar } from '@/compartido/guardar'
import { Campo, FormularioDePanel } from '@/compartido/panel'
import { LienzoFirma } from '@/modulos/inventario/actas/lienzo-firma'
import { api } from '@/nucleo/api'
import { API_VACACIONES, diasDelPeriodo, type FilaVacacion } from './modelo'
import { AvisoDeCruce, FechasDelPeriodo } from './piezas'

/**
 * El colaborador pide sus vacaciones o corrige una que aún no se aprueba. El servidor llena el formato OSF-RH-FT-34
 * con sus datos, estas fechas y su firma.
 */
export function SolicitarVacaciones({
  corregir,
  alTerminar,
}: {
  corregir?: FilaVacacion
  alTerminar: (id: number | null) => void
}) {
  const [datos, setDatos] = useState({
    inicio: corregir?.fechaInicio ?? '',
    fin: corregir?.fechaFin ?? '',
    observaciones: corregir?.observaciones ?? '',
  })
  const [firma, setFirma] = useState<string | null>(null)
  const { guardando, errores, setErrores, guardar } = useGuardar('vacaciones')
  const miFirma = useQuery({
    queryKey: ['vacaciones', 'mi-firma'],
    queryFn: () => api.get<{ tengoFirma: boolean }>(`${API_VACACIONES}/mi-firma`),
  })
  const pideFirma = miFirma.data?.tengoFirma === false

  const enviar = async () => {
    const faltan: Record<string, string> = {}
    if (!datos.inicio) faltan.fechaInicio = 'Elige desde cuándo.'
    if (!datos.fin) faltan.fechaFin = 'Elige hasta cuándo.'
    else if (datos.inicio && diasDelPeriodo(datos.inicio, datos.fin) === null) {
      faltan.fechaFin = 'No puede ser antes del inicio.'
    }
    // Al corregir, sin dibujar otra se conserva la firma que ya tiene el formato
    if (pideFirma && !firma && !corregir) faltan.firma = 'Dibuja tu firma.'
    if (Object.keys(faltan).length) {
      setErrores(faltan)
      return
    }
    const envio = {
      fechaInicio: datos.inicio,
      fechaFin: datos.fin,
      observaciones: datos.observaciones,
      firma: pideFirma ? firma : null,
    }
    const listo = await guardar(
      () =>
        corregir
          ? api.put(`${API_VACACIONES}/${corregir.id}/mia`, envio).then(() => ({ id: corregir.id }))
          : api.post<{ id: number }>(`${API_VACACIONES}/mias`, envio),
      corregir
        ? 'Solicitud corregida: vuelve a esperar aprobación.'
        : 'Solicitud enviada: tu formato ya está listo y quien aprueba recibió el aviso.',
    )
    if (listo) alTerminar(listo.respuesta.id)
  }

  return (
    <FormularioDePanel
      titulo={corregir ? 'Corregir solicitud' : 'Solicitar vacaciones'}
      descripcion="El formato OSF-RH-FT-34 se llena solo con tus datos, estas fechas y tu firma."
      alEnviar={() => void enviar()}
      pie={
        <>
          <Button
            type="button"
            variant="outline"
            className="flex-1"
            disabled={guardando}
            onClick={() => alTerminar(null)}
          >
            Cancelar
          </Button>
          <Button type="submit" className="flex-1" disabled={guardando || miFirma.isPending}>
            {guardando ? 'Enviando…' : corregir ? 'Guardar y reenviar' : 'Enviar solicitud'}
          </Button>
        </>
      }
    >
      <FechasDelPeriodo
        inicio={datos.inicio}
        fin={datos.fin}
        errores={errores}
        alCambiar={(cambios) => setDatos({ ...datos, ...cambios })}
      />
      <AvisoDeCruce
        inicio={datos.inicio}
        fin={datos.fin}
        nota="Puedes pedirlas igual: quien aprueba también lo verá."
      />
      <Campo
        etiqueta="Observaciones (opcional)"
        htmlFor="vacacion-observaciones"
        error={errores.observaciones}
      >
        <Textarea
          id="vacacion-observaciones"
          rows={2}
          maxLength={500}
          value={datos.observaciones}
          onChange={(e) => setDatos({ ...datos, observaciones: e.target.value })}
        />
      </Campo>
      {pideFirma && (
        <Campo
          etiqueta="Tu firma"
          error={errores.firma}
          ayuda={
            corregir
              ? 'Dibújala solo si quieres cambiar la que ya tiene el formato.'
              : 'Aún no tienes una firma registrada: dibújala con el mouse o el dedo.'
          }
        >
          <LienzoFirma alCambiar={setFirma} invalido={!!errores.firma} />
        </Campo>
      )}
    </FormularioDePanel>
  )
}
