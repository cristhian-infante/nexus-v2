import { cn } from '@/lib/utils'
import { ESTADOS_INFORME, PUNTOS, terminado, type EstadoInforme } from './modelo'

/** Un segmento por equipo, del color de su informe, y "N/M listos · K por firmar" */
export function Avance({ estados, className }: { estados: EstadoInforme[]; className?: string }) {
  const listos = estados.filter(terminado).length
  const porFirmar = estados.filter((e) => e === 'POR_FIRMAR').length
  const rechazados = estados.filter((e) => e === 'RECHAZADO').length
  const orden: EstadoInforme[] = ['FIRMADO', 'SIN_FIRMA', 'POR_FIRMAR', 'RECHAZADO', 'PENDIENTE']
  const ordenados = [...estados].sort((a, b) => orden.indexOf(a) - orden.indexOf(b))
  return (
    <div className={cn('flex items-center gap-2', className)}>
      <span
        className="flex h-1.5 min-w-16 flex-1 gap-0.5 overflow-hidden rounded-full"
        role="img"
        aria-label={`${listos} de ${estados.length} listos`}
      >
        {ordenados.map((e, i) => (
          <span key={i} className={cn('h-full flex-1', PUNTOS[ESTADOS_INFORME[e].tono])} />
        ))}
      </span>
      <span className="shrink-0 text-xs text-muted-foreground tabular-nums">
        {listos}/{estados.length} listos
        {porFirmar > 0 && ` · ${porFirmar} por firmar`}
        {rechazados > 0 && (
          <span className="text-destructive">
            {' '}
            · {rechazados} rechazado{rechazados > 1 && 's'}
          </span>
        )}
      </span>
    </div>
  )
}
