import { urlApi } from '@/nucleo/api'

/**
 * El nombre del sistema que ve el usuario. Sale de APP_NOMBRE en el backend (GET /api/publico/marca) y se fija al
 * arrancar, antes de pintar nada: renombrar es solo cambiar esa variable y reiniciar. Los textos de las pantallas
 * usan nombreApp() en vez de escribir el nombre.
 */
const NOMBRE = 'Nexus'
const ESLOGAN =
  'Equipos, actas, mesa de ayuda y solicitudes de TI del grupo Oceano, en un solo lugar.'
let nombre = NOMBRE
let eslogan = ESLOGAN

export const nombreApp = () => nombre

/** La frase que acompaña al nombre (APP_ESLOGAN) */
export const esloganApp = () => eslogan

export function fijarMarca(datos: { nombre?: string | null; eslogan?: string | null }) {
  nombre = datos.nombre?.trim() || NOMBRE
  eslogan = datos.eslogan?.trim() || ESLOGAN
  document.title = nombre
  document.querySelector('meta[name="description"]')?.setAttribute('content', eslogan)
  document.querySelector('meta[name="apple-mobile-web-app-title"]')?.setAttribute('content', nombre)
}

/** Pide el nombre al backend; si no responde, sigue con el de siempre (no impide entrar) */
export async function cargarMarca(): Promise<void> {
  try {
    const respuesta = await fetch(urlApi('/api/publico/marca'), { cache: 'no-store' })
    if (respuesta.ok) {
      fijarMarca((await respuesta.json()) as { nombre?: string; eslogan?: string })
    }
  } catch {
    // Sin backend se queda el nombre de siempre
  }
}
