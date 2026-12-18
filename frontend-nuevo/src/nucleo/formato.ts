/** dd/mm/aaaa de una fecha ISO (sin cambiar de día por la zona horaria) */
export function fecha(iso: string | null | undefined): string {
  if (!iso) {
    return '—'
  }
  const [a, m, d] = iso.slice(0, 10).split('-')
  return `${d}/${m}/${a}`
}
