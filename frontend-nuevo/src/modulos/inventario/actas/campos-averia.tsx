import { AlertTriangle } from 'lucide-react'
import { Campo, Opciones } from '@/compartido/panel'
import { dinero } from '@/modulos/inventario/calidad/modelo'
import {
  elegirResultado,
  pagoPorAveria,
  reparacionCara,
  CAUSAS,
  type AveriaEditada,
  type CausaAveria,
  type ResultadoAveria,
} from './averia'
import { CampoPrecio } from './campos-entrega'
import type { DetalleActa, PrecioFirmado } from './modelo'

/** Por qué se dañó y qué paga la persona: al devolver el equipo y al corregir su acta */
export function CamposDeAveria({
  valor,
  alCambiar,
  firmado,
  errores,
}: {
  valor: AveriaEditada
  alCambiar: (valor: AveriaEditada) => void
  /** El precio que firmó al recibir el equipo */
  firmado: PrecioFirmado | null
  errores: Record<string, string>
}) {
  const { causa, resultado, monto, moneda } = valor
  return (
    <>
      <Campo etiqueta="¿Por qué se dañó?" error={errores.causaAveria}>
        <Opciones<CausaAveria>
          nombre="averia-causa"
          valor={causa}
          alElegir={(nueva) => alCambiar({ ...valor, causa: nueva })}
          opciones={[
            { valor: 'FALLA_EQUIPO', titulo: CAUSAS.FALLA_EQUIPO, detalle: 'No paga nada.' },
            {
              valor: 'ERROR_USUARIO',
              titulo: CAUSAS.ERROR_USUARIO,
              detalle: 'Paga la reparación o el equipo.',
            },
          ]}
        />
      </Campo>
      {causa === 'ERROR_USUARIO' && (
        <>
          <Campo etiqueta="¿Tiene arreglo?" error={errores.resultadoAveria}>
            <Opciones<ResultadoAveria>
              nombre="averia-resultado"
              columnas={3}
              valor={resultado}
              alElegir={(nuevo) => alCambiar(elegirResultado(valor, nuevo, firmado))}
              opciones={[
                { valor: 'REPARAR', titulo: 'Se repara', detalle: 'Lo que cobra el taller.' },
                { valor: 'REPONER', titulo: 'No tiene arreglo', detalle: 'Paga el equipo.' },
                { valor: 'POR_COTIZAR', titulo: 'Falta cotizar', detalle: 'El monto va después.' },
              ]}
            />
          </Campo>
          <p className="flex flex-wrap items-baseline justify-between gap-x-4 gap-y-0.5 rounded-lg bg-muted px-3 py-2 text-sm">
            <span className="text-muted-foreground">Precio que firmó en la entrega</span>
            {firmado ? (
              <span className="font-medium tabular-nums">
                {dinero(firmado.monto, firmado.moneda)}{' '}
                <span className="font-mono text-xs font-normal text-muted-foreground">
                  {firmado.acta}
                </span>
              </span>
            ) : (
              <span>No firmó un precio</span>
            )}
          </p>
          {(resultado === 'REPARAR' || resultado === 'REPONER') && (
            <CampoPrecio
              etiqueta={
                resultado === 'REPARAR' ? 'Costo de la reparación' : 'Monto a pagar por el equipo'
              }
              ayuda={
                resultado === 'REPARAR'
                  ? 'Lo que cobra el taller, no el precio del equipo.'
                  : firmado
                    ? 'Es el precio que firmó. Cámbialo si acordaron otro.'
                    : undefined
              }
              monto={monto}
              moneda={moneda}
              alCambiar={(m, mon) => alCambiar({ ...valor, monto: m, moneda: mon })}
              error={errores.costoReparacion ?? errores.monedaReparacion}
            />
          )}
          {firmado && reparacionCara(valor, firmado) && (
            <Advertencia>
              La reparación cuesta más que el precio que firmó. Quizá corresponda “No tiene
              arreglo”.
            </Advertencia>
          )}
          {resultado === 'POR_COTIZAR' && (
            <Advertencia>
              La persona no podrá firmar hasta que pongas el monto. Se completa desde el acta.
            </Advertencia>
          )}
        </>
      )}
    </>
  )
}

const Advertencia = ({ children }: { children: React.ReactNode }) => (
  <p className="flex items-start gap-2 rounded-lg bg-amber-500/10 px-3 py-2 text-sm text-pretty text-amber-900 dark:text-amber-200">
    <AlertTriangle className="mt-0.5 size-4 shrink-0" aria-hidden />
    <span>{children}</span>
  </p>
)

/** Lo que se paga por la avería, a la vista antes de firmar */
export function PagoPorAveria({ acta }: { acta: DetalleActa }) {
  const pago = pagoPorAveria(acta, acta.esBeneficiario)
  if (!pago) return null
  return (
    <div className="mt-2 rounded-lg border px-3 py-2.5 text-sm">
      <p className="flex flex-wrap items-baseline justify-between gap-x-4">
        <span className="font-medium">{pago.titulo}</span>
        <span className="text-base font-semibold tabular-nums">{pago.monto}</span>
      </p>
      <p className="text-xs text-pretty text-muted-foreground">{pago.nota}</p>
      {acta.causaAveria === 'ERROR_USUARIO' && acta.precioFirmado && (
        <p className="mt-1.5 border-t pt-1.5 text-xs text-muted-foreground tabular-nums">
          {acta.esBeneficiario ? 'Precio que firmaste' : 'Precio que firmó'} al recibirlo:{' '}
          {dinero(acta.precioFirmado.monto, acta.precioFirmado.moneda)} (
          <span className="font-mono">{acta.precioFirmado.acta}</span>)
        </p>
      )}
    </div>
  )
}
