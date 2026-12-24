/** Calidad de datos: lo que está mal o falta en el inventario, por urgencia, para corregirlo ahí mismo */
export const API_CALIDAD = '/api/inventario/calidad-datos'
export const API_SIN_ACTA = `${API_CALIDAD}/sin-acta`
export const API_SIN_EQUIPO = `${API_CALIDAD}/no-requieren-equipo`

export type Moneda = 'PEN' | 'USD'

export interface ModeloSinPrecio {
  modeloId: number
  nombre: string
  fabricante: string | null
  tipo: string | null
  equipos: number
  /** El promedio de sus últimas compras */
  sugerido: number | null
  monedaSugerida: Moneda | null
  compras: number
}

export interface PrecioPorRevisar {
  modeloId: number
  nombre: string
  fabricante: string | null
  tipo: string | null
  precio: number
  moneda: Moneda
  revisadoEn: string | null
  equipos: number
}

/** GET /calidad-datos?completo=true: las listas enteras (sin acta y MAC tienen su propio listado) */
export interface ResumenCalidad {
  macs: number
  series: { serie: string; equipos: { id: number; etiqueta: string; estado: string }[] }[]
  licencias: {
    id: number
    nombre: string
    instalaciones: number
    puestos: number
    exceso: number
  }[]
  totalSinActa: number
  software: { tipo: string; registros: { id: number; nombre: string; version: string | null }[] }[]
  diasParaFirmar: number
  modelosSinFoto: {
    id: number
    nombre: string
    fabricante: string | null
    tipo: string | null
    equipos: number
  }[]
  sinAccesoRemoto: { id: number; etiqueta: string; tipo: string | null; persona: string | null }[]
  areasSinGerente: { id: number; nombre: string }[]
  personasDuplicadas: { nombre: string; personas: number }[]
  asignadosSinPersona: {
    asignacionId: number
    etiqueta: string
    tipo: string | null
    desde: string | null
  }[]
  cesadosConEquipos: {
    personaId: number
    nombre: string
    documento: string | null
    equipos: number
  }[]
  ingresosSinEquipo: {
    personaId: number
    nombre: string
    cargo: string | null
    desde: string | null
  }[]
  totalNoRequierenEquipo: number
  devolucionesSinInforme: {
    asignacionId: number
    etiqueta: string
    persona: string | null
    devuelto: string
    recibidoPor: string | null
  }[]
  preciosPorRevisar: PrecioPorRevisar[]
  modelosSinPrecio: ModeloSinPrecio[]
  reservasPorRevisar: {
    equipoId: number
    etiqueta: string
    tipo: string | null
    persona: string | null
    paraQue: string | null
    hasta: string | null
  }[]
}

/** Una nota corta de equipos fijos que parece un lugar, con los equipos que la tienen en esa sede */
export interface NotaDeUbicacion {
  sedeId: number
  sede: string
  nombre: string
  equipos: number
  detalle: { etiqueta: string; descripcion: string | null }[]
}

export interface SugerenciasUbicacion {
  sugerencias: NotaDeUbicacion[]
  fijosSinUbicacion: number
}

export type ClaveRevision =
  | 'cesados'
  | 'informes'
  | 'actas'
  | 'reservas'
  | 'sin-persona'
  | 'series'
  | 'macs'
  | 'personas'
  | 'licencias'
  | 'software'
  | 'ingresos'
  | 'areas'
  | 'remoto'
  | 'precios'
  | 'sin-precio'
  | 'ubicaciones'
  | 'fotos'

export interface Revision {
  id: ClaveRevision
  grupo: 'Urgente' | 'Corregir' | 'Completar'
  titulo: string
  detalle: string
  total: (r: ResumenCalidad, ubicaciones: SugerenciasUbicacion | undefined) => number
}

