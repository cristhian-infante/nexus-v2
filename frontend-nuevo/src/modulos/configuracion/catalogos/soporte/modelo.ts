/**
 * Los catálogos de Soporte y Solicitudes: categorías con sus módulos y aplicaciones, reparto, tiempos, acceso remoto
 * (CatalogoSoporteController) y lo que se puede pedir (OpcionSolicitudController).
 */
export const API_SOPORTE = '/api/soporte/catalogos'
export const API_OPCIONES = `${API_SOPORTE}/opciones-solicitud`
export const PUEDE_CATALOGOS_SOPORTE = 'soporte.catalogos.gestionar'
export const PUEDE_RESPONSABLES = 'soporte.solicitudes.configurar'

export interface Valor {
  value: string
  label: string
}

export interface Categoria {
  id: number
  nombre: string
  descripcion: string | null
  grupo: string
  pregunta: string | null
  prioridadDefecto: string
  icono: string
  orden: number
  estado: boolean
  ticketsCount: number
}

export interface Responsable {
  id: number
  nombre: string
}

/** Un módulo de SIGA o una aplicación (esta trae además descripción, plataforma y orden) */
export interface Parte {
  id: number
  nombre: string
  estado: boolean
  ticketsCount: number
  responsables: Responsable[]
  descripcion?: string | null
  plataforma?: string
  orden?: number
}

export interface Zona {
  id: number
  nombre: string
  sedesCount: number
}

export interface SedeZona {
  id: number
  nombre: string
  zonaId: number | null
}

export interface Tecnico {
  id: number
  nombre: string
  email: string
  /** Sin perfil todavía: el reparto automático no lo considera */
  configurado: boolean
  disponible: boolean
  /** Vacías: cubre todas */
  zonas: number[]
  categorias: number[]
  carga: number
}

export interface Tiempo {
  prioridad: string
  etiqueta: string
  horasRespuesta: number | null
  horasResolucion: number | null
}

export interface Programa {
  id: number
  nombre: string
  orden: number
  estado: boolean
  equiposCount: number
  icono: string | null
}

export interface CatalogosDeSoporte {
  categorias: Categoria[]
  modulos: Parte[]
  aplicaciones: Parte[]
  zonas: Zona[]
  sedes: SedeZona[]
  tecnicos: Tecnico[]
  slas: Tiempo[]
  herramientas: Programa[]
  opciones: {
    grupos: Valor[]
    preguntas: Valor[]
    prioridades: Valor[]
    iconos: string[]
    plataformas: Valor[]
  }
}

export interface OpcionDePedido {
  id: number
  tipo: string
  nombre: string
  orden: number
  activo: boolean
  usos: number
  /** Viene desde el inicio: se desactiva, no se elimina */
  deSiempre: boolean
}

// ── Orden ──

/** Mueve uno y numera la lista desde 1; devuelve solo los que cambian de número, que son los que hay que guardar */
export function alMover<T extends { orden: number }>(
  lista: T[],
  desde: number,
  paso: 1 | -1,
): { fila: T; orden: number }[] {
  const hasta = desde + paso
  if (hasta < 0 || hasta >= lista.length) return []
  const nueva = [...lista]
  ;[nueva[desde], nueva[hasta]] = [nueva[hasta], nueva[desde]]
  return nueva
    .map((fila, i) => ({ fila, orden: i + 1 }))
    .filter(({ fila, orden }) => fila.orden !== orden)
}

// ── Reparto (las mismas reglas que AsignacionAutomatica en el servidor) ──

export const recibe = (t: Tecnico) => t.configurado && t.disponible

const cubre = (t: Tecnico, zonaId: number | null) =>
  t.zonas.length === 0 || (zonaId !== null && t.zonas.includes(zonaId))

const menosCargado = (a: Tecnico, b: Tecnico) => a.carga - b.carga || a.id - b.id

/** A quienes tienen un módulo o una app les llega aunque aún no estén en el reparto, si no se pusieron como no disponibles */
const recibenDirecto = (parte: Parte | undefined, tecnicos: Tecnico[]) =>
  tecnicos.filter(
    (t) => parte?.responsables.some((r) => r.id === t.id) && (!t.configurado || t.disponible),
  )

export interface Destino {
  tecnico: Tecnico | null
  /** Le llega por ser responsable del módulo o de la app, sin mirar el reparto */
  directo: boolean
  atienden: Tecnico[]
  cubren: Tecnico[]
}

export function aQuienLeLlega(
  tecnicos: Tecnico[],
  categoriaId: number,
  zonaId: number | null,
  parte?: Parte,
): Destino {
  const directos = recibenDirecto(parte, tecnicos).sort(menosCargado)
  const atienden = tecnicos.filter((t) => recibe(t) && t.categorias.includes(categoriaId))
  const cubren = atienden.filter((t) => cubre(t, zonaId)).sort(menosCargado)
  return {
    tecnico: directos[0] ?? cubren[0] ?? null,
    directo: directos.length > 0,
    atienden,
    cubren,
  }
}

/** Las partes por las que pregunta una categoría */
export const partesDe = (d: CatalogosDeSoporte, pregunta: string | null): Parte[] | null =>
  pregunta === 'modulo_siga' ? d.modulos : pregunta === 'aplicacion' ? d.aplicaciones : null

/**
 * Categorías activas cuyos tickets se quedan sin asignar. Las aplicaciones pueden repartirse solas si cada una tiene
 * responsable; SIGA no, porque también se reporta "actualización", que no es de ningún módulo.
 */
export function sinQuienReciba(d: CatalogosDeSoporte): Categoria[] {
  return d.categorias.filter((c) => {
    if (!c.estado || d.tecnicos.some((t) => recibe(t) && t.categorias.includes(c.id))) return false
    const apps = c.pregunta === 'aplicacion' ? d.aplicaciones.filter((a) => a.estado) : []
    return !apps.length || apps.some((a) => !recibenDirecto(a, d.tecnicos).length)
  })
}

/** Sedes que no cubre ningún técnico que reciba tickets; vacío si nadie recibe (de eso ya se avisa aparte) */
export function sedesSinCubrir(d: CatalogosDeSoporte): SedeZona[] {
  const activos = d.tecnicos.filter((t) => recibe(t) && t.categorias.length > 0)
  return activos.length ? d.sedes.filter((s) => !activos.some((t) => cubre(t, s.zonaId))) : []
}

export const enLista = (nombres: string[], y = 'y') =>
  nombres.length < 2
    ? nombres.join('')
    : `${nombres.slice(0, -1).join(', ')} ${y} ${nombres[nombres.length - 1]}`

// ── Tiempos ──

/** "hoy a las 14:00", si llega hoy a las 10:00 */
export function cuandoVence(horas: number): string {
  const total = 10 + horas
  const dias = Math.floor(total / 24)
  const hora = `${String(total % 24).padStart(2, '0')}:00`
  return `${dias === 0 ? 'hoy' : dias === 1 ? 'mañana' : `en ${dias} días`} a las ${hora}`
}

export function errorDeTiempo(respuesta: number, solucion: number): string | null {
  if (!Number.isInteger(respuesta) || !Number.isInteger(solucion) || respuesta < 1 || solucion < 1)
    return 'Pon horas enteras, desde 1.'
  if (respuesta > 720) return 'La primera respuesta admite hasta 720 horas.'
  if (solucion > 2160) return 'La solución admite hasta 2160 horas.'
  return solucion < respuesta ? 'La solución no puede ser antes que la primera respuesta.' : null
}
