import { api } from '@/nucleo/api'
import type { Pagina } from '@/nucleo/pagina'
import { API_EQUIPOS, type FilaEquipo } from './modelo'

const parejo = (texto: string | null) => (texto ?? '').trim().toUpperCase()

/**
 * Lo que puede decir un código leído. Algunas marcas agregan un prefijo a la serie: "S" (Apple y otras) o "1S" con el
 * tipo de máquina delante de los 8 de la serie (Lenovo).
 */
export function codigosPosibles(leido: string): string[] {
  const texto = parejo(leido)
  const codigos = [texto]
  if (/^1S[A-Z0-9]{16,}$/.test(texto)) {
    codigos.push(texto.slice(-8))
  } else if (/^S[A-Z0-9]{7,}$/.test(texto)) {
    codigos.push(texto.slice(1))
  }
  return codigos.filter(Boolean)
}

/** La etiqueta del equipo con ese código (su etiqueta, su serie o cualquiera de sus IMEI) o null si no hay ninguno */
export async function buscarPorCodigo(leido: string): Promise<string | null> {
  for (const codigo of codigosPosibles(leido)) {
    const { datos, total } = await api.get<Pagina<FilaEquipo>>(API_EQUIPOS, { busqueda: codigo })
    const equipo =
      datos.find((e) => parejo(e.etiqueta) === codigo) ??
      datos.find((e) => parejo(e.numeroSerie) === codigo) ??
      // El segundo IMEI se busca pero no viene en la lista: con 15 dígitos y un solo resultado, es ese
      (/^\d{15}$/.test(codigo) && total === 1 ? datos[0] : undefined)
    if (equipo) return equipo.etiqueta
  }
  return null
}
