import { TIPOS_DE_ENTREGA, type Moneda } from '@/modulos/inventario/calidad/modelo'

/** Lo que se capturó al asignar (GET /actas/{id}/datos-entrega y /sin-acta/{id}/para-generar) */
export interface DatosEntrega {
  fechaAsignacion: string
  fechaDevolucionEstimada: string | null
  tipoAsignacion: string | null
  precioReposicion: number | null
  monedaReposicion: string | null
  condicionEquipo: 'NUEVO' | 'USADO' | null
  accesorios: string | null
  nombrePc: string | null
  nombreUsuarioPc: string | null
  esComputo: boolean
}

/** Los mismos datos como se escriben en el formulario */
export interface EntregaEditada {
  tipo: string
  monto: string
  moneda: Moneda
  fechaAsignacion: string
  devolucion: string
  condicion: 'NUEVO' | 'USADO'
  accesorios: string
  nombrePc: string
  nombreUsuarioPc: string
}

export const entregaEditable = (d: DatosEntrega): EntregaEditada => ({
  tipo: TIPOS_DE_ENTREGA.some((t) => t.valor === d.tipoAsignacion)
    ? d.tipoAsignacion!
    : 'ASIGNACION_DIRECTA',
  monto: d.precioReposicion === null ? '' : String(d.precioReposicion),
  moneda: d.monedaReposicion === 'USD' ? 'USD' : 'PEN',
  fechaAsignacion: d.fechaAsignacion.slice(0, 16),
  devolucion: d.fechaDevolucionEstimada ?? '',
  condicion: d.condicionEquipo ?? 'USADO',
  accesorios: d.accesorios ?? '',
  nombrePc: d.nombrePc ?? '',
  nombreUsuarioPc: d.nombreUsuarioPc ?? '',
})

export const comoNumero = (monto: string) => (monto.trim() === '' ? null : Number(monto))

/** Como lo espera el servidor: lo que va en null queda como estaba */
export const cuerpoDeEntrega = (e: EntregaEditada, original: DatosEntrega) => ({
  tipoAsignacion: e.tipo,
  precioReposicion: comoNumero(e.monto),
  monedaReposicion: e.moneda,
  // Sin tocarla no se manda: el campo no muestra los segundos y los perdería
  fechaAsignacion:
    !e.fechaAsignacion || e.fechaAsignacion === original.fechaAsignacion.slice(0, 16)
      ? null
      : `${e.fechaAsignacion}:00`,
  fechaDevolucionEstimada: e.devolucion || null,
  condicionEquipo: e.condicion,
  accesoriosEntregados: e.accesorios.trim(),
  ...(original.esComputo
    ? { nombrePc: e.nombrePc.trim(), nombreUsuarioPc: e.nombreUsuarioPc.trim() }
    : {}),
})

/** El servidor no borra estos datos (vacío es "como estaba"): se avisa en vez de aparentar que se guardó */
export function noSePuedenVaciar(e: EntregaEditada, original: DatosEntrega) {
  const errores: Record<string, string> = {}
  if (!e.fechaAsignacion) errores.fechaAsignacion = 'Escribe la fecha y la hora.'
  if (original.precioReposicion !== null && e.monto.trim() === '') {
    errores.precioReposicion = 'El precio se puede cambiar, pero no dejar vacío.'
  }
  if (original.fechaDevolucionEstimada && !e.devolucion) {
    errores.fechaDevolucionEstimada = 'La fecha se puede cambiar, pero no quitar.'
  }
  return errores
}
