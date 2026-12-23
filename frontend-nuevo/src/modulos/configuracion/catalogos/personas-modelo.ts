/** Personas y usuarios (PersonasYUsuariosController): la API de la nueva versión */
export const API_PYU = '/api/personas-y-usuarios'

export type VistaDirectorio = 'todas' | 'con' | 'sin' | 'sinp'

/** Una persona (con su usuario, si tiene) o un usuario que no es de ninguna persona */
export interface FilaDirectorio {
  tipo: 'PERSONA' | 'USUARIO'
  /** El de la persona o el del usuario, según el tipo */
  id: number
  nombre: string
  tipoDocumento: string | null
  numeroDocumento: string | null
  correo: string | null
  empresa: string | null
  sede: string | null
  cargo: string | null
  estado: boolean
  usuarioId: number | null
  usuarioCorreo: string | null
  usuarioActivo: boolean | null
  equipos: number
}

export type ConteosDirectorio = Record<VistaDirectorio, number>

export interface RolDeUsuario {
  id: number
  nombre: string
  /** Quien edita puede darlo o quitarlo */
  asignable: boolean
}

export interface UsuarioDeNexus {
  id: number
  nombre: string
  correo: string | null
  activo: boolean
  microsoft: boolean
  ultimoIngreso: string | null
  /** Su puesto en Microsoft: llega al ingresar o al sincronizar */
  cargoMicrosoft: string | null
  personaId: number | null
  roles: RolDeUsuario[]
}

export interface UsuarioLibre {
  id: number
  nombre: string
  correo: string | null
  activo: boolean
}

/** Cómo se marca la fila: su usuario activo o inactivo, sin usuario, o un usuario sin persona */
export function estadoDelUsuario(f: FilaDirectorio): 'activo' | 'inactivo' | 'sin' | 'sinPersona' {
  if (f.tipo === 'USUARIO') return 'sinPersona'
  if (f.usuarioId == null) return 'sin'
  return f.usuarioActivo ? 'activo' : 'inactivo'
}

const parejo = (cargo: string) =>
  cargo
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/\s+/g, ' ')
    .trim()
    .toLowerCase()

/** Si el cargo de la ficha y el puesto de Microsoft dicen lo mismo (sin contar mayúsculas, tildes ni espacios) */
export function compararCargos(
  ficha: string | null,
  microsoft: string | null,
): 'iguales' | 'distintos' | 'faltaEnFicha' | 'faltaEnMicrosoft' {
  if (!microsoft?.trim()) return 'faltaEnMicrosoft'
  if (!ficha?.trim()) return 'faltaEnFicha'
  return parejo(ficha) === parejo(microsoft) ? 'iguales' : 'distintos'
}

/** Las iniciales para el círculo: "Quispe Rojas, Rosa" → "QR" */
export const iniciales = (nombre: string) =>
  nombre
    .split(/[\s,]+/)
    .filter(Boolean)
    .slice(0, 2)
    .map((parte) => parte[0]!.toUpperCase())
    .join('')

/**
 * Los roles al guardar: los que no se pueden tocar quedan como estaban (aunque se hayan marcado o desmarcado) y los
 * demás, como se eligieron.
 */
export function rolesAGuardar(
  todos: RolDeUsuario[],
  actuales: number[],
  elegidos: number[],
): number[] {
  return todos
    .filter((r) => (r.asignable ? elegidos.includes(r.id) : actuales.includes(r.id)))
    .map((r) => r.id)
}
