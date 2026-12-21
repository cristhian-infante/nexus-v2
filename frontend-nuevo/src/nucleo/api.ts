import { nombreApp } from '@/nucleo/marca'
/**
 * Pedidos a la API de Nexus (el mismo backend de la versión actual). La sesión va en cookie (login con Microsoft en
 * el servidor) y el token CSRF que deja Spring en la cookie XSRF-TOKEN se devuelve en el encabezado X-XSRF-TOKEN.
 */

/** Una página de un listado (Pagina de la API). */
export interface Pagina<T> {
  datos: T[]
  pagina: number
  porPagina: number
  total: number
  ultimaPagina: number
}

/**
 * Error de la API. En validaciones (422) trae el mensaje de cada campo, con el formato
 * {message, errors: {campo: [mensajes]}}.
 */
export class ErrorApi extends Error {
  readonly estado: number
  readonly errores: Record<string, string>
  readonly cuerpo: Record<string, unknown>

  constructor(
    estado: number,
    mensaje: string,
    errores: Record<string, string> = {},
    cuerpo: Record<string, unknown> = {},
  ) {
    super(mensaje)
    this.estado = estado
    this.errores = errores
    this.cuerpo = cuerpo
  }

  /** El aviso cuando el servidor no explica el error: con el código, para saber qué pasó */
  static sinExplicacion(estado: number): string {
    switch (estado) {
      case 0:
        return 'No se pudo conectar con el servidor.'
      case 403:
        return 'No tienes permiso para esta acción.'
      case 404:
        return 'El servidor no reconoce esta acción (404).'
      case 413:
        return 'El archivo es demasiado grande para el servidor (413).'
      case 502:
      case 503:
        return `${nombreApp()} se está actualizando (${estado}). Espera unos segundos y vuelve a intentarlo.`
      default:
        return estado >= 500
          ? `Ocurrió un error en el servidor (${estado}). Inténtalo de nuevo; si sigue, avisa a TI.`
          : `Ocurrió un error inesperado (${estado}).`
    }
  }

  static async desdeRespuesta(respuesta: Response): Promise<ErrorApi> {
    const cuerpo = (await respuesta.json().catch(() => ({}))) as {
      message?: string
      errors?: Record<string, string[]>
    }
    const errores = Object.fromEntries(
      Object.entries(cuerpo.errors ?? {}).map(([campo, mensajes]) => [campo, mensajes[0]]),
    )
    return new ErrorApi(
      respuesta.status,
      cuerpo.message ?? ErrorApi.sinExplicacion(respuesta.status),
      errores,
      cuerpo,
    )
  }

  static desde(error: unknown): ErrorApi {
    return error instanceof ErrorApi ? error : new ErrorApi(0, ErrorApi.sinExplicacion(0))
  }
}

type Parametros = Record<string, string | number | boolean | null | undefined>

/** URL de la API: vacía = el mismo origen (en desarrollo, el proxy de Vite lleva /api, /oauth2 y /auth al backend) */
let base = ''

/** Se lee config.json al arrancar: un mismo build sirve para pruebas y producción, solo cambia ese archivo. */
export async function cargarConfiguracion(): Promise<void> {
  const respuesta = await fetch('/config.json', { cache: 'no-store' })
  if (!respuesta.ok) {
    throw new Error('No se pudo leer config.json')
  }
  base = ((await respuesta.json()) as { apiUrl: string }).apiUrl
}

export const urlApi = (ruta: string) => base + ruta

function tokenCsrf(): string | null {
  const cookie = document.cookie.split('; ').find((c) => c.startsWith('XSRF-TOKEN='))
  return cookie ? decodeURIComponent(cookie.slice('XSRF-TOKEN='.length)) : null
}

async function pedir<T>(
  metodo: string,
  ruta: string,
  cuerpo?: unknown,
  parametros: Parametros = {},
): Promise<T> {
  const query = new URLSearchParams()
  for (const [clave, valor] of Object.entries(parametros)) {
    if (valor !== null && valor !== undefined && valor !== '') {
      query.set(clave, String(valor))
    }
  }
  const encabezados: Record<string, string> = { Accept: 'application/json' }
  const csrf = metodo === 'GET' ? null : tokenCsrf()
  if (csrf) {
    encabezados['X-XSRF-TOKEN'] = csrf
  }
  const esArchivo = cuerpo instanceof FormData
  if (cuerpo !== undefined && !esArchivo) {
    encabezados['Content-Type'] = 'application/json'
  }

  let respuesta: Response
  try {
    respuesta = await fetch(urlApi(ruta) + (query.size ? `?${query}` : ''), {
      method: metodo,
      credentials: 'include',
      headers: encabezados,
      body: cuerpo === undefined ? undefined : esArchivo ? cuerpo : JSON.stringify(cuerpo),
    })
  } catch {
    throw new ErrorApi(0, ErrorApi.sinExplicacion(0))
  }
  if (!respuesta.ok) {
    throw await ErrorApi.desdeRespuesta(respuesta)
  }
  // Un 200 sin cuerpo (p. ej. un método void del servidor) también es "listo, sin datos"
  const texto = respuesta.status === 204 ? '' : await respuesta.text()
  return (texto ? JSON.parse(texto) : undefined) as T
}

export const api = {
  get: <T>(ruta: string, parametros?: Parametros) => pedir<T>('GET', ruta, undefined, parametros),
  post: <T>(ruta: string, cuerpo: unknown = {}) => pedir<T>('POST', ruta, cuerpo),
  put: <T>(ruta: string, cuerpo: unknown) => pedir<T>('PUT', ruta, cuerpo),
  patch: <T>(ruta: string, cuerpo: unknown = {}) => pedir<T>('PATCH', ruta, cuerpo),
  delete: <T = void>(ruta: string) => pedir<T>('DELETE', ruta),
}
