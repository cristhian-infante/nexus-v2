/** dd/mm/aaaa de una fecha ISO (sin cambiar de día por la zona horaria) */
export function fecha(iso: string | null | undefined): string {
  if (!iso) {
    return '—'
  }
  const [a, m, d] = iso.slice(0, 10).split('-')
  return `${d}/${m}/${a}`
}

/** dd/mm/aaaa hh:mm de una fecha y hora ISO */
export function fechaHora(iso: string | null | undefined): string {
  return iso ? `${fecha(iso)} ${iso.slice(11, 16)}` : '—'
}
