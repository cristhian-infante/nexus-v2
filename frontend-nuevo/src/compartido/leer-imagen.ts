import { lectorNativo, lectorZxing } from './camara'

/** Lados máximos con que se busca: chica basta para un QR y es rápida; grande, para las barras finas de una caja */
const LADOS = [1600, 3200]

/**
 * El código (QR o de barras) que hay en una foto, o null si no se ve ninguno. Falla si el archivo no se puede abrir
 * como imagen.
 */
export async function leerImagen(archivo: Blob): Promise<string | null> {
  const imagen = await createImageBitmap(archivo)
  try {
    const nativo = await lectorNativo()
    const mayor = Math.max(imagen.width, imagen.height)
    for (const lado of mayor > LADOS[0] ? LADOS : [mayor]) {
      const escala = Math.min(1, lado / mayor)
      const lienzo = document.createElement('canvas')
      lienzo.width = Math.round(imagen.width * escala)
      lienzo.height = Math.round(imagen.height * escala)
      lienzo.getContext('2d')?.drawImage(imagen, 0, 0, lienzo.width, lienzo.height)

      const [visto] = (await nativo?.detect(lienzo).catch(() => [])) ?? []
      const texto = visto?.rawValue || (await conZxing(lienzo))
      if (texto) return texto
    }
    return null
  } finally {
    imagen.close()
  }
}

async function conZxing(lienzo: HTMLCanvasElement) {
  const lector = await lectorZxing()
  try {
    return (await lector.decodeFromImageUrl(lienzo.toDataURL('image/png'))).getText()
  } catch {
    // zxing avisa con un error que no encontró ningún código
    return null
  }
}
