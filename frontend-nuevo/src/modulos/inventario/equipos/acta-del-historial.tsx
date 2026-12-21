import { useState } from 'react'
import { Badge } from '@/components/ui/badge'
import { SheetDescription, SheetTitle } from '@/components/ui/sheet'
import { PanelLateral } from '@/compartido/panel'
import { cn } from '@/lib/utils'
import { DetalleDeActa } from '@/modulos/inventario/actas/detalle-acta'
import { ESTADO_DE_ACTA } from './modelo'

/** El color del estado del acta: firmada en verde, pendiente en ámbar, rechazada o anulada en rojo */
const claseDeEstado = (estado: string) =>
  estado === 'APROBADO'
    ? 'bg-emerald-500/12 text-emerald-700 dark:text-emerald-400'
    : estado === 'PENDIENTE' || estado === 'EN_REVISION'
      ? 'bg-amber-500/15 text-amber-700 dark:text-amber-400'
      : estado === 'RECHAZADO' || estado === 'ANULADO'
        ? 'bg-destructive/10 text-destructive'
        : 'bg-muted text-muted-foreground'

/** El estado del acta como pastilla (lo usan las casillas del historial y el panel) */
export function EstadoDeActa({
  estado,
  enPapel = false,
  className,
}: {
  estado: keyof typeof ESTADO_DE_ACTA
  enPapel?: boolean
  className?: string
}) {
  return (
    <Badge variant="secondary" className={cn(claseDeEstado(estado), className)}>
      {enPapel && estado === 'APROBADO' ? 'Firmada en papel' : (ESTADO_DE_ACTA[estado] ?? estado)}
    </Badge>
  )
}

/**
 * El acta de una asignación, al costado de la ficha: la misma acta que se ve en Actas (firmas, lo entregado, fotos y lo
 * que le toca a quien mira), sin salir del equipo.
 */
export function PanelDeActa({ actaId, alCerrar }: { actaId: number | null; alCerrar: () => void }) {
  return (
    <PanelLateral abierto={actaId !== null} alCerrar={alCerrar} ancho="lg">
      <SheetTitle className="sr-only">Acta</SheetTitle>
      <SheetDescription className="sr-only">El acta, sus firmas y lo que le toca.</SheetDescription>
      {actaId !== null && <ActaAbierta key={actaId} inicial={actaId} />}
    </PanelLateral>
  )
}

/** Desde el panel se puede pasar a la versión anterior o a la corregida del acta */
function ActaAbierta({ inicial }: { inicial: number }) {
  const [id, setId] = useState(inicial)
  return <DetalleDeActa key={id} id={id} conCierre alAbrirOtra={setId} />
}
