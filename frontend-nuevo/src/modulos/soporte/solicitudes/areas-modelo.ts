export const API_AREAS = '/api/soporte/solicitudes/areas'

/** GET /api/soporte/solicitudes/areas: cada área con sus aprobadores y cuántas personas y solicitudes tiene */
export interface FilaArea {
  id: number
  nombre: string
  padreId: number | null
  padre: string | null
  filtroId: number | null
  filtro: string | null
  jefeId: number | null
  jefe: string | null
  gerenteId: number | null
  gerente: string | null
  estado: boolean
  solicitudes: number
  personas: number
  /** El gerente que RR.HH. tiene para el área, si aún no tiene usuario en Nexus (no puede aprobar hasta tenerlo) */
  gerenteRrhhSinUsuario: string | null
}

export interface UsuarioActivo {
  id: number
  nombre: string
  correo: string | null
}

export interface ConfiguracionAreas {
  areas: FilaArea[]
  usuarios: UsuarioActivo[]
}

export interface PersonaDelArea {
  id: number
  nombre: string
  correo: string | null
  jefe: string | null
  gerente: string | null
  cargo: string | null
}

/** GET /sincronizar-ad/vista-previa: lo que haría "Actualizar desde el AD", sin guardar nada */
export interface VistaPreviaAd {
  areasNuevas: string[]
  cambios: {
    area: string
    nueva: boolean
    campo: string
    actual: string | null
    propuesto: string
    origen: string
  }[]
  gerentesSinUsuario: { area: string; gerente: string }[]
}

/** Lo que se guarda (POST y PUT) */
export interface DatosArea {
  nombre: string
  padreId: number | null
  filtroId: number | null
  jefeId: number | null
  gerenteId: number | null
  estado: boolean
  filtroEnTodasLasAreas: boolean
}

export type VistaAreas = 'sin_aprobador' | 'todas' | 'vacias' | 'desactivadas'

export interface BusquedaAreas {
  vista?: VistaAreas
  q?: string
  /** El área abierta al lado */
  a?: number
}

const VISTAS: VistaAreas[] = ['sin_aprobador', 'todas', 'vacias', 'desactivadas']

export function validarBusquedaAreas(b: Record<string, unknown>): BusquedaAreas {
  const a = Number(b.a)
  return {
    vista: VISTAS.includes(b.vista as VistaAreas) ? (b.vista as VistaAreas) : undefined,
    q: typeof b.q === 'string' && b.q ? b.q : undefined,
    a: Number.isInteger(a) && a > 0 ? a : undefined,
  }
}

/** Activa y sin jefe ni gerente: sus solicitudes quedan sin nadie que las apruebe */
export const sinAprobador = (a: FilaArea) => a.estado && !a.jefeId && !a.gerenteId

/** Lo mismo que quita el servidor: sin personas, sin solicitudes y sin subáreas */
export const esVacia = (a: FilaArea, todas: FilaArea[]) =>
  a.personas === 0 && a.solicitudes === 0 && !todas.some((h) => h.padreId === a.id)

/** Sin tildes ni mayúsculas, para que "almacen" encuentre "ALMACÉN" */
const normalizar = (texto: string) =>
  texto
    .normalize('NFD')
    .replace(/\p{Diacritic}/gu, '')
    .toLowerCase()

export function areasDeLaVista(todas: FilaArea[], vista: VistaAreas, q?: string): FilaArea[] {
  const buscado = q ? normalizar(q.trim()) : ''
  return todas
    .filter((a) =>
      vista === 'sin_aprobador'
        ? sinAprobador(a)
        : vista === 'vacias'
          ? esVacia(a, todas)
          : vista === 'desactivadas'
            ? !a.estado
            : true,
    )
    .filter(
      (a) =>
        !buscado ||
        [a.nombre, a.filtro, a.jefe, a.gerente].some((t) => t && normalizar(t).includes(buscado)),
    )
    .sort((x, y) => x.nombre.localeCompare(y.nombre, 'es'))
}

export function cuentasDeVistas(todas: FilaArea[]): Record<VistaAreas, number> {
  return {
    sin_aprobador: todas.filter(sinAprobador).length,
    todas: todas.length,
    vacias: todas.filter((a) => esVacia(a, todas)).length,
    desactivadas: todas.filter((a) => !a.estado).length,
  }
}
