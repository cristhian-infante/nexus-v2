/** La venta de un equipo (la misma lógica de la versión actual y del servidor): cuotas por planilla y el precio en letras */

const MESES = [
  'Enero',
  'Febrero',
  'Marzo',
  'Abril',
  'Mayo',
  'Junio',
  'Julio',
  'Agosto',
  'Setiembre',
  'Octubre',
  'Noviembre',
  'Diciembre',
]

/** Máximo de cuotas por planilla (formato OSFC-TI-FT-06) */
export const MAX_CUOTAS = 24

/** Día en que cierra la planilla: desde ese día la primera cuota pasa al mes siguiente */
export const CIERRE_PLANILLA = 22

export type Modalidad = 'PLANILLA' | 'ABONO'
export type Moneda = 'USD' | 'PEN'

export const aMes = (anio: number, mes: number): string =>
  `${anio}-${String(mes + 1).padStart(2, '0')}`

/** "2026-11" → "Noviembre 2026" */
export function nombreMes(mesAnio: string): string {
  const [anio, mes] = mesAnio.split('-').map(Number)
  return `${MESES[mes - 1]} ${anio}`
}

/** Mes de la primera cuota si no se elige otro: antes del 22, el mes en curso; desde el 22, el siguiente (como el servidor). */
export function inicioAutomatico(hoy = new Date()): string {
  const fecha = new Date(
    hoy.getFullYear(),
    hoy.getMonth() + (hoy.getDate() >= CIERRE_PLANILLA ? 1 : 0),
    1,
  )
  return aMes(fecha.getFullYear(), fecha.getMonth())
}

/**
 * Cuotas iguales desde el mes de inicio, con el ajuste del redondeo en la última (como el servidor y
 * v1): 1000 en 3 → 333.33, 333.33, 333.34.
 */
export function cronograma(
  precio: number,
  cuotas: number,
  mesInicio: string,
): { item: number; periodo: string; monto: number }[] {
  const n = Math.max(1, Math.min(MAX_CUOTAS, Math.trunc(cuotas) || 1))
  const centavos = Math.round(precio * 100)
  const base = Math.floor(centavos / n)
  const [anio, mes] = mesInicio.split('-').map(Number)

  return Array.from({ length: n }, (_, i) => {
    const fecha = new Date(anio, mes - 1 + i, 1)
    return {
      item: i + 1,
      periodo: `${MESES[fecha.getMonth()]} ${fecha.getFullYear()}`,
      monto: (i === n - 1 ? centavos - base * (n - 1) : base) / 100,
    }
  })
}

const UNIDADES = [
  '',
  'uno',
  'dos',
  'tres',
  'cuatro',
  'cinco',
  'seis',
  'siete',
  'ocho',
  'nueve',
  'diez',
  'once',
  'doce',
  'trece',
  'catorce',
  'quince',
  'dieciséis',
  'diecisiete',
  'dieciocho',
  'diecinueve',
  'veinte',
  'veintiuno',
  'veintidós',
  'veintitrés',
  'veinticuatro',
  'veinticinco',
  'veintiséis',
  'veintisiete',
  'veintiocho',
  'veintinueve',
]
const DECENAS = [
  '',
  '',
  '',
  'treinta',
  'cuarenta',
  'cincuenta',
  'sesenta',
  'setenta',
  'ochenta',
  'noventa',
]
const CENTENAS = [
  '',
  'ciento',
  'doscientos',
  'trescientos',
  'cuatrocientos',
  'quinientos',
  'seiscientos',
  'setecientos',
  'ochocientos',
  'novecientos',
]

function letras(n: number): string {
  const menor100 = (x: number) =>
    x < 30 ? UNIDADES[x] : DECENAS[Math.floor(x / 10)] + (x % 10 ? ' y ' + UNIDADES[x % 10] : '')
  const menor1000 = (x: number) =>
    x === 100
      ? 'cien'
      : [CENTENAS[Math.floor(x / 100)], x % 100 ? menor100(x % 100) : ''].filter(Boolean).join(' ')
  const apocope = (s: string) => s.replace(/veintiuno$/, 'veintiún').replace(/uno$/, 'un')
  if (n === 0) {
    return 'cero'
  }
  const millones = Math.floor(n / 1e6)
  const miles = Math.floor((n % 1e6) / 1000)
  const resto = n % 1000

  return [
    millones ? (millones === 1 ? 'un millón' : apocope(menor1000(millones)) + ' millones') : '',
    miles ? (miles === 1 ? 'mil' : apocope(menor1000(miles)) + ' mil') : '',
    resto ? menor1000(resto) : '',
  ]
    .filter(Boolean)
    .join(' ')
}

/** "S/ 1,250.50 (Mil doscientos cincuenta con 50/100 soles)": como lo escribe el formato */
export function precioEnTexto(monto: number, moneda: Moneda): string {
  const centavos = Math.round(monto * 100)
  const entero = Math.floor(centavos / 100)
  const texto = letras(entero)
  const cifra = (centavos / 100).toLocaleString('en-US', {
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  })

  return `${moneda === 'USD' ? 'US$' : 'S/'} ${cifra} (${texto.charAt(0).toUpperCase() + texto.slice(1)} con ${String(centavos % 100).padStart(2, '0')}/100 ${moneda === 'USD' ? 'dólares' : 'soles'})`
}
