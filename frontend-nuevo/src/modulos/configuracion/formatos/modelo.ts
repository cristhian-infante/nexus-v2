/** Formatos: qué lleva cada acta y cada informe, por bloques, y el Excel de vacaciones (FormatoController) */
export const API_FORMATOS = '/api/configuracion/formatos'
export const PUEDE_FORMATOS = 'configuracion.formatos.gestionar'

export type Estado = 'EN_USO' | 'BORRADOR' | 'ARCHIVADO'

export interface ResumenDeFormato {
  clave: string
  grupo: string
  nombre: string
  codigo: string
  version: string
  excel: boolean
  estado: Estado
  /** Guardó cambios que aún no publica */
  conBorrador: boolean
}

export type TipoDeBloque =
  | 'parrafo'
  | 'subtitulo'
  | 'datos'
  | 'lista'
  | 'recuadro'
  | 'fotos'
  | 'firmas'
  | 'sistema'
  | 'salto'

export type Alineacion = 'izquierda' | 'justificado' | 'centro' | 'derecha'

export interface Fila {
  etiqueta: string
  /** Vacío: se llena a mano */
  dato: string
}

export interface Firma {
  quien: string
  texto: string
  /** 0 a 2, arriba de izquierda a derecha; 3 a 5, abajo */
  lugar: number
}

/** Un bloque de la hoja (Contenido.Bloque): cada tipo usa los suyos */
export interface Bloque {
  tipo: TipoDeBloque
  /** Lo que dice, con {datos} y **negrita**, o el título del bloque */
  texto?: string
  alineacion?: Alineacion
  tamano?: 'S' | 'M' | 'L'
  media?: boolean
  filas?: Fila[]
  dato?: string
  ocultarVacio?: boolean
  puntos?: string[]
  porFila?: number
  firmas?: Firma[]
}

export interface Contenido {
  encabezadoEnCadaHoja: boolean
  bloques: Bloque[]
}

/** Cuándo se usa el formato y lo que se puede poner en su hoja */
export interface Proceso {
  clave: string
  nombre: string
  datos: { nombre: string; datos: Record<string, string> }[]
  firmas: Record<string, string>
  tablas: Record<string, string>
  lista: boolean
  fotos: boolean
  requisitos: { nombre: string; sirven: string[] }[]
}

export interface VersionPublicada {
  /** 0: la de origen */
  id: number
  version: string
  codigo: string
  aprobacion: string | null
  nota: string
  publicadoPor: string | null
  desde: string | null
}

/** Lo que se está armando y aún no se publica */
export interface Borrador {
  codigo: string
  titulo: string
  logo: string | null
  logoImagen: string
  contenido: Contenido
}

export interface DetalleDeFormato extends Omit<ResumenDeFormato, 'conBorrador'>, Borrador {
  codigoObligatorio: boolean
  /** Lo creó TI: se le puede cambiar el nombre, archivar o eliminar */
  propio: boolean
  equipos: string
  /** El formato que dejaría de usarse al publicar este */
  reemplaza: string | null
  archivable: boolean
  versionId: number
  aprobacion: string | null
  /** null en el Excel */
  proceso: Proceso | null
  borrador: (Borrador & { desde: number; guardadoPor: string | null; guardadoEn: string }) | null
  versiones: VersionPublicada[]
}

export const EQUIPOS: Record<string, string> = {
  TODOS: 'Todos los equipos',
  COMPUTO: 'Solo computadoras',
  MOVIL: 'Solo celulares',
  CONECTIVIDAD: 'Solo equipos de red',
  PERIFERICO: 'Solo periféricos',
}

export interface RevisionDeExcel {
  codigo: string | null
  version: string | null
  aprobacion: string | null
  completo: boolean
  lugares: { nombre: string; encontrado: boolean; ayuda: string }[]
  html: string | null
}

export interface BusquedaFormatos {
  f?: string
}

export const validarBusquedaFormatos = (b: Record<string, unknown>): BusquedaFormatos => ({
  f: typeof b.f === 'string' ? b.f : undefined,
})

