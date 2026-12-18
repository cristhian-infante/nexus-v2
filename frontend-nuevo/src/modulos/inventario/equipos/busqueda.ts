/**
 * El estado de la lista de equipos vive en la URL (docs/guia-nueva-version.md § 1.2): al volver, recargar o compartir
 * el enlace se ve lo mismo. Los filtros múltiples van separados por coma (?estado=ASIGNADO,DISPONIBLE).
 */
export interface BusquedaEquipos {
  q?: string
  pagina?: number
  /** Columna, con "-" adelante si es descendente (-etiqueta) */
  orden?: string
  tipo?: string
  fabricante?: string
  modelo?: string
  empresa?: string
  sede?: string
  estado?: string
  modalidad?: string
}

export const FILTROS = [
  'tipo',
  'fabricante',
  'modelo',
  'empresa',
  'sede',
  'estado',
  'modalidad',
] as const
export type Filtro = (typeof FILTROS)[number]

const COLUMNAS = ['etiqueta', 'descripcion', 'asignado', 'ubicacion', 'estado']

const texto = (valor: unknown) =>
  typeof valor === 'string' && valor.trim() ? valor.trim() : undefined

export function validarBusqueda(search: Record<string, unknown>): BusquedaEquipos {
  const pagina = Number(search.pagina)
  const orden = texto(search.orden)
  const resultado: BusquedaEquipos = {
    q: texto(search.q),
    pagina: Number.isInteger(pagina) && pagina > 1 ? pagina : undefined,
    orden: orden && COLUMNAS.includes(orden.replace(/^-/, '')) ? orden : undefined,
  }
  for (const filtro of FILTROS) {
    resultado[filtro] = texto(search[filtro])
  }
  return resultado
}

/** Los valores elegidos de un filtro */
export const elegidos = (valor: string | undefined): string[] =>
  valor ? valor.split(',').filter(Boolean) : []

/** Lo que la búsqueda le pide a la API (listado, facetas y Excel) */
export function parametrosApi(busqueda: BusquedaEquipos): Record<string, string | undefined> {
  return {
    busqueda: busqueda.q,
    tipoActivoId: busqueda.tipo,
    fabricanteId: busqueda.fabricante,
    modeloId: busqueda.modelo,
    empresaId: busqueda.empresa,
    sedeId: busqueda.sede,
    estado: busqueda.estado,
    modalidad: busqueda.modalidad,
  }
}

export const hayFiltros = (busqueda: BusquedaEquipos) => FILTROS.some((f) => !!busqueda[f])
