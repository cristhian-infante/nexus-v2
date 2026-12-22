import { urlApi } from '@/nucleo/api'

/**
 * El nombre del sistema que ve el usuario. Sale de APP_NOMBRE en el backend (GET /api/publico/marca) y se fija al
 * arrancar, antes de pintar nada: renombrar es solo cambiar esa variable y reiniciar. Los textos de las pantallas
 * usan nombreApp() en vez de escribir el nombre.
 */
/** Solo si el backend nunca respondió en este navegador: sin nombre propio, para no mostrar uno que no es */
const NOMBRE = 'El sistema'
const ESLOGAN =
  'Equipos, actas, mesa de ayuda y solicitudes de TI del grupo Oceano, en un solo lugar.'
let nombre = NOMBRE
let eslogan = ESLOGAN
let conocida = false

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

/** El último nombre que dio el backend: con él se muestra la pantalla de "se está actualizando" */
const RECORDADA = 'nexus.marca'

function marcaRecordada() {
  try {
    const guardada = localStorage.getItem(RECORDADA)
    if (guardada) fijarMarca(JSON.parse(guardada) as { nombre?: string; eslogan?: string })
  } catch {
    // Sin nada recordado se queda el nombre de siempre
  }
}

/** Pide el nombre al backend; si no responde, sigue con el último que se conoció (no impide entrar) */
export async function cargarMarca(): Promise<void> {
  marcaRecordada()
  try {
    const respuesta = await fetch(urlApi('/api/publico/marca'), { cache: 'no-store' })
    if (respuesta.ok) {
      const marca = (await respuesta.json()) as { nombre?: string; eslogan?: string }
      fijarMarca(marca)
      conocida = true
      localStorage.setItem(RECORDADA, JSON.stringify(marca))
    }
  } catch {
    // Sin backend se queda el nombre recordado
  }
}

/** Si al arrancar el backend no respondía, se le vuelve a pedir el nombre en cuanto responde */
export const asegurarMarca = () => (conocida ? Promise.resolve() : cargarMarca())
