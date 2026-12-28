import { mayusculasIniciales } from '@/modulos/operaciones/firmas-correo/firma'

/** Siglas de áreas, puestos, sedes y empresas que no se pasan a minúsculas */
const SIGLAS = new Set(
  'ABC AC CD CFO CS CSO DIB DYC FFWW FT HP OC OSF PCP PDP PHR PLX PPTT PT RRHH SST TAC TI'.split(
    ' ',
  ),
)

/** "ASISTENTE DE INFRAESTRUCTURA TI" → "Asistente de Infraestructura TI". Lo que ya tiene minúsculas no se toca */
export function legible(texto: string): string {
  if (texto !== texto.toLocaleUpperCase('es')) return texto
  const originales = texto.split(/(\s+)/)
  return mayusculasIniciales(texto)
    .split(/(\s+)/)
    .map((palabra, i) => {
      const original = originales[i]
      // "S.A.C." y "RR.HH." van como están; "ADM." no: solo tiene un punto al final
      const conPuntos = /\.\S/.test(original)
      return conPuntos || SIGLAS.has(original.replace(/[^\p{L}\p{N}]/gu, '')) ? original : palabra
    })
    .join('')
}
