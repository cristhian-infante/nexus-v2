/** Seguridad: roles (RolController), usuarios desde Microsoft (SincronizacionEntraController) y auditoría */
export const API_ROLES = '/api/seguridad/roles'
export const API_MICROSOFT = '/api/seguridad/usuarios/sincronizar-entra'
export const API_AUDITORIA = '/api/auditoria'

export type Pestana = 'roles' | 'microsoft' | 'auditoria'

export const PESTANAS: { id: Pestana; titulo: string; permiso: string }[] = [
  { id: 'roles', titulo: 'Roles', permiso: 'seguridad.roles.ver' },
  { id: 'microsoft', titulo: 'Microsoft', permiso: 'seguridad.usuarios.ver' },
  { id: 'auditoria', titulo: 'Auditoría', permiso: 'seguridad.auditoria.ver' },
]

// ── Roles y permisos ──

export interface Rol {
  id: number
  nombre: string
  /** Los ids de sus permisos */
  permisos: number[]
  usuarios: number
  /** El rol del sistema: no se renombra, no se elimina y no pierde permisos */
  protegido: boolean
}

export interface Permiso {
  id: number
  nombre: string
}

export interface Matriz {
  permisos: Permiso[]
  /** Los nombres de los permisos de quien está mirando: solo da o quita esos… */
  propios: string[]
  /** …salvo que pueda darlos todos */
  sinLimite: boolean
}

export interface GrupoDePermisos {
  clave: string
  modulo: string
  titulo: string
  acciones: { id: number; nombre: string; titulo: string }[]
}

/** Lo que no sale bien solo quitando guiones y poniendo mayúscula */
const PALABRAS: Record<string, string> = {
  anular: 'Anular',
  apariencia: 'Apariencia',
  asignaciones: 'Asignaciones',
  auditoria: 'Auditoría',
  backup: 'Copia de seguridad',
  catalogos: 'Catálogos',
  configuracion: 'Configuración',
  'contratos-linea': 'Contratos de líneas',
  dashboard: 'Inicio',
  'descargar-pdf': 'Descargar PDF',
  'eliminar-definitivo': 'Eliminar para siempre',
  'exportar-excel': 'Exportar a Excel',
  'exportar-pdf': 'Exportar a PDF',
  'firmas-correo': 'Firmas de correo',
  'firmas-usuarios': 'Firmas de TI',
  'historial-asignaciones': 'Historial de asignaciones',
  lineas: 'Líneas móviles',
  organizacion: 'Organización',
  password: 'Contraseña',
  'planes-linea': 'Planes de líneas',
  profile: 'Perfil',
  reparacion: 'Reparación',
  restore: 'Restaurar copia',
  settings: 'Cuenta propia',
  'tipo-activos': 'Tipos de equipo',
  twofactor: 'Doble factor',
  'ver-clave': 'Ver la clave',
}

export function palabra(clave: string): string {
  if (PALABRAS[clave]) return PALABRAS[clave]
  const texto = clave.replace(/[-_]/g, ' ')
  return texto.charAt(0).toUpperCase() + texto.slice(1)
}

const ORDEN = ['ver', 'ver-detalle', 'ver-detalles', 'crear', 'editar']

/**
 * "inventario.lineas.asignar" → Inventario › Líneas móviles › Asignar. Los de dos partes ("reportes.ver") van en
 * "General" de su módulo: se muestran todos, para que ningún permiso quede dado sin que se vea.
 */
export function agruparPermisos(permisos: Permiso[]): GrupoDePermisos[] {
  const grupos = new Map<string, GrupoDePermisos & { orden: Map<number, string> }>()
  for (const p of permisos) {
    const [modulo, ...resto] = p.nombre.split('.')
    const sub = resto.length > 1 ? resto[0] : ''
    const accion = (resto.length > 1 ? resto.slice(1).join('.') : resto[0]) ?? modulo
    const clave = `${modulo}.${sub}`
    let grupo = grupos.get(clave)
    if (!grupo) {
      grupo = {
        clave,
        modulo: palabra(modulo),
        titulo: sub ? palabra(sub) : 'General',
        acciones: [],
        orden: new Map(),
      }
      grupos.set(clave, grupo)
    }
    grupo.acciones.push({ id: p.id, nombre: p.nombre, titulo: palabra(accion) })
    grupo.orden.set(p.id, accion)
  }
  return [...grupos.values()]
    .map(({ orden, ...grupo }) => {
      const posicion = (id: number) => {
        const i = ORDEN.indexOf(orden.get(id) ?? '')
        return i < 0 ? ORDEN.length : i
      }
      return {
        ...grupo,
        acciones: grupo.acciones.sort(
          (a, b) => posicion(a.id) - posicion(b.id) || a.titulo.localeCompare(b.titulo),
        ),
      }
    })
    .sort((a, b) => a.modulo.localeCompare(b.modulo) || a.titulo.localeCompare(b.titulo))
}

