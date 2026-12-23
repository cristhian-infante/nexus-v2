/** Formatos: lo que dicen las actas, los informes y el Excel de vacaciones (FormatoController) */
export const API_FORMATOS = '/api/configuracion/formatos'
export const PUEDE_FORMATOS = 'configuracion.formatos.gestionar'

export interface ResumenDeFormato {
  clave: string
  grupo: string
  nombre: string
  codigo: string
  version: string
  excel: boolean
}

export interface TextoEditable {
  clave: string
  etiqueta: string
  texto: string
  corto: boolean
  datos: string[]
  obligatorios: string[]
}

export interface VersionPublicada {
  /** 0: la de origen */
  id: number
  version: string
  codigo: string
  aprobacion: string | null
  nota: string
  publicadoPor: string | null
  desde: string | null
}

export interface DetalleDeFormato extends Omit<ResumenDeFormato, 'grupo'> {
  grupo: string
  codigoObligatorio: boolean
  versionId: number
  aprobacion: string | null
  titulo: string
  logo: string | null
  logoImagen: string
  textos: TextoEditable[]
  versiones: VersionPublicada[]
}

/** Lo que se está escribiendo de un formato y aún no se publica */
export interface Borrador {
  codigo: string
  titulo: string
  logo: string | null
  logoImagen: string
  textos: Record<string, string>
}

export interface RevisionDeExcel {
  codigo: string | null
  version: string | null
  aprobacion: string | null
  completo: boolean
  lugares: { nombre: string; encontrado: boolean; ayuda: string }[]
  html: string | null
}

export interface BusquedaFormatos {
  f?: string
}

export const validarBusquedaFormatos = (b: Record<string, unknown>): BusquedaFormatos => ({
  f: typeof b.f === 'string' ? b.f : undefined,
})

export const borradorDe = (d: DetalleDeFormato): Borrador => ({
  codigo: d.codigo,
  titulo: d.titulo,
  logo: d.logo,
  logoImagen: d.logoImagen,
  textos: Object.fromEntries(d.textos.map((t) => [t.clave, t.texto])),
})

export const textosCambiados = (d: DetalleDeFormato, b: Borrador): string[] =>
  d.textos.filter((t) => b.textos[t.clave] !== t.texto).map((t) => t.clave)

export const hayCambios = (d: DetalleDeFormato, b: Borrador): boolean =>
  b.codigo !== d.codigo ||
  b.titulo !== d.titulo ||
  b.logo !== d.logo ||
  textosCambiados(d, b).length > 0

/** Por qué un texto no se puede publicar (lo mismo que revisa el servidor), para decirlo mientras se escribe */
export function errorDeTexto(texto: TextoEditable, valor: string): string | null {
  if (!valor.trim()) return 'No puede quedar vacío.'
  const usados = [...valor.matchAll(/\{([^{}]*)\}/g)].map((m) => m[1])
  const ajeno = usados.find((d) => !texto.datos.includes(d))
  if (ajeno !== undefined) return `{${ajeno}} no es un dato de este texto.`
  const falta = texto.obligatorios.find((d) => !usados.includes(d))
  return falta ? `Falta el dato {${falta}}: sin él el documento no queda completo.` : null
}

/** Lo que falta corregir antes de publicar: el campo y su motivo */
export function porCorregir(
  d: DetalleDeFormato,
  b: Borrador,
): { campo: string; motivo: string; clave?: string }[] {
  const lista: { campo: string; motivo: string; clave?: string }[] = []
  if (!b.titulo.trim()) lista.push({ campo: 'Título', motivo: 'No puede quedar vacío.' })
  if (d.codigoObligatorio && !b.codigo.trim())
    lista.push({ campo: 'Código', motivo: 'No puede quedar vacío.' })
  for (const t of d.textos) {
    const motivo = errorDeTexto(t, b.textos[t.clave])
    if (motivo) lista.push({ campo: t.etiqueta, motivo, clave: t.clave })
  }
  return lista
}

/** "03" → "04"; si no es un número, la escribe quien publica */
export function siguienteVersion(version: string): string {
  return /^\d+$/.test(version) ? String(Number(version) + 1).padStart(version.length, '0') : ''
}

/** Hoy en la hora local, como lo pide un campo de fecha */
export function hoy(): string {
  const d = new Date()
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`
}

const NOMBRES: Record<string, string> = {
  dni: 'N.º de DNI',
  ruc: 'RUC',
  condicion: 'nuevo o usado',
  serie: 'n.º de serie',
}

export const nombreDelDato = (dato: string) => NOMBRES[dato] ?? dato
