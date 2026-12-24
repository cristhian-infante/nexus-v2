/** Las partes del video y en qué segundo empieza cada una: se cambian junto con tutorial.mp4 */
export const CAPITULOS = [
  { titulo: 'Bienvenida', inicio: 0 },
  { titulo: 'Cómo ingresar', inicio: 6.6 },
  { titulo: 'Tu Inicio', inicio: 19.5 },
  { titulo: 'Reportar un problema', inicio: 38.9 },
  { titulo: 'Seguir tu ticket', inicio: 70.8 },
  { titulo: 'Pedir algo nuevo', inicio: 94.2 },
  { titulo: 'Firmar un acta', inicio: 127.1 },
  { titulo: 'Tus equipos', inicio: 161 },
  { titulo: 'Avisos y perfil', inicio: 175 },
  { titulo: 'Buscar', inicio: 193.5 },
  { titulo: 'En tu celular', inicio: 200.4 },
  { titulo: 'Para terminar', inicio: 214.1 },
]

/** Donde empieza el video para quien todavía no ingresa */
export const COMO_INGRESAR = CAPITULOS[1].inicio

/** En segundos */
export const DURACION = 223

/** 83 → "1:23" */
export const minutos = (segundos: number) =>
  `${Math.floor(segundos / 60)}:${String(Math.floor(segundos % 60)).padStart(2, '0')}`
