import { useState } from 'react'
import { api, ErrorApi } from '@/nucleo/api'
import { API_CARGA, type Progreso } from './modelo'

/** crypto.randomUUID solo existe con https o localhost, y el sistema también se abre por http en la red */
function nuevoSeguimiento(): string {
  const b = crypto.getRandomValues(new Uint8Array(16))
  b[6] = (b[6] & 0x0f) | 0x40
  b[8] = (b[8] & 0x3f) | 0x80
  const h = Array.from(b, (n) => n.toString(16).padStart(2, '0')).join('')
  return `${h.slice(0, 8)}-${h.slice(8, 12)}-${h.slice(12, 16)}-${h.slice(16, 20)}-${h.slice(20)}`
}

/** Subir archivos para revisarlos o cargarlos, preguntando mientras tanto por dónde va */
export function useSubir() {
  const [trabajo, setTrabajo] = useState<'revisar' | 'cargar' | null>(null)
  const [progreso, setProgreso] = useState<Progreso | null>(null)
  const [error, setError] = useState<string | null>(null)

  const subir = async <T>(
    que: 'revisar' | 'cargar',
    ruta: string,
    archivos: Record<string, File | null | undefined>,
    seSigue = true,
  ): Promise<T | null> => {
    const envio = new FormData()
    for (const [campo, archivo] of Object.entries(archivos)) {
      if (archivo) envio.append(campo, archivo, archivo.name)
    }
    const seguimiento = nuevoSeguimiento()
    setTrabajo(que)
    setProgreso(null)
    setError(null)
    let termino = false
    const seguir = async () => {
      while (!termino) {
        await new Promise((listo) => setTimeout(listo, 700))
        const avance = await api
          .get<Progreso | undefined>(`${API_CARGA}/progreso/${seguimiento}`)
          .catch(() => undefined)
        if (!termino && avance) setProgreso(avance)
      }
    }
    if (seSigue) void seguir()
    try {
      return await api.post<T>(seSigue ? `${ruta}?progreso=${seguimiento}` : ruta, envio)
    } catch (e) {
      const fallo = ErrorApi.desde(e)
      setError(Object.values(fallo.errores)[0] ?? fallo.message)
      return null
    } finally {
      termino = true
      setTrabajo(null)
      setProgreso(null)
    }
  }
  return { trabajo, progreso, error, setError, subir }
}
