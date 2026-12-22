/** Datos: copias de seguridad (CopiasController), carga inicial y limpieza (CargaInicialController, SolicitudController) */
export const API_COPIAS = '/api/sistema/copias'
export const API_CARGA = '/api/sistema/carga-inicial'
export const API_SOLICITUDES = '/api/soporte/solicitudes'

export const PUEDE_CARGAR = 'sistema.carga-inicial'
export const PUEDE_SOLICITUDES = 'soporte.solicitudes.configurar'

export type Pestana = 'copias' | 'carga' | 'limpieza'

export const PESTANAS_DATOS: { id: Pestana; titulo: string; permiso: string[] }[] = [
  { id: 'copias', titulo: 'Copias de seguridad', permiso: ['sistema.copias-seguridad'] },
  { id: 'carga', titulo: 'Carga inicial', permiso: [PUEDE_CARGAR, PUEDE_SOLICITUDES] },
  { id: 'limpieza', titulo: 'Limpieza', permiso: [PUEDE_CARGAR, PUEDE_SOLICITUDES] },
]

export interface BusquedaDatos {
  p?: Pestana
}

export const validarBusquedaDatos = (b: Record<string, unknown>): BusquedaDatos => ({
  p: PESTANAS_DATOS.find((p) => p.id === b.p)?.id,
})

// ── Copias de seguridad ──

export type TipoDeCopia =
  | 'AUTOMATICA'
  | 'MANUAL'
  | 'ANTES_CARGA'
  | 'ANTES_SOLICITUDES'
  | 'ANTES_INACTIVOS'
  | 'ANTES_IMPORTADAS'
  | 'ANTES_VACIAR'

export interface Ajustes {
  hora: string
  diarias: number
  semanales: number
  mensuales: number
}

export interface Copia {
  nombre: string
  fecha: string
  tipo: TipoDeCopia
  bytes: number
  /** También está en la carpeta de red */
  enRed: boolean
}

export type Paso = 'BASE' | 'ARCHIVOS' | 'COMPROBANDO' | 'SEGUNDO_LUGAR'

export interface EstadoDeCopias {
  /** Este servidor hace solo la copia de cada día (NEXUS_TAREAS_ACTIVAS) */
  automaticas: boolean
  ajustes: Ajustes
  carpeta: string
  red: 'SIN_CONFIGURAR' | 'POR_PROBAR' | 'LISTA' | 'NO_DISPONIBLE'
  carpetaDeRed: string | null
  falloDeRed: string | null
  /** El último intento, si no salió bien */
  fallo: { fecha: string; mensaje: string } | null
  enCurso: { tipo: TipoDeCopia; paso: Paso } | null
  copias: Copia[]
}

export const TIPOS: Record<TipoDeCopia, string> = {
  AUTOMATICA: 'Automática',
  MANUAL: 'Hecha a mano',
  ANTES_CARGA: 'Antes de cargar datos',
  ANTES_SOLICITUDES: 'Antes de importar solicitudes',
  ANTES_INACTIVOS: 'Antes de eliminar inactivos',
  ANTES_IMPORTADAS: 'Antes de borrar importadas',
  ANTES_VACIAR: 'Antes de vaciar todo',
}

export const PASOS: { id: Paso; titulo: string }[] = [
  { id: 'BASE', titulo: 'Copiando la base de datos' },
  { id: 'ARCHIVOS', titulo: 'Agregando fotos, firmas y adjuntos' },
  { id: 'COMPROBANDO', titulo: 'Comprobando que la copia abre' },
  { id: 'SEGUNDO_LUGAR', titulo: 'Llevándola a la carpeta de red' },
]

const HORA_MS = 3_600_000

/** ¿Se puede estar tranquilo? Lo primero que se lee en la pantalla */
export function situacion(e: EstadoDeCopias, ahora = Date.now()) {
  const ultima = e.copias[0]
  const horas = ultima ? (ahora - new Date(ultima.fecha).getTime()) / HORA_MS : Infinity
  if (e.fallo) return { bien: false, titulo: 'La última copia falló', detalle: e.fallo.mensaje }
  if (!ultima) {
    return {
      bien: false,
      titulo: 'Todavía no hay ninguna copia',
      detalle: 'Haz la primera ahora: tarda menos de lo que parece y no interrumpe a nadie.',
    }
  }
  if (horas > 26) {
    return {
      bien: false,
      titulo: `La última copia es de ${hace(horas)}`,
      detalle: e.automaticas
        ? 'Debería haber una de cada día.'
        : 'Este servidor no hace la copia diaria por su cuenta.',
    }
  }
  if (e.red !== 'LISTA' || !ultima.enRed) {
    return {
      bien: false,
      titulo: 'La copia está solo en el servidor',
      detalle: 'Si el servidor se daña, la copia se pierde con él. Usa también la carpeta de red.',
    }
  }
  return {
    bien: true,
    titulo: 'Protegido',
    detalle: `Última copia de ${hace(horas)}, comprobada y en dos lugares.`,
  }
}

function hace(horas: number): string {
  if (horas < 1) return 'hace un momento'
  if (horas < 48) return `hace ${Math.round(horas)} h`
  return `hace ${Math.round(horas / 24)} días`
}

export function tamano(bytes: number): string {
  if (bytes < 1024 * 1024) return `${Math.max(1, Math.round(bytes / 1024))} KB`
  const mb = bytes / (1024 * 1024)
  return mb < 1024 ? `${mb.toFixed(1)} MB` : `${(mb / 1024).toFixed(2)} GB`
}