const soloBorrador = ({ codigo, titulo, logo, logoImagen, contenido }: Borrador): Borrador => ({
  codigo,
  titulo,
  logo,
  logoImagen,
  contenido,
})

/** Desde donde se sigue: lo guardado sin publicar o, si no hay, lo que se usa */
export const borradorDe = (d: DetalleDeFormato): Borrador => soloBorrador(d.borrador ?? d)

/** Lo que se manda al servidor */
export const paraEnviar = ({ codigo, titulo, logo, contenido }: Borrador) => ({
  codigo,
  titulo,
  logo,
  contenido,
})

/** Sin el orden de las claves ni lo que está apagado: el servidor las devuelve a su manera */
const canonico = (valor: unknown): string =>
  JSON.stringify(valor, (_, v: unknown) =>
    v && typeof v === 'object' && !Array.isArray(v)
      ? Object.fromEntries(
          Object.entries(v)
            .filter(([, x]) => x !== null && x !== undefined && x !== false)
            .sort(([x], [y]) => (x < y ? -1 : 1)),
        )
      : v,
  )

export const iguales = (a: Borrador, b: Borrador) =>
  a === b || canonico(paraEnviar(a)) === canonico(paraEnviar(b))

const DATO = /\{([^{}]*)\}/g

/** Todo lo que se puede poner en un proceso, sin sus grupos */
export const datosDe = (p: Proceso): Record<string, string> =>
  Object.assign({}, ...p.datos.map((g) => g.datos)) as Record<string, string>

/** Lo que el formato debe llevar y si ya lo lleva (lo mismo que revisa el servidor al publicar) */
export function requisitos(p: Proceso, c: Contenido): { nombre: string; listo: boolean }[] {
  const usa = new Set<string>()
  for (const b of c.bloques) {
    for (const m of (b.texto ?? '').matchAll(DATO)) usa.add(`dato:${m[1]}`)
    b.filas?.forEach((f) => usa.add(`dato:${f.dato}`))
    b.firmas?.forEach((f) => usa.add(`firma:${f.quien}`))
    if (b.dato) usa.add(`${b.tipo === 'sistema' ? 'tabla' : 'dato'}:${b.dato}`)
  }
  return p.requisitos.map((r) => ({ nombre: r.nombre, listo: r.sirven.some((s) => usa.has(s)) }))
}

/** El primer bloque que quedó a medias, para llevar ahí a quien quiere publicar */
export function porCompletar(c: Contenido): { indice: number; motivo: string } | null {
  for (const [indice, b] of c.bloques.entries()) {
    const motivo =
      (b.tipo === 'parrafo' || b.tipo === 'subtitulo') && !b.texto?.trim()
        ? 'Hay un texto vacío.'
        : b.tipo === 'datos' && !b.filas?.length
          ? 'La tabla no tiene filas.'
          : b.tipo === 'datos' && b.filas?.some((f) => !f.etiqueta.trim())
            ? 'Hay una fila sin nombre.'
            : b.tipo === 'lista' && (!b.puntos?.length || b.puntos.some((x) => !x.trim()))
              ? 'Hay un punto vacío en el check list.'
              : b.tipo === 'lista' && new Set(b.puntos).size < (b.puntos?.length ?? 0)
                ? 'Hay dos puntos iguales en el check list.'
                : b.tipo === 'firmas' && !b.firmas?.length
                  ? 'No firma nadie.'
                  : null
    if (motivo) return { indice, motivo }
  }
  return null
}

// ── Cambiar la hoja ──────────────────────────────────────────────────────────

/** Pasa un elemento al hueco `hasta` (0 es antes del primero) */
export function mover<T>(lista: T[], desde: number, hasta: number): T[] {
  const nueva = [...lista]
  const [elemento] = nueva.splice(desde, 1)
  nueva.splice(hasta > desde ? hasta - 1 : hasta, 0, elemento)
  return nueva
}

/** Lleva una firma a otro lugar; si ya había una ahí, se intercambian */
export const llevarFirma = (firmas: Firma[], indice: number, lugar: number): Firma[] =>
  firmas.map((f, i) =>
    i === indice ? { ...f, lugar } : f.lugar === lugar ? { ...f, lugar: firmas[indice].lugar } : f,
  )

