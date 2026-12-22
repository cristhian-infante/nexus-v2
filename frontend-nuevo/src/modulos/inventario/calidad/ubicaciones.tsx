import { useState } from 'react'
import { useQuery } from '@tanstack/react-query'
import { Link } from '@tanstack/react-router'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { Campo, FormularioDePanel, PanelLateral } from '@/compartido/panel'
import { Seleccion } from '@/compartido/seleccion'
import { api } from '@/nucleo/api'
import type { NotaDeUbicacion, SugerenciasUbicacion } from './modelo'
import { cuantos, useGuardar } from './guardar'
import { EtiquetaDeEquipo, Fila, Filas } from './piezas'

const API_UBICACIONES = '/api/inventario/ubicaciones'

/** Los fijos cuya nota parece un lugar: se convierte en su ubicación. Los demás se ubican desde su ficha */
export function FijosSinUbicacion({
  datos,
  buscado,
}: {
  datos: SugerenciasUbicacion
  buscado: string | undefined
}) {
  const [nota, setNota] = useState<NotaDeUbicacion | null>(null)
  const conNota = datos.sugerencias.reduce((suma, s) => suma + s.equipos, 0)
  const sinNota = datos.fijosSinUbicacion - conNota
  return (
    <>
      <p className="border-b px-4 py-3 text-sm text-pretty text-muted-foreground">
        {conNota > 0 &&
          `${cuantos(conNota, 'equipo tiene', 'equipos tienen')} una nota que parece un lugar: revísala y ponla como su ubicación. `}
        {sinNota > 0 && (
          <>
            {cuantos(sinNota, 'no tiene', 'no tienen')} ninguna pista: ábrelos en{' '}
            <Link
              to="/inventario/equipos"
              className="font-medium text-foreground underline underline-offset-4"
            >
              Equipos
            </Link>{' '}
            y usa «Cambiar ubicación».
          </>
        )}
      </p>
      <Filas
        filas={datos.sugerencias}
        buscado={buscado}
        clave={(s) => `${s.sedeId}-${s.nombre}`}
        texto={(s) => `${s.nombre} ${s.sede} ${s.detalle.map((e) => e.etiqueta).join(' ')}`}
      >
        {(s) => (
          <Fila
            titulo={`“${s.nombre}”`}
            detalle={
              <>
                {s.sede} · {cuantos(s.equipos, 'equipo', 'equipos')}:{' '}
                {s.detalle.map((e, i) => (
                  <span key={e.etiqueta}>
                    {i > 0 && ', '}
                    <EtiquetaDeEquipo etiqueta={e.etiqueta} />
                  </span>
                ))}
              </>
            }
          >
            <Button variant="outline" size="sm" onClick={() => setNota(s)}>
              Ubicar
            </Button>
          </Fila>
        )}
      </Filas>
      <PanelLateral abierto={!!nota} alCerrar={() => setNota(null)}>
        {nota && <Ubicar nota={nota} alTerminar={() => setNota(null)} />}
      </PanelLateral>
    </>
  )
}

const NUEVA = 'nueva'

function Ubicar({ nota, alTerminar }: { nota: NotaDeUbicacion; alTerminar: () => void }) {
  const { guardando, errores, guardar } = useGuardar()
  const ubicaciones = useQuery({
    queryKey: ['equipos', 'ubicaciones', nota.sedeId],
    queryFn: () =>
      api.get<{ id: number; nombre: string }[]>(API_UBICACIONES, { sedeId: nota.sedeId }),
  })
  const igual = ubicaciones.data?.find(
    (u) => u.nombre.trim().toLowerCase() === nota.nombre.trim().toLowerCase(),
  )
  const [elegida, setElegida] = useState<string | null>(null)
  const [nombre, setNombre] = useState(nota.nombre)
  const valor = elegida ?? (igual ? String(igual.id) : NUEVA)

  const enviar = async () => {
    const listo = await guardar(
      async () => {
        const ubicacionId =
          valor === NUEVA
            ? (
                await api.post<{ id: number }>(API_UBICACIONES, {
                  sedeId: nota.sedeId,
                  nombre: nombre.trim(),
                })
              ).id
            : Number(valor)
        await api.post(`${API_UBICACIONES}/desde-notas`, { elegidas: [nota], ubicacionId })
      },
      `${cuantos(nota.equipos, 'equipo ubicado', 'equipos ubicados')} en ${nota.sede}.`,
    )
    if (listo) alTerminar()
  }

  return (
    <FormularioDePanel
      titulo="Poner ubicación"
      descripcion={`${cuantos(nota.equipos, 'equipo', 'equipos')} de ${nota.sede} con la nota “${nota.nombre}”. La nota no se borra.`}
      alEnviar={() => void enviar()}
      pie={
        <>
          <Button type="button" variant="outline" className="flex-1" onClick={alTerminar}>
            Cancelar
          </Button>
          <Button
            className="flex-1"
            disabled={
              guardando || !ubicaciones.data || !valor || (valor === NUEVA && !nombre.trim())
            }
          >
            {guardando ? 'Guardando…' : 'Guardar'}
          </Button>
        </>
      }
    >
      <Campo etiqueta="Ubicación" htmlFor="calidad-ubicacion" error={errores.ubicacionId}>
        <Seleccion
          id="calidad-ubicacion"
          valor={valor}
          alCambiar={setElegida}
          opciones={[
            { valor: NUEVA, titulo: 'Crear una ubicación nueva' },
            ...(ubicaciones.data ?? []).map((u) => ({ valor: String(u.id), titulo: u.nombre })),
          ]}
        />
      </Campo>
      {valor === NUEVA && (
        <Campo etiqueta="Nombre" htmlFor="calidad-ubicacion-nombre" error={errores.nombre}>
          <Input
            id="calidad-ubicacion-nombre"
            maxLength={150}
            value={nombre}
            onChange={(e) => setNombre(e.target.value)}
          />
        </Campo>
      )}
      <ul className="divide-y rounded-lg border text-sm">
        {nota.detalle.map((e) => (
          <li key={e.etiqueta} className="px-3 py-2">
            {e.etiqueta}
            <span className="block text-xs text-muted-foreground">{e.descripcion}</span>
          </li>
        ))}
      </ul>
    </FormularioDePanel>
  )
}
