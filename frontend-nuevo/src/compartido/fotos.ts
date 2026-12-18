/** Las fotos que se suben (evidencias, soporte): el servidor acepta hasta 10 MB y revisa que sea una imagen */
export const MAXIMO_MB = 8
const TIPOS = ['image/jpeg', 'image/png', 'image/webp', 'image/heic', 'image/heif']
export const ACEPTA = TIPOS.join(',')

/** Por qué no sirve el archivo, o null si sirve */
export function problemaDeFoto(archivo: File): string | null {
  if (archivo.type && !TIPOS.includes(archivo.type)) {
    return `${archivo.name}: debe ser una foto JPG, PNG, WEBP o HEIC.`
  }
  if (archivo.size > MAXIMO_MB * 1024 * 1024) {
    return `${archivo.name}: pesa más de ${MAXIMO_MB} MB.`
  }
  return null
}

/** Una foto elegida que aún no se sube, con su vista previa (revocar `vista` al quitarla) */
export interface FotoNueva {
  clave: string
  archivo: File
  vista: string
}

let contador = 0
export const fotoNueva = (archivo: File): FotoNueva => ({
  clave: `f${++contador}`,
  archivo,
  vista: URL.createObjectURL(archivo),
})
