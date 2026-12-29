import type { LucideIcon } from 'lucide-react'
import {
  AppWindow,
  ArrowLeftRight,
  Building2,
  Factory,
  FileSignature,
  FileText,
  KeyRound,
  Laptop,
  MapPin,
  MonitorCog,
  Package,
  PenLine,
  RadioTower,
  ReceiptText,
  Shapes,
  Smartphone,
  SquareStack,
  TreePalm,
  UserRound,
} from 'lucide-react'
import type { Pagina } from '@/nucleo/pagina'

export const API_PAPELERA = '/api/papelera'

/**
 * Lo que guarda la papelera, con las claves del servidor. `modulo` da el permiso: con papelera propia, `.ver-papelera`
 * y `.restaurar`; sin ella, quien puede eliminar también lo ve y lo deshace.
 */
const TIPOS = {
  equipos: { modulo: 'inventario.equipos', propia: true, icono: Laptop },
  lineas: { modulo: 'inventario.lineas', propia: false, icono: Smartphone },
  asignaciones: { modulo: 'inventario.asignaciones', propia: true, icono: ArrowLeftRight },
  actas: { modulo: 'inventario.actas', propia: true, icono: FileSignature },
  'informes-tecnicos': { modulo: 'inventario.actas', propia: true, icono: FileText },
  'informes-baja': { modulo: 'inventario.actas', propia: true, icono: FileText },
  compras: { modulo: 'operaciones.compras', propia: true, icono: ReceiptText },
  licencias: { modulo: 'inventario.licencias', propia: true, icono: KeyRound },
  aplicaciones: { modulo: 'inventario.aplicaciones', propia: true, icono: AppWindow },
  'sistemas-operativos': {
    modulo: 'inventario.sistemas-operativos',
    propia: true,
    icono: MonitorCog,
  },
  modelos: { modulo: 'inventario.modelos', propia: true, icono: Package },
  fabricantes: { modulo: 'inventario.fabricantes', propia: true, icono: Factory },
  'tipo-activos': { modulo: 'inventario.tipo-activos', propia: true, icono: Shapes },
  empresas: { modulo: 'inventario.empresas', propia: false, icono: Building2 },
  sedes: { modulo: 'inventario.sedes', propia: false, icono: MapPin },
  ubicaciones: { modulo: 'inventario.sedes', propia: false, icono: MapPin },
  operadores: { modulo: 'inventario.operadores', propia: false, icono: RadioTower },
  'planes-linea': { modulo: 'inventario.planes-linea', propia: false, icono: SquareStack },
  'contratos-linea': { modulo: 'inventario.contratos-linea', propia: false, icono: FileText },
  usuarios: { modulo: 'seguridad.usuarios', propia: true, icono: UserRound },
  'firmas-usuarios': { modulo: 'inventario.firmas-usuarios', propia: true, icono: PenLine },
  vacaciones: { modulo: 'operaciones.vacaciones', propia: true, icono: TreePalm },
} satisfies Record<string, { modulo: string; propia: boolean; icono: LucideIcon }>

export type TipoEliminado = keyof typeof TIPOS

export const iconoDe = (tipo: string): LucideIcon | undefined =>
  Object.hasOwn(TIPOS, tipo) ? TIPOS[tipo as TipoEliminado].icono : undefined

export const permisoParaRestaurar = (tipo: TipoEliminado) =>
  `${TIPOS[tipo].modulo}.${TIPOS[tipo].propia ? 'restaurar' : 'eliminar'}`

/** El tipo de lo que se elimina con el permiso "inventario.empresas.eliminar" */
export const tipoDelModulo = (modulo: string) =>
  (Object.keys(TIPOS) as TipoEliminado[]).find((t) => TIPOS[t].modulo === modulo)

/** Basta con poder ver lo eliminado de un módulo */
export const PUEDE_PAPELERA = [
  ...new Set(
    Object.values(TIPOS).map((t) => `${t.modulo}.${t.propia ? 'ver-papelera' : 'eliminar'}`),
  ),
]

export interface Eliminado {
  tipo: string
  tipoTitulo: string
  id: number
  nombre: string | null
  detalle: string | null
  eliminadoEn: string
  eliminadoPor: string | null
  restaurable: boolean
  /** Un documento que se deshizo al restaurar su equipo: no vuelve solo, pero se puede borrar para siempre */
  borrable?: boolean
}

export interface ContenidoPapelera {
  tipos: { clave: string; titulo: string; total: number }[]
  eliminados: Pagina<Eliminado>
}

export interface BusquedaPapelera {
  t?: string
  q?: string
  pagina?: number
}

export function validarBusquedaPapelera(b: Record<string, unknown>): BusquedaPapelera {
  const pagina = Number(b.pagina)
  return {
    t: typeof b.t === 'string' && Object.hasOwn(TIPOS, b.t) ? b.t : undefined,
    q: b.q != null && String(b.q).trim() ? String(b.q) : undefined,
    pagina: Number.isInteger(pagina) && pagina > 1 ? pagina : undefined,
  }
}
