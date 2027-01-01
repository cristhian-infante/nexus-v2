/** Las partes del video y en qué segundo empieza cada una: se cambian junto con tutorial.mp4 */
export const CAPITULOS = [
  { titulo: 'Bienvenida', inicio: 0 },
  { titulo: 'Cómo ingresar', inicio: 6.3 },
  { titulo: 'Tu Inicio', inicio: 19.4 },
  { titulo: 'Reportar un problema', inicio: 44.4 },
  { titulo: 'Seguir tu ticket', inicio: 73.3 },
  { titulo: 'Pedir algo nuevo', inicio: 94.9 },
  { titulo: 'Firmar un acta', inicio: 125.7 },
  { titulo: 'Tus equipos', inicio: 157.7 },
  { titulo: 'Avisos y perfil', inicio: 169.9 },
  { titulo: 'Buscar', inicio: 200.5 },
  { titulo: 'En tu celular', inicio: 206.7 },
  { titulo: 'Para terminar', inicio: 220.1 },
]

/** Donde empieza el video para quien todavía no ingresa */
export const COMO_INGRESAR = CAPITULOS[1].inicio

/** En segundos */
export const DURACION = 228

/** 83 → "1:23" */
export const minutos = (segundos: number) =>
  `${Math.floor(segundos / 60)}:${String(Math.floor(segundos % 60)).padStart(2, '0')}`
