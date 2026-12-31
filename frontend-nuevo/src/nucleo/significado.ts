import { nombreApp } from './marca'

/** Lo que dice cada letra de ORVEX. `antes` es lo que la palabra lleva delante de su letra (cone·X·ión) */
export const SIGNIFICADO = [
  { antes: '', letra: 'O', despues: 'rden', frase: 'Cada equipo, línea y licencia en su sitio.' },
  {
    antes: '',
    letra: 'R',
    despues: 'egistro',
    frase: 'Todo queda anotado: quién, cuándo y por qué.',
  },
  {
    antes: '',
    letra: 'V',
    despues: 'erificación',
    frase: 'Las entregas se firman y las solicitudes se aprueban.',
  },
  { antes: '', letra: 'E', despues: 'videncia', frase: 'Actas, fotos e informes a la mano.' },
  { antes: 'cone', letra: 'X', despues: 'ión', frase: 'Personas, áreas y TI en el mismo lugar.' },
] as const

/** El nombre lo da el backend: si deja de ser ORVEX, sus letras ya no dicen nada y no se muestran */
export const conSignificado = () =>
  nombreApp().toUpperCase() === SIGNIFICADO.map((s) => s.letra).join('')
