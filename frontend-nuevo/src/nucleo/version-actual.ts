/**
 * Enlaces a la versión actual (Angular) para lo que todavía no está en la nueva, p. ej., abrir un ticket. En local la
 * nueva corre en :4300 y la actual en :4200; desplegadas, comparten el dominio.
 */
export function urlVersionActual(ruta: string): string {
  const { protocol, hostname, port, origin } = window.location
  const base = port === '4300' ? `${protocol}//${hostname}:4200` : origin
  return `${base}${ruta}`
}
