import { asegurarMarca } from '@/nucleo/marca'
import { queryOptions, useSuspenseQuery } from '@tanstack/react-query'
import { api } from './api'

/** Lo que responde GET /api/yo: el usuario de Nexus que corresponde a la cuenta de Microsoft. */
export interface Usuario {
  id: number
  nombre: string
  correo: string | null
  roles: string[]
  permisos: string[]
}

/** Ruta del backend que inicia el login con Microsoft (Spring Security) */
export const INICIAR_SESION = '/oauth2/authorization/microsoft'

export const consultaUsuario = queryOptions({
  queryKey: ['yo'],
  queryFn: async () => {
    const usuario = await api.get<Usuario>('/api/yo')
    await asegurarMarca()
    return usuario
  },
  staleTime: Infinity,
  retry: false,
})

/** El usuario que entró y sus permisos (los mismos de siempre): arman el menú y los botones. */
export function useSesion() {
  const { data: usuario } = useSuspenseQuery(consultaUsuario)
  const permisos = new Set(usuario.permisos)
  /** Sin permiso indicado, cualquiera con sesión puede; con una lista, basta uno de ellos */
  const puede = (permiso?: string | readonly string[] | null) =>
    !permiso ||
    (typeof permiso === 'string' ? permisos.has(permiso) : permiso.some((p) => permisos.has(p)))
  return { usuario, puede }
}

/** Adónde volver después del login (Microsoft siempre regresa al inicio) */
const VOLVER_A = 'nexus.volverA'

export function guardarVolverA(url: string): void {
  if (url && url !== '/') {
    sessionStorage.setItem(VOLVER_A, url)
  }
}

export function tomarVolverA(): string | null {
  const url = sessionStorage.getItem(VOLVER_A)
  sessionStorage.removeItem(VOLVER_A)
  return url
}
