/** Software y licencias (ProgramaController, SoftwareController y LicenciaController) */
export const API_PROGRAMAS = '/api/software/programas'
export const API_LICENCIAS = '/api/software/licencias'

export type TipoPrograma = 'aplicaciones' | 'sistemas-operativos'

export interface FichaPrograma {
  id: number
  nombre: string
  nombreMostrar: string
  version: string | null
  fabricante: string | null
  arquitectura: string | null
  descripcion: string | null
  requiereLicencia: boolean
  esAntivirus: boolean
  criticidad: string | null
  tipoAplicacion: string | null
  cicloVida: string | null
  stackFront: string | null
  stackBack: string | null
  stackDb: string | null
  infraestructura: string | null
  mecanismoDespliegue: string | null
  repositorioUrl: string | null
  estado: boolean
  licencias: number
  instalaciones: number
  actualizadoEn: string | null
  tieneImagen: boolean
}

export interface Programa {
  ficha: FichaPrograma
  slug: TipoPrograma
  /** Instalaciones que no usan una licencia activa y vigente (tenga o no licencias) */
  sinLicencia: number
  /** Lo primero que vence de sus licencias activas */
  vence: string | null
}

export type Vigencia = 'sin_vencimiento' | 'vigente' | 'por_vencer' | 'vencida'

export interface Licencia {
  id: number
  softwareId: number
  software: string
  tipoLicencia: string
  cantidadPuestos: number
  enUso: number
  proveedor: string | null
  numeroDocumento: string | null
  documentoUrl: string | null
  costo: number | null
  moneda: string | null
  fechaAdquisicion: string | null
  fechaInicio: string | null
  fechaVencimiento: string | null
  observaciones: string | null
  estado: boolean
  vigencia: Vigencia
  diasParaVencer: number | null
  tieneClave: boolean
  eliminadoEn: string | null
  eliminadoPor: string | null
}

export interface EquipoConPrograma {
  id: number
  etiqueta: string
  nombrePc: string | null
  persona: string | null
  licenciaId: number | null
  enPapelera: boolean
}

export interface DetallePrograma {
  /** null: quien pregunta no puede ver licencias */
  licencias: Licencia[] | null
  equipos: EquipoConPrograma[]
}

export const apiDe = (slug: TipoPrograma) => `/api/software/${slug}`

export const TIPOS: Record<TipoPrograma, { uno: string; varios: string }> = {
  aplicaciones: { uno: 'Aplicación', varios: 'Aplicaciones' },
  'sistemas-operativos': { uno: 'Sistema operativo', varios: 'Sistemas operativos' },
}

type Opcion = { valor: string; titulo: string }
const opciones = (pares: Record<string, string>): Opcion[] =>
  Object.entries(pares).map(([valor, titulo]) => ({ valor, titulo }))

export const TIPOS_LICENCIA = opciones({
  suscripcion: 'Suscripción',
  perpetua: 'Perpetua',
  volumen: 'Volumen',
  oem: 'OEM (vino con el equipo)',
  gratuita: 'Gratuita',
})
export const nombreTipoLicencia = (tipo: string) =>
  tipo === 'oem' ? 'OEM' : (TIPOS_LICENCIA.find((t) => t.valor === tipo)?.titulo ?? tipo)

export const ARQUITECTURAS = opciones({ x64: 'x64', x86: 'x86', arm64: 'arm64' })