/** En el orden en que conviene atenderlas */
export const REVISIONES: Revision[] = [
  {
    id: 'cesados',
    grupo: 'Urgente',
    titulo: 'Cesados con equipos',
    detalle:
      'Dejaron la empresa y aún tienen equipos asignados: recupéralos y registra su devolución.',
    total: (r) => r.cesadosConEquipos.length,
  },
  {
    id: 'informes',
    grupo: 'Urgente',
    titulo: 'Averías sin informe',
    detalle: 'Su acta de devolución no se puede firmar hasta que tengan el informe técnico.',
    total: (r) => r.devolucionesSinInforme.length,
  },
  {
    id: 'actas',
    grupo: 'Urgente',
    titulo: 'Sin acta firmada',
    detalle: 'Equipos asignados hace más de una semana sin acta firmada.',
    total: (r) => r.totalSinActa,
  },
  {
    id: 'reservas',
    grupo: 'Urgente',
    titulo: 'Reservas por revisar',
    detalle: 'Reservados sin saber para quién, o con la reserva vencida: entrégalos o libéralos.',
    total: (r) => r.reservasPorRevisar.length,
  },
  {
    id: 'sin-persona',
    grupo: 'Corregir',
    titulo: 'Asignados sin persona',
    detalle: 'Figuran asignados pero no se sabe a quién: no se pueden devolver ni transferir.',
    total: (r) => r.asignadosSinPersona.length,
  },
  {
    id: 'series',
    grupo: 'Corregir',
    titulo: 'Series repetidas',
    detalle: 'El mismo número de serie en más de un equipo: uno de ellos está mal escrito.',
    total: (r) => r.series.length,
  },
  {
    id: 'macs',
    grupo: 'Corregir',
    titulo: 'MAC por corregir',
    detalle: 'Repetidas en otro equipo o incompletas.',
    total: (r) => r.macs,
  },
  {
    id: 'personas',
    grupo: 'Corregir',
    titulo: 'Personas duplicadas',
    detalle: 'El mismo nombre en más de una persona: suele ser la misma con un documento errado.',
    total: (r) => r.personasDuplicadas.length,
  },
  {
    id: 'licencias',
    grupo: 'Corregir',
    titulo: 'Licencias excedidas',
    detalle: 'Más instalaciones que puestos: falta registrar licencias o sobran instalaciones.',
    total: (r) => r.licencias.length,
  },
  {
    id: 'software',
    grupo: 'Corregir',
    titulo: 'Software repetido',
    detalle: 'El mismo software escrito distinto: conviene dejar uno solo.',
    total: (r) => r.software.length,
  },
  {
    id: 'ingresos',
    grupo: 'Completar',
    titulo: 'Ingresos sin equipo',
    detalle: 'Entraron en los últimos 30 días y aún no tienen equipo.',
    total: (r) => r.ingresosSinEquipo.length,
  },
  {
    id: 'areas',
    grupo: 'Completar',
    titulo: 'Áreas sin gerente',
    detalle: 'Les falta quién dé la última aprobación a sus solicitudes.',
    total: (r) => r.areasSinGerente.length,
  },
  {
    id: 'remoto',
    grupo: 'Completar',
    titulo: 'Sin acceso remoto',
    detalle: 'Computadoras asignadas a las que TI no se puede conectar para ayudar.',
    total: (r) => r.sinAccesoRemoto.length,
  },
  {
    id: 'sin-precio',
    grupo: 'Completar',
    titulo: 'Modelos sin precio',
    detalle: 'Al asignar sus equipos no se propone precio de reposición.',
    total: (r) => r.modelosSinPrecio.length,
  },
  {
    id: 'precios',
    grupo: 'Completar',
    titulo: 'Precios por revisar',
    detalle: 'Precios de reposición puestos o confirmados hace un año o más.',
    total: (r) => r.preciosPorRevisar.length,
  },
  {
    id: 'ubicaciones',
    grupo: 'Completar',
    titulo: 'Fijos sin ubicación',
    detalle: 'Impresoras, PC y otros equipos fijos que no dicen en qué lugar de la sede están.',
    total: (_, u) => u?.fijosSinUbicacion ?? 0,
  },
  {
    id: 'fotos',
    grupo: 'Completar',
    titulo: 'Modelos sin foto',
    detalle: 'Sus equipos salen sin imagen. Los de más equipos van primero.',
    total: (r) => r.modelosSinFoto.length,
  },
]

export interface BusquedaCalidad {
  /** La revisión abierta */
  r?: ClaveRevision
  q?: string
  pagina?: number
}

export function validarBusquedaCalidad(b: Record<string, unknown>): BusquedaCalidad {
  const pagina = Number(b.pagina)
  return {
    // Los avisos de precios ya enviados llegan con ?seccion=precios
    r: REVISIONES.find((x) => x.id === (b.r ?? b.seccion))?.id,
    q: b.q != null && String(b.q).trim() ? String(b.q) : undefined,
    pagina: Number.isInteger(pagina) && pagina > 1 ? pagina : undefined,
  }
}

/** Sin tildes ni mayúsculas, para que "logistica" encuentre "LOGÍSTICA" */
export const normalizar = (texto: string) =>
  texto
    .normalize('NFD')
    .replace(/\p{Diacritic}/gu, '')
    .toLowerCase()

/** Las filas cuyo texto contiene todas las palabras buscadas */
export function filtrar<T>(filas: T[], texto: (fila: T) => string, buscado?: string): T[] {
  const palabras = normalizar(buscado ?? '')
    .split(/\s+/)
    .filter(Boolean)
  if (!palabras.length) return filas
  return filas.filter((f) => {
    const t = normalizar(texto(f))
    return palabras.every((p) => t.includes(p))
  })
}

export const dinero = (monto: number, moneda: string | null) =>
  `${moneda === 'USD' ? 'US$' : 'S/'} ${monto.toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`

/** Una laptop o PC de menos de S/ 100 (o su equivalente aproximado en dólares) es un precio mal registrado */
const MINIMO_CREIBLE: Record<Moneda, number> = { PEN: 100, USD: 30 }

