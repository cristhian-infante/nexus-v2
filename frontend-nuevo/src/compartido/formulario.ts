/** Ayudas de los formularios: fechas para los inputs, la parte JSON de un envío multipart y el estilo del select */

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

export const claseSelect =
  'h-9 w-full rounded-md border bg-background px-2 text-sm outline-none focus-visible:ring-2 focus-visible:ring-ring/50 aria-invalid:border-destructive'
