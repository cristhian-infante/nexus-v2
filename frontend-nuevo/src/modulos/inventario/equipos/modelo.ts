import { fecha } from '@/nucleo/formato'

/** Tipos de la API de equipos (EquipoDtos y EquipoConsultas del backend) que usa la nueva versión. */

export const API_EQUIPOS = '/api/inventario/equipos'

export type EstadoEquipo =
  | 'DISPONIBLE'
  | 'ASIGNADO'
  | 'RESERVADO'
  | 'INOPERATIVO'
  | 'EN_MANTENIMIENTO'
  | 'EN_REPARACION'
  | 'INACTIVO'

export interface Referencia {
  id: number
  nombre: string
}

export interface FilaEquipo {
  id: number
  etiqueta: string
  numeroSerie: string | null
  estado: EstadoEquipo
  tipoActivo: string | null
  fabricante: string | null
  modelo: string | null
  empresa: string | null
  sede: string | null
  asignadoA: string | null
  asignadoDni: string | null
  asignadoDesde: string | null
  asignacionId: number | null
  /** Por su compra (alquiler) o porque su empresa no pertenece al holding */
  alquilado: boolean
  /** Tiene un caso de garantía abierto (está con el proveedor) */
  enGarantia: boolean
  /** Por qué está en su estado (el último cambio a ese estado) */
  motivoEstado: { motivo: string | null; por: string | null; desde: string | null } | null
  /** La reserva abierta: para quién y hasta cuándo */
  reserva: {
    persona: string | null
    paraQue: string
    hasta: string | null
    vencida: boolean
  } | null
  /** El lugar dentro de la sede (equipos fijos: impresoras, PCs…) */
  ubicacion: string | null
  fijo: boolean
}

/** Cuántos equipos hay por opción de cada filtro, con la búsqueda y los demás filtros (GET /facetas) */
export interface FacetasEquipo {
  tipos: Record<string, number>
  fabricantes: Record<string, number>
  modelos: Record<string, number>
  empresas: Record<string, number>
  sedes: Record<string, number>
  estados: Record<string, number>
  modalidades: Record<string, number>
}

/** Los catálogos de los filtros (GET /opciones; incluye catálogos inactivos) */
export interface OpcionesEquipo {
  tiposActivo: Referencia[]
  fabricantes: Referencia[]
  modelos: Referencia[]
  empresas: Referencia[]
  sedes: Referencia[]
}

/** Lo que la vista rápida muestra del detalle (GET /{etiqueta}; el detalle completo llega con la ficha) */
export interface DetalleEquipo {
  id: number
  etiqueta: string
  estado: EstadoEquipo
  /** A qué estados puede pasar a mano */
  estadosSiguientes: EstadoEquipo[]
  tipoActivo: Referencia | null
  fabricante: Referencia | null
  modelo: Referencia | null
  empresa: Referencia | null
  sede: Referencia | null
  alquilado: boolean
  enGarantia: boolean
  categoriaActivo: string | null
  numeroSerie: string | null
  nombrePc: string | null
  ip: string | null
  ultimoMantenimiento: string | null
  especificaciones: {
    cpu: string | null
    ramGb: number | null
    discoDuroGb: number | null
    tipoDiscoDuro: string | null
    ssdGb: number | null
  } | null
  asignacionActual: { id: number; persona: string | null; dni: string | null; desde: string } | null
  imagen: { fuente: 'EQUIPO' | 'MODELO'; url: string } | null
  /** Para quién está reservado (null si no lo está) */
  reserva: ReservaDelEquipo | null
  /** Del más reciente al más antiguo */
  historialDeEstados: {
    estadoNuevo: string
    motivo: string | null
    fecha: string
    usuario: string | null
  }[]
}

export interface ReservaDelEquipo {
  id: number
  persona: { id: number; nombre: string | null; documento: string | null; cargo: string | null }
  paraQue: string
  paraQueTexto: string
  detalle: string | null
  hasta: string | null
  reservadoPor: string | null
  reservadoEn: string
  vencida: boolean
}

/** Para qué se reserva (Reservas.PARA_QUE del backend; la venta la pone el proceso de venta) */
export const PARA_QUE = [
  { valor: 'INGRESO', texto: 'Ingreso de personal' },
  { valor: 'REEMPLAZO', texto: 'Reemplazo de equipo' },
  { valor: 'PRESTAMO', texto: 'Préstamo' },
  { valor: 'VENTA', texto: 'Venta al colaborador' },
  { valor: 'OTRO', texto: 'Otro' },
]

/** Nombre y colores de cada estado (los mismos de la versión actual) */
export const ESTADOS: Record<EstadoEquipo, { nombre: string; punto: string }> = {
  DISPONIBLE: { nombre: 'Disponible', punto: 'bg-emerald-500' },
  ASIGNADO: { nombre: 'Asignado', punto: 'bg-sky-500' },
  RESERVADO: { nombre: 'Reservado', punto: 'bg-violet-500' },
  INOPERATIVO: { nombre: 'Inoperativo', punto: 'bg-red-600' },
  EN_MANTENIMIENTO: { nombre: 'En mantenimiento', punto: 'bg-amber-500' },
  EN_REPARACION: { nombre: 'En reparación', punto: 'bg-orange-600' },
  INACTIVO: { nombre: 'Inactivo', punto: 'bg-zinc-400' },
}

/** Los estados que piden motivo al cambiar (EstadoEquipo.PIDEN_MOTIVO del backend) */
export const PIDEN_MOTIVO: EstadoEquipo[] = [
  'RESERVADO',
  'INOPERATIVO',
  'INACTIVO',
  'EN_MANTENIMIENTO',
  'EN_REPARACION',
]

export const OPCIONES_MODALIDAD = [
  { valor: 'COMPRA', etiqueta: 'Compra' },
  { valor: 'ALQUILER', etiqueta: 'Alquiler' },
  { valor: 'SIN_REGISTRO', etiqueta: 'Sin registro de compra' },
]

/** "Laptop · Lenovo ThinkPad E14" */
export const descripcion = (e: {
  tipoActivo: string | null
  fabricante: string | null
  modelo: string | null
}) => [e.fabricante, e.modelo].filter(Boolean).join(' ') || e.tipoActivo || '—'

/** "Pantalla rota · por L. Ramírez · 12/11/2026" */
export const textoMotivo = (
  m: { motivo: string | null; por: string | null; desde: string | null } | null,
) =>
  m && (m.motivo || m.por)
    ? [m.motivo, m.por && `por ${m.por}`, m.desde && fecha(m.desde)].filter(Boolean).join(' · ')
    : null