export const esPrecioDudoso = (
  tipo: string | null,
  monto: number | null,
  moneda: string | null,
): boolean =>
  monto !== null &&
  ['laptop', 'pc'].includes((tipo ?? '').trim().toLowerCase()) &&
  monto < MINIMO_CREIBLE[moneda === 'USD' ? 'USD' : 'PEN']

/** Los que se pueden guardar de una vez: con precio sugerido y que no parece un error */
export const conSugeridoCreible = (modelos: ModeloSinPrecio[]) =>
  modelos.filter(
    (m) => m.sugerido !== null && !esPrecioDudoso(m.tipo, m.sugerido, m.monedaSugerida),
  )

/** Una asignación vigente sin acta de entrega firmada */
export interface SinActa {
  id: number
  equipo: string
  persona: string | null
  fechaAsignacion: string
  /** El estado de su última acta, o null si nunca tuvo */
  acta: 'PENDIENTE' | 'RECHAZADO' | null
  codigoActa: string | null
  actaId: number | null
  tipoAsignacion: string | null
  precioReposicion: number | null
  monedaReposicion: string | null
  precioCompra: number | null
  monedaCompra: string | null
  precioModelo: number | null
  monedaModelo: string | null
  tipo: string | null
}

export const TIPOS_DE_ENTREGA = [
  { valor: 'ASIGNACION_DIRECTA', titulo: 'Asignación directa' },
  { valor: 'PRESTAMO_TEMPORAL', titulo: 'Préstamo temporal' },
  { valor: 'CAMBIO_EQUIPO', titulo: 'Cambio de equipo' },
]

export interface PropuestaDeActa {
  tipo: string
  precio: number | null
  moneda: Moneda
  /** De dónde sale el precio, para decirlo debajo */
  origen: string
}

/**
 * Lo que se propone para el acta: el precio que ya tiene la asignación; si no, el del modelo; y si tampoco, el de
 * compra, salvo que sea dudoso: ese no se propone, hay que escribirlo.
 */
export function propuestaDeActa(f: SinActa): PropuestaDeActa {
  const tipo = TIPOS_DE_ENTREGA.some((t) => t.valor === f.tipoAsignacion)
    ? f.tipoAsignacion!
    : 'ASIGNACION_DIRECTA'
  const moneda = (m: string | null): Moneda => (m === 'USD' ? 'USD' : 'PEN')
  if (f.precioReposicion !== null) {
    return {
      tipo,
      precio: f.precioReposicion,
      moneda: moneda(f.monedaReposicion),
      origen: 'El que ya tenía la asignación.',
    }
  }
  if (f.precioModelo !== null) {
    return {
      tipo,
      precio: f.precioModelo,
      moneda: moneda(f.monedaModelo),
      origen: 'El precio de reposición de su modelo.',
    }
  }
  if (f.precioCompra !== null && !esPrecioDudoso(f.tipo, f.precioCompra, f.monedaCompra)) {
    return {
      tipo,
      precio: f.precioCompra,
      moneda: moneda(f.monedaCompra),
      origen: 'Su modelo no tiene precio de reposición: se propone el de compra.',
    }
  }
  return {
    tipo,
    precio: null,
    moneda: 'PEN',
    origen:
      f.precioCompra !== null
        ? `Su compra dice ${dinero(f.precioCompra, f.monedaCompra)}, que parece un error: escribe el precio.`
        : 'Ni el modelo ni la compra tienen precio: escríbelo si lo sabes.',
  }
}

export type PrecioEnBloque = 'MODELO' | 'COMPRA' | 'FIJO'

/** Al generar varias: las que saldrían con un precio de compra dudoso (el servidor lo usaría tal cual) */
export const conCompraDudosa = (filas: SinActa[], precio: PrecioEnBloque) =>
  precio === 'FIJO'
    ? []
    : filas.filter(
        (f) =>
          (precio === 'COMPRA' || f.precioModelo === null) &&
          esPrecioDudoso(f.tipo, f.precioCompra, f.monedaCompra),
      )

/** Al generar varias: las que irían sin precio, porque no lo hay donde se eligió buscarlo */
export const sinPrecioEnBloque = (filas: SinActa[], precio: PrecioEnBloque) =>
  precio === 'FIJO'
    ? []
    : filas.filter(
        (f) => f.precioCompra === null && (precio === 'COMPRA' || f.precioModelo === null),
      )

export interface EquipoConMac {
  id: number
  etiqueta: string
  tipoActivo: string | null
  modelo: string | null
  macWifi: string | null
  macEthernet: string | null
  problemas: {
    campo: 'macWifi' | 'macEthernet'
    tipo: 'incompleta' | 'duplicada'
    con: string[] | null
  }[]
}

export const problemaDeMac = (p: EquipoConMac['problemas'][number]) =>
  p.tipo === 'duplicada' ? `La misma que ${(p.con ?? []).join(', ')}` : 'No tiene 12 caracteres'
