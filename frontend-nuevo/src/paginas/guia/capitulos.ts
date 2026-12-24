/** Las partes del video y en qué segundo empieza cada una: se cambian junto con tutorial.mp4 */
export const CAPITULOS = [
  { titulo: 'Bienvenida', inicio: 0 },
  { titulo: 'Cómo ingresar', inicio: 6.6 },
  { titulo: 'Tu Inicio', inicio: 20.2 },
  { titulo: 'Reportar un problema', inicio: 48.6 },
  { titulo: 'Seguir tu ticket', inicio: 82.2 },
  { titulo: 'Pedir algo nuevo', inicio: 107.3 },
  { titulo: 'Firmar un acta', inicio: 141.7 },
  { titulo: 'Tus equipos', inicio: 179.7 },
  { titulo: 'Avisos y perfil', inicio: 194.9 },
  { titulo: 'Buscar', inicio: 216.2 },
  { titulo: 'En tu celular', inicio: 222.9 },
  { titulo: 'Para terminar', inicio: 237.2 },
]

/** Donde empieza el video para quien todavía no ingresa */
export const COMO_INGRESAR = CAPITULOS[1].inicio

/** En segundos */
export const DURACION = 247

/** 83 → "1:23" */
export const minutos = (segundos: number) =>
  `${Math.floor(segundos / 60)}:${String(Math.floor(segundos % 60)).padStart(2, '0')}`