const sinTildes = (texto: string) =>
  texto
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()

/** Los grupos con las acciones que coinciden: "devolver", "lineas asignar"… */
export function filtrarGrupos(grupos: GrupoDePermisos[], texto: string): GrupoDePermisos[] {
  const palabras = sinTildes(texto).split(/\s+/).filter(Boolean)
  if (!palabras.length) return grupos
  return grupos
    .map((g) => ({
      ...g,
      acciones: g.acciones.filter((a) => {
        const donde = sinTildes(`${g.modulo} ${g.titulo} ${a.titulo} ${a.nombre}`)
        return palabras.every((p) => donde.includes(p))
      }),
    }))
    .filter((g) => g.acciones.length > 0)
}

/** Lo que se agrega y se quita al guardar */
export function cambiosDePermisos(antes: readonly number[], ahora: ReadonlySet<number>) {
  const previos = new Set(antes)
  return {
    agrega: [...ahora].filter((id) => !previos.has(id)),
    quita: antes.filter((id) => !ahora.has(id)),
  }
}

// ── Usuarios desde Microsoft ──

export type AccionMicrosoft =
  'creado' | 'vinculado' | 'actualizado' | 'desactivado' | 'omitido' | 'error'

export interface TotalesMicrosoft {
  creados: number
  vinculados: number
  actualizados: number
  desactivados: number
  omitidos: number
  sinCambios: number
  errores: number
}

export interface ResultadoMicrosoft {
  simulado: boolean
  fecha: string
  totales: TotalesMicrosoft
  cambios: { accion: AccionMicrosoft; nombre: string; correo: string; detalle: string }[]
  /** Resumen de RR.HH.: texto → cuántas cuentas */
  personas: Record<string, number> | null
}

export interface EstadoMicrosoft {
  configurada: boolean
  sincronizaRoles: boolean
  ultima: { fecha: string; totales: TotalesMicrosoft } | null
}

export const ACCIONES_MICROSOFT: {
  accion: AccionMicrosoft
  total: keyof TotalesMicrosoft
  nombre: string
  plural: string
  tono: string
}[] = [
  {
    accion: 'creado',
    total: 'creados',
    nombre: 'Nuevo',
    plural: 'Nuevos',
    tono: 'bg-emerald-500/15 text-emerald-700 dark:text-emerald-400',
  },
  {
    accion: 'vinculado',
    total: 'vinculados',
    nombre: 'Se vincula',
    plural: 'Se vinculan',
    tono: 'bg-violet-500/15 text-violet-700 dark:text-violet-300',
  },
  {
    accion: 'actualizado',
    total: 'actualizados',
    nombre: 'Se actualiza',
    plural: 'Se actualizan',
    tono: 'bg-sky-500/15 text-sky-700 dark:text-sky-300',
  },
  {
    accion: 'desactivado',
    total: 'desactivados',
    nombre: 'Se desactiva',
    plural: 'Se desactivan',
    tono: 'bg-destructive/10 text-destructive',
  },
  {
    accion: 'omitido',
    total: 'omitidos',
    nombre: 'Omitido',
    plural: 'Omitidos',
    tono: 'bg-muted text-muted-foreground',
  },
  {
    accion: 'error',
    total: 'errores',
    nombre: 'Error',
    plural: 'Errores',
    tono: 'bg-amber-500/15 text-amber-800 dark:text-amber-300',
  },
]

/** Cuántas cuentas cambiarían al aplicar */
export const cuantosCambios = (t: TotalesMicrosoft) =>
  t.creados + t.vinculados + t.actualizados + t.desactivados

// ── Auditoría ──

export type AccionAuditoria = 'CREO' | 'EDITO' | 'ELIMINO' | 'RESTAURO' | 'DESCARGO'

export interface Movimiento {
  id: number
  fecha: string
  accion: AccionAuditoria
  usuario: string
  tabla: string
  tablaNombre: string
  registroId: number
  registro: string
  enlace: string | null
  cambios: {
    campo: string
    etiqueta: string
    antes: string | null
    despues: string | null
    /** Valor secreto: solo se sabe que cambió */
    oculto: boolean
  }[]
  descripcion: string | null
  /** Un equipo que volvió a una versión anterior deshaciendo sus movimientos posteriores */
  restauracion?: Restauracion | null
}

