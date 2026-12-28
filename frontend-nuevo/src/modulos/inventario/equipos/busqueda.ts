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
  /** Con el panel de "Registrar equipos" abierto */
  registrar?: boolean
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
    registrar: search.registrar === true || search.registrar === 'true' || undefined,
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

/** Las pestañas de la ficha del equipo, en orden; la elegida va en la dirección (?pestana=historial) */
export const PESTANAS_FICHA = [
  { id: 'resumen', titulo: 'Resumen' },
  { id: 'software', titulo: 'Software y configuración' },
  { id: 'evidencias', titulo: 'Evidencias' },
  { id: 'compra', titulo: 'Compra y licencias' },
  { id: 'soporte', titulo: 'Soporte' },
  { id: 'historial', titulo: 'Historial' },
] as const

export type PestanaFicha = (typeof PESTANAS_FICHA)[number]['id']

export interface BusquedaFicha {
  pestana?: PestanaFicha
}

/** Una pestaña que no existe (un enlace viejo o mal escrito) abre el Resumen */
export function validarBusquedaFicha(search: Record<string, unknown>): BusquedaFicha {
  const pestana = PESTANAS_FICHA.find((p) => p.id === search.pestana)?.id
  return { pestana: pestana === 'resumen' ? undefined : pestana }
}
