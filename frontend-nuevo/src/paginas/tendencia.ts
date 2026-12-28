import { queryOptions } from '@tanstack/react-query'
import { api } from '@/nucleo/api'

/** Un día del reporte de soporte */
export interface Dia {
  fecha: string
  creados: number
  resueltos: number
}

interface Reporte {
  reporte: {
    kpis: { cumplimientoResolucion: number | null }
    serie: { agrupacion: 'dia' | 'semana'; puntos: Dia[] }
  }
}

const enDias = (dias: number) => {
  const d = new Date()
  d.setDate(d.getDate() + dias)
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`
}

/** Los tickets de los últimos 14 días, día por día, y cuántos se resolvieron en su plazo (el reporte de soporte) */
export const consultaTendencia = queryOptions({
  queryKey: ['tickets', 'tendencia'],
  queryFn: () =>
    api.get<Reporte>('/api/soporte/reportes', { desde: enDias(-13), hasta: enDias(0) }),
  staleTime: 5 * 60_000,
})

const sumar = (dias: Dia[], que: 'creados' | 'resueltos') => dias.reduce((n, d) => n + d[que], 0)

/** Cuántos había abiertos al terminar cada día: se parte de los de hoy y se deshace lo creado y lo resuelto después */
export function abiertosPorDia(dias: Dia[], hoy: number): number[] {
  const serie: number[] = []
  let abiertos = hoy
  for (const dia of [...dias].reverse()) {
    serie.unshift(Math.max(abiertos, 0))
    abiertos += dia.resueltos - dia.creados
  }
  return serie
}

export interface Cambio {
  sube: boolean | null
  texto: string
}

/** "+2 vs. ayer"; sin diferencia, "igual que ayer" */
export function cambio(ahora: number, antes: number, contra: 'ayer' | 'semana'): Cambio {
  const resta = ahora - antes
  if (!resta)
    return { sube: null, texto: contra === 'ayer' ? 'igual que ayer' : 'igual que la anterior' }
  return {
    sube: resta > 0,
    texto: `${resta > 0 ? '+' : '−'}${Math.abs(resta)} vs. ${contra === 'ayer' ? 'ayer' : 'semana ant.'}`,
  }
}

/** Los resueltos en los últimos 7 días y en los 7 anteriores */
export const resueltosPorSemana = (dias: Dia[]) => ({
  esta: sumar(dias.slice(-7), 'resueltos'),
  anterior: sumar(dias.slice(-14, -7), 'resueltos'),
})
