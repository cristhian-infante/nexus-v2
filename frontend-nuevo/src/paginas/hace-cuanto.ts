import { fecha } from '@/nucleo/formato'

/** "ahora", "hace 5 min", "hace 3 h", "ayer" y luego la fecha */
export function haceCuanto(cuando: string, ahora = new Date()): string {
  const momento = new Date(cuando)
  const minutos = Math.floor((ahora.getTime() - momento.getTime()) / 60_000)
  if (minutos < 1) return 'ahora'
  if (minutos < 60) return `hace ${minutos} min`
  const dia = (d: Date) => new Date(d.getFullYear(), d.getMonth(), d.getDate()).getTime()
  const dias = Math.round((dia(ahora) - dia(momento)) / 86_400_000)
  if (dias === 0) return `hace ${Math.floor(minutos / 60)} h`
  return dias === 1 ? 'ayer' : fecha(cuando)
}
