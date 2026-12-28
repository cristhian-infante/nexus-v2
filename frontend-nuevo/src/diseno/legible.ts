import { tituloConSiglas } from '@/modulos/operaciones/firmas-correo/firma'

/** "ASISTENTE DE INFRAESTRUCTURA TI" → "Asistente de Infraestructura TI". Lo que ya tiene minúsculas no se toca */
export function legible(texto: string): string {
  if (texto !== texto.toLocaleUpperCase('es')) return texto
  return tituloConSiglas(texto)
}
