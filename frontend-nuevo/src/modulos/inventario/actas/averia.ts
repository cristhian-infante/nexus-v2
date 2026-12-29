import { dinero, type Moneda } from '@/modulos/inventario/calidad/modelo'
import { comoNumero } from './entrega'
import type { DetalleActa, PrecioFirmado } from './modelo'

/** Por qué se dañó: si falló el equipo no paga nada; si lo dañó la persona, paga la reparación o el equipo */
export type CausaAveria = 'FALLA_EQUIPO' | 'ERROR_USUARIO'
/** Qué se paga por un daño de la persona; por cotizar, el acta espera el monto */
export type ResultadoAveria = 'REPARAR' | 'REPONER' | 'POR_COTIZAR'

export interface AveriaEditada {
  causa: CausaAveria | null
  resultado: ResultadoAveria | null
  monto: string
  moneda: Moneda
}

export const AVERIA_VACIA: AveriaEditada = {
  causa: null,
  resultado: null,
  monto: '',
  moneda: 'PEN',
}

type DatosDeAveria = Pick<
  DetalleActa,
  'causaAveria' | 'resultadoAveria' | 'costoReparacion' | 'monedaReparacion'
>

/** Las anteriores a "¿Tiene arreglo?" solo guardaban el costo de la reparación */
const resultadoDe = (a: DatosDeAveria): ResultadoAveria | null =>
  a.resultadoAveria ?? (a.costoReparacion != null ? 'REPARAR' : null)

export const averiaEditable = (a: DatosDeAveria): AveriaEditada => ({
  causa: a.causaAveria ?? null,
  resultado: resultadoDe(a),
  monto: a.costoReparacion == null ? '' : String(a.costoReparacion),
  moneda: a.monedaReparacion === 'USD' ? 'USD' : 'PEN',
})

/** Al elegir si tiene arreglo: sin arreglo propone el precio que firmó; la reparación la dice el taller */
export function elegirResultado(
  a: AveriaEditada,
  resultado: ResultadoAveria,
  firmado: PrecioFirmado | null,
): AveriaEditada {
  if (resultado === a.resultado) return a
  if (resultado === 'REPONER' && firmado) {
    return {
      ...a,
      resultado,
      monto: String(firmado.monto),
      moneda: firmado.moneda === 'USD' ? 'USD' : 'PEN',
    }
  }
  return { ...a, resultado, monto: '' }
}

/** Lo que falta completar, por campo */
export function faltaEnAveria(a: AveriaEditada): Record<string, string> {
  if (!a.causa) return { causaAveria: 'Indica por qué se dañó.' }
  if (a.causa === 'FALLA_EQUIPO') return {}
  if (!a.resultado) return { resultadoAveria: 'Indica si el equipo tiene arreglo.' }
  if (a.resultado === 'POR_COTIZAR' || (comoNumero(a.monto) ?? 0) > 0) return {}
  return {
    costoReparacion:
      a.resultado === 'REPONER'
        ? 'Escribe el monto a pagar por el equipo.'
        : 'Escribe lo que cobra el taller.',
  }
}

/** Como lo espera el servidor */
export function cuerpoDeAveria(a: AveriaEditada) {
  const cobra = a.causa === 'ERROR_USUARIO'
  const conMonto = cobra && a.resultado !== 'POR_COTIZAR'
  return {
    causaAveria: a.causa,
    resultadoAveria: cobra ? a.resultado : null,
    costoReparacion: conMonto ? comoNumero(a.monto) : null,
    monedaReparacion: conMonto ? a.moneda : null,
  }
}

/** Arreglarlo cuesta más que el equipo (solo se compara en la misma moneda) */
export const reparacionCara = (a: AveriaEditada, firmado: PrecioFirmado | null) =>
  a.resultado === 'REPARAR' &&
  !!firmado &&
  firmado.moneda === a.moneda &&
  (comoNumero(a.monto) ?? 0) > firmado.monto

/** El monto que aún no se sabe: hasta ponerlo, el acta no se firma */
export const faltaElMonto = (a: Pick<DetalleActa, 'resultadoAveria'>) =>
  a.resultadoAveria === 'POR_COTIZAR'

export const CAUSAS: Record<CausaAveria, string> = {
  FALLA_EQUIPO: 'Falla del equipo',
  ERROR_USUARIO: 'Daño del usuario',
}

/** Qué se paga por la avería, dicho a la persona del acta o a TI; null si no volvió por avería */
export function pagoPorAveria(
  a: DatosDeAveria & Pick<DetalleActa, 'motivoDevolucion'>,
  esLaPersona: boolean,
): { titulo: string; monto: string; nota: string } | null {
  if (a.motivoDevolucion !== 'AVERIA' || !a.causaAveria) return null
  const paga = esLaPersona ? 'Pagas' : 'Paga'
  if (a.causaAveria === 'FALLA_EQUIPO') {
    return {
      titulo: paga,
      monto: 'Nada',
      nota: esLaPersona
        ? 'El equipo falló solo: no tienes que pagar nada.'
        : 'El equipo falló solo: la persona no paga nada.',
    }
  }
  const resultado = resultadoDe(a)
  if (resultado === 'POR_COTIZAR' || a.costoReparacion == null) {
    return {
      titulo: `${paga} por el daño`,
      monto: 'Por confirmar',
      nota: esLaPersona
        ? 'TI aún no tiene el monto. Podrás firmar cuando lo complete.'
        : 'La persona no puede firmar hasta que pongas el monto.',
    }
  }
  const monto = dinero(a.costoReparacion, a.monedaReparacion)
  return resultado === 'REPONER'
    ? {
        titulo: `${paga} por el equipo`,
        monto,
        nota: 'El daño no tiene arreglo, por eso se paga el equipo.',
      }
    : {
        titulo: `${paga} por la reparación`,
        monto,
        nota: 'Es lo que cuesta arreglar el daño, no el precio del equipo.',
      }
}