export interface DocumentoDeshecho {
  nombre: string
  /** Sin firmar va a la papelera; firmado queda anulado */
  destino: 'PAPELERA' | 'ANULADO'
  tipo: 'acta' | 'baja' | 'informe' | null
  id: number | null
}

export interface MovimientoDeshecho {
  titulo: string
  detalle: string | null
  fecha: string
  quien: string | null
  documentos: DocumentoDeshecho[]
}

export interface Restauracion {
  motivo: string
  deshechos: MovimientoDeshecho[]
}

export const cuantosMovimientos = (n: number) => `${n} ${n === 1 ? 'movimiento' : 'movimientos'}`

export interface DatoAnterior {
  campo: string
  etiqueta: string
  actual: string | null
  anterior: string | null
  /** Los del mismo número se restauran juntos */
  grupo: number
  /** Por qué no se puede restaurar (null: sí se puede) */
  motivo: string | null
}

/** Un registro como estaba en un movimiento: solo lo que hoy es distinto */
export interface VersionAnterior {
  fecha: string
  datos: DatoAnterior[]
  motivo: string | null
  /** En un equipo: lo que se deshace para que vuelva a su estado (null: nada) */
  movimientos?: MovimientosADeshacer | null
}

export interface MovimientosADeshacer {
  /** Estado y motivo de baja: cómo están y cómo quedan */
  cambios: DatoAnterior[]
  /** Quien lo tiene al restaurar, si queda asignado */
  asignadoA: string | null
  deshace: MovimientoDeshecho[]
  /** Lo que no se toca o vuelve a estar vigente */
  sigue: string[]
  /** Por qué no se puede deshacer (null: sí se puede) */
  bloqueo: string | null
}

export interface OpcionesAuditoria {
  tablas: { valor: string; nombre: string }[]
  /** id 0 = Sistema */
  usuarios: { id: number; nombre: string }[]
}

export const ACCIONES_AUDITORIA: Record<AccionAuditoria, { nombre: string; tono: string }> = {
  CREO: { nombre: 'Creó', tono: 'bg-emerald-500/15 text-emerald-700 dark:text-emerald-400' },
  EDITO: { nombre: 'Editó', tono: 'bg-sky-500/15 text-sky-700 dark:text-sky-300' },
  ELIMINO: { nombre: 'Eliminó', tono: 'bg-destructive/10 text-destructive' },
  RESTAURO: { nombre: 'Restauró', tono: 'bg-amber-500/15 text-amber-800 dark:text-amber-300' },
  DESCARGO: { nombre: 'Descargó', tono: 'bg-muted text-foreground' },
}

/** La etiqueta del equipo, si el movimiento es de uno que todavía existe (se abre en la vista rápida) */
export const equipoDe = (m: Pick<Movimiento, 'enlace'>) =>
  m.enlace?.match(/^\/inventario\/equipos\/([^/]+)$/)?.[1] ?? null

export interface BusquedaSeguridad {
  p?: Pestana
  /** El rol abierto */
  r?: number
  q?: string
  tabla?: string
  /** 0 = Sistema */
  usuario?: number
  desde?: string
  hasta?: string
  /** Solo los movimientos de este registro (con su tabla) */
  registro?: number
  pagina?: number
  /** El movimiento abierto */
  m?: number
}

export function validarBusquedaSeguridad(b: Record<string, unknown>): BusquedaSeguridad {
  const entero = (valor: unknown, minimo = 1) => {
    if (valor == null || valor === '') return undefined
    const n = Number(valor)
    return Number.isInteger(n) && n >= minimo ? n : undefined
  }
  const dia = (valor: unknown) =>
    typeof valor === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(valor) ? valor : undefined
  const pagina = entero(b.pagina)
  return {
    p: PESTANAS.some((x) => x.id === b.p) ? (b.p as Pestana) : undefined,
    r: entero(b.r),
    q: b.q != null && String(b.q).trim() ? String(b.q) : undefined,
    tabla: typeof b.tabla === 'string' && b.tabla ? b.tabla : undefined,
    usuario: entero(b.usuario, 0),
    desde: dia(b.desde),
    hasta: dia(b.hasta),
    registro: entero(b.registro),
    pagina: pagina && pagina > 1 ? pagina : undefined,
    m: entero(b.m),
  }
}
