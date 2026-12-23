import { useQuery, useQueryClient } from '@tanstack/react-query'
import type { LucideIcon } from 'lucide-react'
import { pantallaDe } from '@/diseno/menu'
import { catalogoDe, permisoDeVer } from '@/modulos/configuracion/catalogos/definiciones'
import { api } from '@/nucleo/api'
import { nombreApp } from '@/nucleo/marca'
import { useSesion } from '@/nucleo/sesion'

export type TipoCambio = 'nuevo' | 'mejorado' | 'corregido'

export const TIPOS: { id: TipoCambio; titulo: string }[] = [
  { id: 'nuevo', titulo: 'Nuevo' },
  { id: 'mejorado', titulo: 'Mejorado' },
  { id: 'corregido', titulo: 'Corregido' },
]

/** Un cambio, contado para quien lo usa. {app} es el nombre del sistema, que da el backend */
export interface Cambio {
  tipo: TipoCambio
  icono: LucideIcon
  texto: string
  /** Solo lo ve quien tiene este permiso, o alguno de la lista (sin permiso, todos) */
  permiso?: string | readonly string[]
  /** La pantalla donde se usa */
  enlace?: string
  /** La corrección que lo trajo, p. ej. "4.0.1"; sin ella llegó con la primera (4.0.0) */
  desde?: string
}

export interface VersionPublicada {
  /** Mayor.menor: las correcciones (4.0.1) agregan sus cambios aquí mismo */
  version: string
  /** AAAA-MM-DD; null hasta el día en que se publica */
  fecha: string | null
  titulo: string
  resumen?: string
  cambios: Cambio[]
}

type Puede = (permiso?: string | readonly string[] | null) => boolean

export const conNombre = (texto: string) => texto.replaceAll('{app}', nombreApp())

/** "v4.0.1-SNAPSHOT" es 4.0.1; sin número ("desarrollo"), null */
export const numeroDe = (version: string | null | undefined) =>
  version?.match(/\d+(\.\d+)+/)?.[0] ?? null

/** ¿a es posterior a b? */
export function esPosterior(a: string, b: string) {
  const [x, y] = [a, b].map((v) => v.split('.').map(Number))
  for (let i = 0; i < Math.max(x.length, y.length); i++) {
    if ((x[i] ?? 0) !== (y[i] ?? 0)) return (x[i] ?? 0) > (y[i] ?? 0)
  }
  return false
}

/** ¿Hay algo posterior a la última versión que vio, y que esta persona puede ver? */
export const hayAlgoNuevo = (versiones: VersionPublicada[], vista: string | null, puede: Puede) =>
  versiones.some((v) =>
    v.cambios.some(
      (c) => puede(c.permiso) && (!vista || esPosterior(c.desde ?? `${v.version}.0`, vista)),
    ),
  )

/** ¿Entra a la pantalla del enlace? Si no, el cambio se cuenta sin el botón Ver */
export function puedeAbrir(enlace: string | undefined, puede: Puede): enlace is string {
  if (!enlace) return false
  const { pathname, searchParams } = new URL(enlace, window.location.origin)
  const catalogo = catalogoDe(searchParams.get('c') ?? undefined)
  if (catalogo) return puede(permisoDeVer(catalogo))
  const pantalla = pantallaDe(pathname)
  return !!pantalla && puede(pantalla.permiso)
}

interface Estado {
  version: string
  versionVista: string | null
}

const CLAVE = ['novedades']

/** La lista pesa: se baja aparte, solo cuando hace falta */
export const useVersiones = (enabled = true) =>
  useQuery({
    queryKey: ['novedades', 'versiones'],
    queryFn: async () => (await import('./datos')).VERSIONES,
    staleTime: Infinity,
    enabled,
  })

/** La versión que corre y si trae algo que esta persona aún no vio */
export function useNovedades() {
  const { puede } = useSesion()
  const cliente = useQueryClient()
  const { data } = useQuery({
    queryKey: CLAVE,
    queryFn: () => api.get<Estado>('/api/novedades'),
    staleTime: Infinity,
  })
  const version = numeroDe(data?.version)
  const vista = numeroDe(data?.versionVista)
  const sinVer = !!version && version !== vista
  const { data: versiones } = useVersiones(sinVer)

  /** Se recuerda en el servidor: el puntito tampoco sale en sus otros equipos */
  const marcarVista = async () => {
    if (!sinVer) return
    cliente.setQueryData(CLAVE, await api.put<Estado>('/api/novedades/vista', {}))
  }
  return { version, hayNuevas: sinVer && hayAlgoNuevo(versiones ?? [], vista, puede), marcarVista }
}