export const LUGARES = [
  'Izquierda',
  'Centro',
  'Derecha',
  'Abajo izquierda',
  'Abajo centro',
  'Abajo derecha',
]

/** Agrega a alguien que aún no firma, en el lugar indicado o en el primero libre */
export function agregarFirma(p: Proceso, firmas: Firma[], lugar?: number): Firma[] {
  const donde = lugar ?? [0, 2, 1, 3, 5, 4].find((l) => !firmas.some((f) => f.lugar === l))
  if (donde === undefined) return firmas
  const quien =
    Object.keys(p.firmas).find((q) => !firmas.some((f) => f.quien === q)) ??
    Object.keys(p.firmas)[0]
  return [...firmas, { quien, texto: quien === 'huella' ? '' : 'Firma:', lugar: donde }]
}

/** Lo que se puede agregar a la hoja de este proceso */
export function bloquesPosibles(p: Proceso): { nombre: string; crear: () => Bloque }[] {
  const datos = datosDe(p)
  const observaciones = 'observaciones' in datos
  return [
    {
      nombre: 'Párrafo',
      crear: () => ({ tipo: 'parrafo', texto: '', alineacion: 'justificado', tamano: 'M' }),
    },
    {
      nombre: 'Subtítulo',
      crear: () => ({ tipo: 'subtitulo', texto: '', alineacion: 'izquierda' }),
    },
    {
      nombre: 'Tabla de datos',
      crear: () => ({
        tipo: 'datos',
        texto: 'Datos del equipo',
        filas: ['marca', 'modelo', 'serie']
          .filter((d) => d in datos)
          .map((d) => ({ etiqueta: `${datos[d]}:`, dato: d })),
      }),
    },
    ...(p.lista
      ? [
          {
            nombre: 'Check list',
            crear: (): Bloque => ({ tipo: 'lista', texto: 'Check list', puntos: [''] }),
          },
        ]
      : []),
    {
      nombre: observaciones ? 'Observaciones' : 'Recuadro',
      crear: () => ({
        tipo: 'recuadro',
        texto: observaciones ? 'Observaciones:' : '',
        dato: observaciones ? 'observaciones' : Object.keys(datos).at(-1),
      }),
    },
    ...Object.entries(p.tablas).map(([dato, nombre]) => ({
      nombre,
      crear: (): Bloque => ({ tipo: 'sistema', dato }),
    })),
    ...(p.fotos ? [{ nombre: 'Fotos', crear: (): Bloque => ({ tipo: 'fotos', porFila: 2 }) }] : []),
    { nombre: 'Firmas', crear: () => ({ tipo: 'firmas', firmas: agregarFirma(p, []) }) },
    { nombre: 'Salto de hoja', crear: () => ({ tipo: 'salto' }) },
  ]
}

const NOMBRES: Record<TipoDeBloque, string> = {
  parrafo: 'Párrafo',
  subtitulo: 'Subtítulo',
  datos: 'Tabla de datos',
  lista: 'Check list',
  recuadro: 'Recuadro',
  fotos: 'Fotos',
  firmas: 'Firmas',
  sistema: 'Tabla del sistema',
  salto: 'Salto de hoja',
}

export const nombreDelBloque = (p: Proceso, b: Bloque): string =>
  (b.tipo === 'sistema' && b.dato && p.tablas[b.dato]) || NOMBRES[b.tipo]

/** Los que pueden ir a media hoja, al lado de otro */
export const puedeSerMedia = (b: Bloque) =>
  ['parrafo', 'datos', 'lista', 'recuadro', 'sistema'].includes(b.tipo)

/** "03" → "04"; si no es un número, la escribe quien publica */
export function siguienteVersion(version: string): string {
  return /^\d+$/.test(version) ? String(Number(version) + 1).padStart(version.length, '0') : ''
}

/** Hoy en la hora local, como lo pide un campo de fecha */
export function hoy(): string {
  const d = new Date()
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`
}