/** La ficha técnica de las aplicaciones internas */
export const FICHA_TECNICA = [
  {
    campo: 'criticidad',
    titulo: 'Criticidad',
    opciones: opciones({
      mision_critica: 'Misión crítica (detiene la operación)',
      alta: 'Alta',
      media: 'Media',
      baja: 'Baja',
    }),
  },
  {
    campo: 'tipoAplicacion',
    titulo: 'Tipo de aplicación',
    opciones: opciones({
      monolito_web: 'Monolito web',
      microservicio_api: 'Microservicio / API',
      batch_job: 'Batch / Job',
      movil: 'Móvil',
      escritorio: 'Escritorio',
      saas: 'SaaS de terceros',
    }),
  },
  {
    campo: 'cicloVida',
    titulo: 'Ciclo de vida',
    opciones: opciones({
      en_desarrollo: 'En desarrollo',
      en_produccion: 'En producción',
      en_mantenimiento: 'En mantenimiento',
      deprecada: 'Deprecada',
      en_retiro: 'En retiro',
    }),
  },
  {
    campo: 'infraestructura',
    titulo: 'Infraestructura',
    opciones: opciones({
      on_premise: 'On-premise (servidor propio)',
      azure: 'Nube Azure',
      aws: 'Nube AWS',
      gcp: 'Nube Google',
      hibrido: 'Híbrido',
      hosting: 'Hosting de terceros',
    }),
  },
  {
    campo: 'mecanismoDespliegue',
    titulo: 'Cómo se despliega',
    opciones: opciones({
      kubernetes: 'Kubernetes / Helm',
      docker_compose: 'Docker Compose',
      maquina_virtual: 'Máquina virtual',
      bare_metal: 'Bare metal',
    }),
  },
  { campo: 'stackFront', titulo: 'Frontend', opciones: null },
  { campo: 'stackBack', titulo: 'Backend', opciones: null },
  { campo: 'stackDb', titulo: 'Base de datos', opciones: null },
  { campo: 'repositorioUrl', titulo: 'Repositorio', opciones: null },
] as const

export type CampoTecnico = (typeof FICHA_TECNICA)[number]['campo']

const TEXTOS = ['nombre', 'version', 'fabricante', 'arquitectura', 'descripcion'] as const
export type CampoDeTexto = (typeof TEXTOS)[number] | CampoTecnico

/** Lo que espera la API de un programa, con lo que ya tiene (la edición siempre manda todo) */
export const datosDePrograma = (f: FichaPrograma) => ({
  ...(Object.fromEntries(
    [...TEXTOS, ...FICHA_TECNICA.map((c) => c.campo)].map((campo) => [campo, f[campo]]),
  ) as Record<CampoDeTexto, string | null>),
  requiereLicencia: f.requiereLicencia,
  esAntivirus: f.esAntivirus,
  estado: f.estado,
})

/** Lo que la ficha técnica dice de una aplicación, con sus nombres */
export const datosTecnicos = (f: FichaPrograma): [string, string][] =>
  FICHA_TECNICA.flatMap((c) => {
    const valor = f[c.campo]
    if (!valor) return []
    const nombre = c.opciones?.find((o) => o.valor === valor)?.titulo ?? valor
    return [[c.titulo, nombre] as [string, string]]
  })

/** Los equipos que se quedan sin licencia: solo cuenta si el programa la necesita o ya tiene alguna */
export const leFaltan = (p: Programa) =>
  p.ficha.requiereLicencia || p.ficha.licencias > 0 ? p.sinLicencia : 0

const DIAS_POR_VENCER = 30

/** Días de una fecha a otra ("2026-12-22"), sin que la hora los mueva */
export const diasEntre = (desde: string, hasta: string) =>
  Math.round((Date.parse(hasta) - Date.parse(desde)) / 86_400_000)

export const porVencer = (p: Programa, hoy: string) =>
  !!p.vence && diasEntre(hoy, p.vence) <= DIAS_POR_VENCER

export function textoVence(dias: number | null): string {
  if (dias === null) return 'No vence'
  if (dias === 0) return 'Vence hoy'
  const n = Math.abs(dias)
  return `${dias > 0 ? 'Vence en' : 'Venció hace'} ${n} ${n === 1 ? 'día' : 'días'}`
}

export type FiltroPrograma = 'aplicaciones' | 'sistemas-operativos' | 'falta' | 'vence'

export const FILTROS: Record<
  FiltroPrograma,
  { titulo: string; pasa: (p: Programa, hoy: string) => boolean; deLicencias?: boolean }
