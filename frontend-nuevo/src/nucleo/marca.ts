import { urlApi } from '@/nucleo/api'

/**
 * El nombre del sistema que ve el usuario. Sale de APP_NOMBRE en el backend (GET /api/publico/marca) y se fija al
 * arrancar, antes de pintar nada: renombrar es solo cambiar esa variable y reiniciar. Los textos de las pantallas
 * usan nombreApp() en vez de escribir el nombre.
 */
/** Solo si el backend nunca respondió en este navegador: sin nombre propio, para no mostrar uno que no es */
const NOMBRE = 'El sistema'
const ESLOGAN = 'Todo conectado. Todo respaldado.'
const DESCRIPCION =
  'Equipos, actas, solicitudes y ayuda de TI, con cada entrega firmada y cada cambio registrado.'
let nombre = NOMBRE
let eslogan = ESLOGAN
let descripcion = DESCRIPCION
let conocida = false

export const nombreApp = () => nombre
/** Las frases del ingreso: APP_ESLOGAN (el título) y APP_DESCRIPCION (lo que va debajo) */
export const esloganApp = () => eslogan
export const descripcionApp = () => descripcion

interface Marca {
  nombre?: string | null
  eslogan?: string | null
  descripcion?: string | null
}

export function fijarMarca(datos: Marca) {
  nombre = datos.nombre?.trim() || NOMBRE
  descripcion = datos.descripcion?.trim() || DESCRIPCION
  // Sin descripción es una respuesta de antes (recordada en el navegador): ahí el eslogan era la descripción
  eslogan = (datos.descripcion && datos.eslogan?.trim()) || ESLOGAN
  document.title = nombre
  document.querySelector('meta[name="description"]')?.setAttribute('content', descripcion)
  document.querySelector('meta[name="apple-mobile-web-app-title"]')?.setAttribute('content', nombre)
}

/** El último nombre que dio el backend: con él se muestra la pantalla de "se está actualizando" */
const RECORDADA = 'nexus.marca'

function marcaRecordada() {
  try {
    const guardada = localStorage.getItem(RECORDADA)
    if (guardada) fijarMarca(JSON.parse(guardada) as Marca)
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
      const marca = (await respuesta.json()) as Marca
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
