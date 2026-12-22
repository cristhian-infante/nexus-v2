import { useState } from 'react'
import { Button } from '@/components/ui/button'
import { useSesion } from '@/nucleo/sesion'
import { PanelDeInforme } from '@/modulos/inventario/informe-tecnico/formulario'
import { useSeguirSinInforme } from '@/modulos/inventario/informe-tecnico/seguir-sin'

/** Averías sin informe: hacerlo en el panel, o seguir sin él */
export function RedactarInforme({
  asignacionId,
  etiqueta,
}: {
  asignacionId: number
  etiqueta: string
}) {
  const { puede } = useSesion()
  const [abierto, setAbierto] = useState(false)
  const { seguirSin, guardando, dialogo } = useSeguirSinInforme(asignacionId, etiqueta)
  if (!puede('inventario.asignaciones.devolver')) return null

  return (
    <div className="flex flex-wrap gap-2">
      <Button variant="ghost" size="sm" disabled={guardando} onClick={() => void seguirSin()}>
        Seguir sin informe
      </Button>
      <Button variant="outline" size="sm" onClick={() => setAbierto(true)}>
        Hacer el informe
      </Button>
      <PanelDeInforme
        abierto={abierto}
        alCerrar={() => setAbierto(false)}
        asignacionId={asignacionId}
        etiqueta={etiqueta}
      />
      {dialogo}
    </div>
  )
}