export const fechaDeCopia = (iso: string) =>
  new Date(iso).toLocaleString('es-PE', {
    weekday: 'short',
    day: '2-digit',
    month: 'short',
    hour: '2-digit',
    minute: '2-digit',
  })

// ── Carga inicial ──

export interface Problema {
  hoja: string
  fila: number
  columna: string
  mensaje: string
}

export interface Resultado {
  guardado: boolean
  hojas: {
    hoja: string
    filas: number
    cargadas: number
    existentes: number
    actualizadas: number
  }[]
  problemas: Problema[]
  totalProblemas: number
  cambios: {
    hoja: string
    fila: number
    registro: string
    columna: string
    antes: string | null
    despues: string | null
  }[]
  totalCambios: number
}

export interface ResultadoSolicitudes {
  creadas: number
  requierenAtencion: number
  omitidas: number
  avisos: string[]
  mensaje: string
}

export interface Progreso {
  fase: 'LEYENDO' | 'PROCESANDO' | 'TERMINANDO'
  hoja: string | null
  numeroDeHoja: number
  hojas: number
  filas: number
  totalFilas: number
}

export function textoDelProgreso(p: Progreso | null): string {
  if (!p) return 'Preparando…'
  if (p.fase === 'LEYENDO') return 'Leyendo el archivo…'
  if (p.fase === 'TERMINANDO') return 'Terminando…'
  return `${p.hoja ? nombreDeTabla(p.hoja) : 'Procesando'} · ${p.filas} de ${p.totalFilas} filas (hoja ${p.numeroDeHoja} de ${p.hojas})`
}

/** De 0 a 100: las hojas ya hechas y lo que va de la actual */
export function avanceDe(p: Progreso | null): number {
  if (!p || p.fase === 'LEYENDO' || !p.hojas) return 3
  if (p.fase === 'TERMINANDO') return 98
  const deLaHoja = p.totalFilas ? p.filas / p.totalFilas : 0
  return Math.min(97, Math.round(((p.numeroDeHoja - 1 + deLaHoja) / p.hojas) * 100))
}

/** Un CSV que Excel abre bien: con BOM, y sin que un texto que empieza con "=" se ejecute como fórmula */
export function csvDeProblemas(problemas: Problema[]): string {
  const celda = (valor: string | number) => {
    const texto = String(valor)
    return `"${(/^[=+\-@\t\r]/.test(texto) ? `'${texto}` : texto).replaceAll('"', '""')}"`
  }
  const filas = problemas.map((p) => [p.hoja, p.fila, p.columna, p.mensaje].map(celda).join(','))
  return `\uFEFF${['"Hoja","Fila","Columna","Qué corregir"', ...filas].join('\r\n')}`
}

// ── Limpieza ──

export interface Inactivos {
  equipos: number
  asignaciones: number
  actas: number
  evidencias: number
  informesBaja: number
  mantenimientos: number
  comprasItems: number
}

/** Lo que se va con los equipos inactivos, sin las que están en cero */
export const deLosInactivos = (r: Inactivos) =>
  (
    [
      ['Equipos', r.equipos],
      ['Asignaciones', r.asignaciones],
      ['Actas', r.actas],
      ['Fotos de asignaciones', r.evidencias],
      ['Informes de baja', r.informesBaja],
      ['Mantenimientos', r.mantenimientos],
      ['Ítems de compras', r.comprasItems],
    ] as [string, number][]
  ).filter(([, n]) => n > 0)

/** Lo que la gente reconoce de la base; el resto (detalles, historiales, tablas internas) va sumado */
const TABLAS: Record<string, string> = {
  equipos: 'Equipos',
  asignaciones: 'Asignaciones de equipos',
  lineas: 'Líneas móviles',
  asignaciones_lineas: 'Asignaciones de líneas',
  personas: 'Personas',
  users: 'Usuarios',
  empresas: 'Empresas',
  sedes: 'Sedes',
  zonas: 'Zonas',
  areas: 'Áreas',
  cargos: 'Cargos',
  tipo_activos: 'Tipos de activo',
  fabricantes: 'Fabricantes',
  modelos: 'Modelos',
  operadores: 'Operadores',
  planes_linea: 'Planes de líneas',
  contratos_linea: 'Contratos de líneas',
  proveedores: 'Proveedores',
  software: 'Software',
  equipo_software: 'Software de los equipos',
  licencias: 'Licencias',
  mantenimientos: 'Mantenimientos',
  compras: 'Compras',
  compra_items: 'Ítems de compras',
  tickets: 'Tickets',
  solicitudes: 'Solicitudes',
  auditoria: 'Movimientos de la auditoría',
}

/** El nombre de una tabla o de una hoja de la plantilla (se llaman igual) */
export const nombreDeTabla = (tabla: string) =>
  TABLAS[tabla] ?? (tabla.charAt(0).toUpperCase() + tabla.slice(1)).replaceAll('_', ' ')

/** Lo que se iría al vaciar: lo reconocible, de más a menos, y al final lo demás en una línea */
export function deLoQueSeVacia(conteo: Record<string, number>): [string, number][] {
  const filas = Object.entries(conteo).filter(([, n]) => n > 0)
  const otras = filas.filter(([tabla]) => !TABLAS[tabla])
  const principales = filas
    .filter(([tabla]) => TABLAS[tabla])
    .sort((a, b) => b[1] - a[1])
    .map(([tabla, n]): [string, number] => [TABLAS[tabla], n])
  return otras.length
    ? [...principales, ['Historiales y otros detalles', otras.reduce((suma, [, n]) => suma + n, 0)]]
    : principales
}
