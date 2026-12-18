/** Ayudas de los formularios: fechas para los inputs, la parte JSON de un envío multipart */

/** "2026-10-23T09:30" (datetime-local) con la hora del navegador */
export function ahoraLocal(): string {
  const d = new Date()
  d.setMinutes(d.getMinutes() - d.getTimezoneOffset())
  return d.toISOString().slice(0, 16)
}

/** "2026-10-23" (date) con la fecha del navegador */
export const hoyLocal = () => ahoraLocal().slice(0, 10)

/** Una parte JSON dentro de un envío multipart (lo que espera la API en "datos") */
export const parteJson = (valor: unknown) =>
  new Blob([JSON.stringify(valor)], { type: 'application/json' })
