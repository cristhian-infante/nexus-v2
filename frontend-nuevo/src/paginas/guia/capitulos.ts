/** Las partes del video y en qué segundo empieza cada una: se cambian junto con tutorial.mp4 */
export const CAPITULOS = [
  { titulo: 'Bienvenida', inicio: 0 },
  { titulo: 'Cómo ingresar', inicio: 6.4 },
  { titulo: 'Tu Inicio', inicio: 18.6 },
  { titulo: 'Reportar un problema', inicio: 43.6 },
  { titulo: 'Seguir tu ticket', inicio: 103.7 },
  { titulo: 'Pedir algo nuevo', inicio: 125.3 },
  { titulo: 'Firmar un acta', inicio: 156 },
  { titulo: 'Tus equipos', inicio: 187.3 },
  { titulo: 'Avisos y perfil', inicio: 199.5 },
  { titulo: 'Buscar', inicio: 230 },
  { titulo: 'En tu celular', inicio: 236.2 },
  { titulo: 'Para terminar', inicio: 249.6 },
]

/** Donde empieza el video para quien todavía no ingresa */
export const COMO_INGRESAR = CAPITULOS[1].inicio

/** En segundos */
export const DURACION = 258

/** 83 → "1:23" */
export const minutos = (segundos: number) =>
  `${Math.floor(segundos / 60)}:${String(Math.floor(segundos % 60)).padStart(2, '0')}`