> = {
  aplicaciones: { titulo: 'Aplicaciones', pasa: (p) => p.slug === 'aplicaciones' },
  'sistemas-operativos': { titulo: 'Sistemas', pasa: (p) => p.slug === 'sistemas-operativos' },
  falta: { titulo: 'Falta licencia', pasa: (p) => leFaltan(p) > 0, deLicencias: true },
  vence: { titulo: 'Por vencer', pasa: porVencer, deLicencias: true },
}

/** Una licencia a la que se le pueden dar equipos */
export const conPuestoLibre = (l: Licencia) =>
  l.estado && l.vigencia !== 'vencida' && l.enUso < l.cantidadPuestos

const letras = (nombre: string) =>
  nombre
    .normalize('NFD')
    .replace(/\p{M}/gu, '')
    .toLowerCase()
    .replace(/[^a-z0-9]/g, '')

/** ¿Se separan por una sola letra de más, de menos, cambiada o fuera de su sitio? */
function casiIguales(a: string, b: string): boolean {
  if (a === b) return true
  if (Math.abs(a.length - b.length) > 1) return false
  let i = 0
  while (i < a.length && a[i] === b[i]) i++
  const [x, y] = [a.slice(i), b.slice(i)]
  // "android" y "andoird": sin la letra movida, lo demás es igual
  const movida = (p: string, s: string) => p.length > 1 && s.replace(p[0], '') === p.slice(1)
  return (
    x.slice(1) === y.slice(1) ||
    x.slice(1) === y ||
    x === y.slice(1) ||
    movida(x, y) ||
    movida(y, x)
  )
}

/**
 * Programas que parecen el mismo mal escrito ("Windows 11Pro", "Andoird"). Los números deben coincidir: "Android
 * 10" y "Android 15" son versiones distintas. Se propone quedarse con el que está en más equipos.
 */
export function parecenRepetidos(
  programas: Programa[],
): { repetido: Programa; correcto: Programa }[] {
  const orden = programas
    .map((p) => ({ p, clave: letras(p.ficha.nombreMostrar) }))
    .sort(
      (a, b) => b.p.ficha.instalaciones - a.p.ficha.instalaciones || a.p.ficha.id - b.p.ficha.id,
    )
  const pares: { repetido: Programa; correcto: Programa }[] = []
  const usados = new Set<number>()
  orden.forEach(({ p: correcto, clave }, i) => {
    if (usados.has(correcto.ficha.id) || clave.length < 5) return
    for (const { p: otro, clave: suya } of orden.slice(i + 1)) {
      if (
        !usados.has(otro.ficha.id) &&
        otro.slug === correcto.slug &&
        otro.ficha.arquitectura === correcto.ficha.arquitectura &&
        otro.ficha.version === correcto.ficha.version &&
        clave.replace(/\D/g, '') === suya.replace(/\D/g, '') &&
        casiIguales(clave, suya)
      ) {
        usados.add(otro.ficha.id)
        pares.push({ repetido: otro, correcto })
      }
    }
  })
  return pares
}

/** La URL: lo elegido, el filtro y la búsqueda */
export interface BusquedaSoftware {
  /** El programa abierto */
  p?: number
  t?: FiltroPrograma
  q?: string
}

export function validarBusquedaSoftware(b: Record<string, unknown>): BusquedaSoftware {
  const id = Number(b.p)
  // Los avisos de vencimiento ya enviados llegan con ?vigencia=por_vencer&busqueda=Office
  const texto = b.q ?? b.busqueda
  const filtro = b.t ?? (b.vigencia ? 'vence' : undefined)
  return {
    p: Number.isInteger(id) && id > 0 ? id : undefined,
    t: Object.hasOwn(FILTROS, String(filtro)) ? (filtro as FiltroPrograma) : undefined,
    q: texto != null && String(texto).trim() ? String(texto) : undefined,
  }
}
