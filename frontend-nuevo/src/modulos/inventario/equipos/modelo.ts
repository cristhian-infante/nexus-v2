import type { Restauracion } from '@/modulos/configuracion/seguridad/modelo'
import type { PlazoTicket } from '@/modulos/soporte/tickets/modelo'
import { fecha } from '@/nucleo/formato'

/** Tipos de la API de equipos (EquipoDtos y EquipoConsultas del backend) que usa la nueva versión. */

export const API_EQUIPOS = '/api/inventario/equipos'

export type EstadoEquipo =
  | 'DISPONIBLE'
  | 'ASIGNADO'
  | 'RESERVADO'
  | 'INOPERATIVO'
  | 'EN_MANTENIMIENTO'
  | 'EN_REPARACION'
  | 'INACTIVO'

export interface Referencia {
  id: number
  nombre: string
}

export interface FilaEquipo {
  id: number
  etiqueta: string
  numeroSerie: string | null
  estado: EstadoEquipo
  tipoActivo: string | null
  fabricante: string | null
  modelo: string | null
  empresa: string | null
  sede: string | null
  asignadoA: string | null
  asignadoDni: string | null
  asignadoDesde: string | null
  asignacionId: number | null
  /** Por su compra (alquiler) o porque su empresa no pertenece al holding */
  alquilado: boolean
  /** Tiene un caso de garantía abierto (está con el proveedor) */
  enGarantia: boolean
  /** Por qué está en su estado (el último cambio a ese estado) */
  motivoEstado: { motivo: string | null; por: string | null; desde: string | null } | null
  /** La reserva abierta: para quién y hasta cuándo */
  reserva: {
    persona: string | null
    paraQue: string
    hasta: string | null
    vencida: boolean
  } | null
  /** El lugar dentro de la sede (equipos fijos: impresoras, PCs…) */
  ubicacion: string | null
  fijo: boolean
}

/** Cuántos equipos hay por opción de cada filtro, con la búsqueda y los demás filtros (GET /facetas) */
export interface FacetasEquipo {
  tipos: Record<string, number>
  fabricantes: Record<string, number>
  modelos: Record<string, number>
  empresas: Record<string, number>
  sedes: Record<string, number>
  estados: Record<string, number>
  modalidades: Record<string, number>
}

/** Los catálogos de los filtros (GET /opciones; incluye catálogos inactivos) */
export interface OpcionesEquipo {
  tiposActivo: (Referencia & { categoria?: CategoriaActivo })[]
  /** tipoActivoIds: los tipos que fabrica (para elegir primero el fabricante y luego el tipo) */
  fabricantes: (Referencia & { tipoActivoIds?: number[] })[]
  modelos: (Referencia & { fabricanteId?: number; tipoActivoId?: number; tieneImagen?: boolean })[]
  /** perteneceHolding: sus equipos son comprados; los de una externa, alquilados */
  empresas: (Referencia & { perteneceHolding?: boolean })[]
  sedes: Referencia[]
  sistemasOperativos?: Referencia[]
}

export type CategoriaActivo = 'COMPUTO' | 'MOVIL' | 'CONECTIVIDAD' | 'PERIFERICO'

/** Qué datos de red y sistema lleva cada categoría (los mismos del servidor y de la versión actual) */
export const DATOS_POR_CATEGORIA: Record<
  CategoriaActivo,
  ('ip' | 'macWifi' | 'macEthernet' | 'pc' | 'dominio' | 'sistemaOperativo')[]
> = {
  COMPUTO: ['ip', 'macWifi', 'macEthernet', 'pc', 'dominio', 'sistemaOperativo'],
  MOVIL: ['macWifi', 'sistemaOperativo'],
  CONECTIVIDAD: ['ip', 'macWifi', 'macEthernet'],
  PERIFERICO: ['ip', 'macWifi', 'macEthernet'],
}

/** La ficha del equipo (GET /{etiqueta}, EquipoDtos.Detalle): la usan la vista rápida y la ficha completa */
export interface DetalleEquipo {
  id: number
  etiqueta: string
  estado: EstadoEquipo
  /** A qué estados puede pasar a mano */
  estadosSiguientes: EstadoEquipo[]
  tipoActivo: Referencia | null
  fabricante: Referencia | null
  modelo: Referencia | null
  empresa: Referencia | null
  sede: Referencia | null
  alquilado: boolean
  enGarantia: boolean
  /** MOVIL, COMPUTO… decide qué datos tiene sentido mostrar */
  categoriaActivo: string | null
  numeroSerie: string | null
  imei2: string | null
  color: string | null
  nombrePc: string | null
  ip: string | null
  macWifi: string | null
  macEthernet: string | null
  nombreUsuarioPc: string | null
  dominio: string | null
  vpn: string | null
  osLicenciado: boolean
  ultimoMantenimiento: string | null
  notasCondicion: string | null
  /** Clave del programa (Anydesk, Rustdesk…) y su código */
  accesosRemotos: { herramienta: string; codigo: string }[]
  sistemaOperativo: { id: number; nombre: string; esAntivirus: boolean } | null
  aplicaciones: { id: number; nombre: string; esAntivirus: boolean }[]
  especificaciones: {
    cpu: string | null
    ramGb: number | null
    discoDuroGb: number | null
    tipoDiscoDuro: string | null
    ssdGb: number | null
    gpu: string | null
    motherboard: string | null
  } | null
  asignacionActual: { id: number; persona: string | null; dni: string | null; desde: string } | null
  imagen: { fuente: 'EQUIPO' | 'MODELO'; url: string } | null
  /** Para quién está reservado (null si no lo está) */
  reserva: ReservaDelEquipo | null
  /** Del más reciente al más antiguo */
  historialDeEstados: CambioDeEstado[]
  /** De la más reciente a la más antigua */
  historialDeAsignaciones: AsignacionPasada[]
  /** Informes de mantenimiento, del más reciente al más antiguo */
  historialDeMantenimientos: MantenimientoDelEquipo[]
  creadoEn: string | null
  actualizadoEn: string | null
}

export interface CambioDeEstado {
  estadoAnterior: string | null
  estadoNuevo: string
  motivo: string | null
  fecha: string
  usuario: string | null
  /** La baja: su informe (el código va al final del motivo) */
  informeBajaId: number | null
  informeBajaCodigo: string | null
}

export interface AsignacionPasada {
  id: number
  persona: string | null
  dni: string | null
  desde: string
  hasta: string | null
  tipo: string | null
  motivoDevolucion: string | null
  /** El informe técnico de la devolución por avería (null si no tiene) */
  informeOrigen?: 'REDACTADO' | 'SUBIDO' | null
  informeValidacion?: 'PENDIENTE' | 'VALIDADO' | 'RECHAZADO' | null
  /** TI decidió seguir sin él */
  sinInformeTecnico?: boolean
  actas: {
    id: number
    codigo: string
    tipo: 'ENTREGA' | 'DEVOLUCION' | 'VENTA'
    estado: keyof typeof ESTADO_DE_ACTA
  }[]
}

export interface MantenimientoDelEquipo {
  id: number
  codigo: string | null
  tipo: string
  fecha: string
  tecnico: string | null
  estado: keyof typeof ESTADO_DE_MANTENIMIENTO
  programacion: string
}

/** Las líneas (chips) del equipo: un celular muestra su número (GET /{etiqueta}/lineas) */
export interface LineaDelEquipo {
  id: number
  numero: string
  operador: string | null
  operadorLogoUrl: string | null
  plan: string | null
  estado: string
}

/** Dónde está dentro de su sede (GET /{etiqueta}/ubicacion) */
export interface UbicacionDelEquipo {
  id: number | null
  nombre: string | null
  fijo: boolean
  sedeId: number | null
  estado: string | null
  enUso: boolean
  conPersona: boolean
}

/** El checklist de configuraciones del equipo, el mismo del acta de entrega (GET/PUT /{etiqueta}/configuraciones) */
export interface ConfiguracionesDelEquipo {
  items: { clave: string; texto: string; marcado: boolean }[]
  fechaVerificacion: string | null
  verificadoPor: string | null
  /** El acta de entrega de donde sale (si lo último no lo marcó TI en la ficha) */
  acta: string | null
}

/** De qué compra o alquiler salió y qué licencias usa (GET /{etiqueta}/adquisicion) */
export interface AdquisicionDelEquipo {
  compra: {
    id: number
    tipo: 'COMPRA' | 'ALQUILER' | string
    numeroDocumento: string
    fecha: string
    proveedor: string
    moneda: string
    precio: number | null
    garantiaMeses: number | null
    garantiaHasta: string | null
    garantiaVigente: boolean
    observaciones: string | null
  } | null
  ultimoMantenimiento: string | null
  licencias: {
    software: string
    licenciaId: number | null
    tipo: string | null
    fechaVencimiento: string | null
    vigencia: string | null
  }[]
}

/** Una foto de evidencia del equipo (GET /{etiqueta}/evidencias) */
export interface Evidencia {
  id: number
  categoria: string
  tipoEvento: string
  nombreOriginal: string | null
  mimeType: string | null
  tamanoBytes: number | null
  notas: string | null
  creadoEn: string
  creadoPor: string | null
  /** La marcada para representar al equipo (una como máximo); sin ninguna se ve la foto de su modelo */
  esPerfil: boolean
}

/** Los formatos que el navegador muestra: una HEIC no sirve de perfil */
export const sirveDePerfil = (mimeType: string | null) =>
  ['image/jpeg', 'image/png', 'image/webp'].includes(mimeType ?? '')

/** Qué muestra la foto (Evidencias.CATEGORIAS del backend) */
export const CATEGORIAS_EVIDENCIA: Record<string, string> = {
  FRONTAL: 'Frontal',
  TRASERA: 'Trasera',
  LATERAL: 'Lateral',
  TECLADO: 'Teclado',
  PANTALLA: 'Pantalla',
  NUMERO_SERIE: 'N° de serie',
  DEFECTO: 'Defecto',
  OTRO: 'Otro',
}

/** Cuándo se tomó (Evidencias.EVENTOS; SOPORTE lo ponen las fotos de una atención de soporte) */
export const EVENTOS_EVIDENCIA: Record<string, string> = {
  REGISTRO_INICIAL: 'Registro inicial',
  ENTREGA: 'Entrega',
  DEVOLUCION: 'Devolución',
  MANTENIMIENTO: 'Mantenimiento',
  BAJA: 'Baja',
  INSPECCION: 'Inspección',
  SOPORTE: 'Soporte',
}

/** Los eventos que se eligen al subir fotos a mano */
export const EVENTOS_AL_SUBIR = [
  'INSPECCION',
  'REGISTRO_INICIAL',
  'ENTREGA',
  'DEVOLUCION',
  'MANTENIMIENTO',
  'BAJA',
] as const

/** Las fotos que todo equipo debería tener: si falta alguna, se avisa */
export const CATEGORIAS_SUGERIDAS = ['FRONTAL', 'TRASERA', 'NUMERO_SERIE'] as const

/** Fotos como máximo por categoría y evento (Evidencias.MAXIMO_POR_CATEGORIA) */
export const MAXIMO_POR_CATEGORIA = 2

/** Una atención de soporte del equipo: la de un ticket resuelto o la registrada directo (sin ticket) */
export interface AtencionEquipo {
  id: number | null
  ticketId: number | null
  codigo: string | null
  titulo: string | null
  estado: string | null
  estadoEtiqueta: string | null
  problema: string
  solucion: string | null
  tecnico: string | null
  fecha: string | null
  /** Ids de sus fotos (evidencias del equipo) */
  fotos: number[]
}

/** Fotos como máximo por atención de soporte */
export const MAXIMO_FOTOS_ATENCION = 5

/** Un caso de garantía con el proveedor (GET /{etiqueta}/garantias) */
/** Un ticket abierto del equipo (GET …/tickets-abiertos): en espera, en atención o esperando al usuario */
export interface TicketAbierto {
  id: number
  codigo: string
  titulo: string
  estado: 'nuevo' | 'en_progreso' | 'esperando_usuario'
  estadoEtiqueta: string
  prioridad: 'baja' | 'media' | 'alta' | 'critica'
  prioridadEtiqueta: string
  creador: string | null
  asignado: string | null
  creadoEn: string
  sla: PlazoTicket | null
}

/** El plazo de un ticket se escribe igual en el equipo y en el ticket */
export { plazoDelTicket } from '@/modulos/soporte/tickets/modelo'

/** Una visita del técnico (o una devolución) dentro del caso: qué hizo y, si no quedó solucionado, qué faltó */
export interface VisitaGarantia {
  id: number
  fecha: string
  detalle: string
  solucionado: boolean
  pendienteTipo?: 'PIEZA' | 'VISITA' | 'OTRO' | null
  pendiente?: string | null
  fechaEstimada?: string | null
  tieneFormato?: boolean
  registradoPor?: string | null
}

export interface CasoGarantia {
  id: number
  proveedor: string
  numeroCaso: string | null
  falla: string
  fechaReporte: string
  fechaEnvio: string | null
  fechaDevolucion: string | null
  etapa: 'REPORTADO' | 'ENVIADO' | 'CERRADO'
  resultado: 'REPARADO' | 'REEMPLAZADO' | 'RECHAZADO' | null
  detalleResultado: string | null
  equipoReemplazo: string | null
  diasFuera: number
  /** Más de 15 días con el proveedor sin volver */
  demorado: boolean
  abiertoPor: string | null
  tieneFormato: boolean
  intervenciones?: VisitaGarantia[]
  /** Lo que falta para cerrar según la última intervención (solo casos abiertos) */
  pendiente: string | null
  pendienteTipo?: 'PIEZA' | 'VISITA' | 'OTRO' | null
  pendienteEstimada?: string | null
  contacto?: string | null
}

/** Lo que se propone al abrir un caso: el proveedor y la garantía de la última compra (GET …/garantias/propuesta) */
export interface PropuestaGarantia {
  proveedor: string | null
  contacto: string | null
  garantiaHasta: string | null
  garantiaVigente: boolean | null
  compra: string | null
}

/** Al cerrar un caso: si el proveedor lo reemplazó, el equipo nuevo y a quién asignarlo */
export interface CierreGarantia {
  caso: CasoGarantia
  equipoNuevo: string | null
  personaId: number | null
  personaBusqueda: string | null
}

export const RESULTADOS_GARANTIA: {
  valor: NonNullable<CasoGarantia['resultado']>
  titulo: string
  detalle: string
}[] = [
  {
    valor: 'REPARADO',
    titulo: 'Reparado',
    detalle: 'Sigue en uso; si se lo llevaron, vuelve a asignado o disponible.',
  },
  {
    valor: 'REEMPLAZADO',
    titulo: 'Reemplazado',
    detalle: 'Se registra el equipo nuevo y este pasa a inactivo.',
  },
  {
    valor: 'RECHAZADO',
    titulo: 'Rechazado',
    detalle: 'No lo cubrió la garantía; si se lo llevaron, vuelve inoperativo.',
  },
]

export const PENDIENTES_GARANTIA = [
  { valor: 'PIEZA', titulo: 'Una pieza' },
  { valor: 'VISITA', titulo: 'Otra visita' },
  { valor: 'OTRO', titulo: 'Otra cosa' },
] as const

export const RESULTADO_GARANTIA: Record<NonNullable<CasoGarantia['resultado']>, string> = {
  REPARADO: 'Reparado',
  REEMPLAZADO: 'Reemplazado',
  RECHAZADO: 'Rechazado',
}

/** Los programas de acceso remoto: su nombre y la dirección de su ícono (GET /herramientas-remotas) */
export interface ProgramasRemotos {
  nombres: Record<string, string>
  iconos: Record<string, string>
}

/** Un movimiento de la auditoría del equipo (GET /{etiqueta}/cambios) */
export interface MovimientoDelEquipo {
  id: number
  fecha: string
  accion: 'CREO' | 'EDITO' | 'ELIMINO' | 'RESTAURO'
  usuario: string
  tabla: string
  tablaNombre: string
  registro: string
  descripcion: string | null
  restauracion?: Restauracion | null
  cambios: {
    campo: string
    etiqueta: string
    antes: string | null
    despues: string | null
    oculto: boolean
  }[]
}

export const TIPO_DE_ACTA = {
  ENTREGA: 'Entrega',
  DEVOLUCION: 'Devolución',
  VENTA: 'Venta',
} as const

/** Por qué se devolvió (motivo_devolucion de la asignación y del acta) */
export const MOTIVOS_DEVOLUCION: Record<string, string> = {
  AVERIA: 'Avería',
  CESE: 'Finalización de contrato',
  ACTUALIZACION: 'Actualización / Reemplazo',
  PRESTAMO: 'Fin de préstamo',
  OTRO: 'Otro',
}

/** Cómo se asignó: "ASIGNACION_DIRECTA" → "Asignación directa" */
export const tipoDeAsignacion = (tipo: string) =>
  ({
    ASIGNACION_DIRECTA: 'Asignación directa',
    PRESTAMO: 'Préstamo',
    TRANSFERENCIA: 'Transferencia',
  })[tipo] ?? tipo.charAt(0) + tipo.slice(1).toLowerCase().replaceAll('_', ' ')

export const ESTADO_DE_ACTA = {
  PENDIENTE: 'Pendiente de firma',
  APROBADO: 'Firmada',
  RECHAZADO: 'Rechazada',
  SIN_FIRMA: 'Cerrada sin firma',
  EN_REVISION: 'En papel · por revisar',
  ANULADO: 'Anulada',
} as const

export const TIPO_DE_MANTENIMIENTO: Record<string, string> = {
  PREVENTIVO: 'Preventivo',
  CORRECTIVO: 'Correctivo',
  PREDICTIVO: 'Predictivo',
}

export const ESTADO_DE_MANTENIMIENTO = {
  PENDIENTE: 'Pendiente',
  POR_FIRMAR: 'Por firmar',
  FIRMADO: 'Firmado',
  RECHAZADO: 'Rechazado',
  SIN_FIRMA: 'Cerrado sin firma',
  CANCELADO: 'Cancelado',
} as const

export const ACCION_DE_AUDITORIA = {
  CREO: { nombre: 'Creó', punto: 'bg-emerald-500' },
  EDITO: { nombre: 'Editó', punto: 'bg-sky-500' },
  ELIMINO: { nombre: 'Eliminó', punto: 'bg-red-500' },
  RESTAURO: { nombre: 'Restauró', punto: 'bg-amber-500' },
} as const

/** Los programas que se abren con un enlace (lo registran en Windows al instalarse) */
const ENLACES_REMOTOS: Partial<Record<string, (id: string) => string>> = {
  anydesk: (id) => `anydesk:${id}`,
  rustdesk: (id) => `rustdesk://${id}`,
  teamviewer: (id) => `teamviewer10://control?device=${id}`,
}

/**
 * El enlace que abre AnyDesk, RustDesk o TeamViewer conectándose a ese código, o null si el programa no tiene uno.
 * Solo acepta un ID (letras, números, @ . _ -), así que el enlace no puede llevar otra cosa.
 */
export function enlaceRemoto(herramienta: string, codigo: string): string | null {
  const id = codigo.replace(/\s+/g, '')
  const enlace = ENLACES_REMOTOS[herramienta.toLowerCase().replace(/\s+/g, '')]
  return enlace && /^[A-Za-z0-9@._-]+$/.test(id) ? enlace(id) : null
}

/** Nombre visible del programa ("Anydesk" → "AnyDesk") */
export function nombreDelPrograma(herramienta: string, programas?: ProgramasRemotos): string {
  return (
    programas?.nombres[herramienta] ??
    { Anydesk: 'AnyDesk', Rustdesk: 'RustDesk', Teamviewer: 'TeamViewer' }[herramienta] ??
    herramienta
  )
}

/** "987 654 321" */
export const celular = (numero: string) =>
  /^\d{9}$/.test(numero) ? numero.replace(/(\d{3})(\d{3})(\d{3})/, '$1 $2 $3') : numero

export interface ReservaDelEquipo {
  id: number
  persona: { id: number; nombre: string | null; documento: string | null; cargo: string | null }
  paraQue: string
  paraQueTexto: string
  detalle: string | null
  hasta: string | null
  reservadoPor: string | null
  reservadoEn: string
  vencida: boolean
}

/** Para qué se reserva (Reservas.PARA_QUE del backend; la venta la pone el proceso de venta) */
export const PARA_QUE = [
  { valor: 'INGRESO', texto: 'Ingreso de personal' },
  { valor: 'REEMPLAZO', texto: 'Reemplazo de equipo' },
  { valor: 'PRESTAMO', texto: 'Préstamo' },
  { valor: 'VENTA', texto: 'Venta al colaborador' },
  { valor: 'OTRO', texto: 'Otro' },
]

/** Nombre y colores de cada estado (los mismos de la versión actual) */
export const ESTADOS: Record<EstadoEquipo, { nombre: string; punto: string }> = {
  DISPONIBLE: { nombre: 'Disponible', punto: 'bg-emerald-500' },
  ASIGNADO: { nombre: 'Asignado', punto: 'bg-sky-500' },
  RESERVADO: { nombre: 'Reservado', punto: 'bg-violet-500' },
  INOPERATIVO: { nombre: 'Inoperativo', punto: 'bg-red-600' },
  EN_MANTENIMIENTO: { nombre: 'En mantenimiento', punto: 'bg-amber-500' },
  EN_REPARACION: { nombre: 'En reparación', punto: 'bg-orange-600' },
  INACTIVO: { nombre: 'Inactivo', punto: 'bg-zinc-400' },
}

/** Los estados que piden motivo al cambiar (EstadoEquipo.PIDEN_MOTIVO del backend) */
export const PIDEN_MOTIVO: EstadoEquipo[] = [
  'RESERVADO',
  'INOPERATIVO',
  'INACTIVO',
  'EN_MANTENIMIENTO',
  'EN_REPARACION',
]

export const OPCIONES_MODALIDAD = [
  { valor: 'COMPRA', etiqueta: 'Compra' },
  { valor: 'ALQUILER', etiqueta: 'Alquiler' },
  { valor: 'SIN_REGISTRO', etiqueta: 'Sin registro de compra' },
]

/** "Laptop · Lenovo ThinkPad E14" */
export const descripcion = (e: {
  tipoActivo: string | null
  fabricante: string | null
  modelo: string | null
}) => [e.fabricante, e.modelo].filter(Boolean).join(' ') || e.tipoActivo || '—'

/** "Pantalla rota · por L. Ramírez · 12/11/2026" */
export const textoMotivo = (
  m: { motivo: string | null; por: string | null; desde: string | null } | null,
) =>
  m && (m.motivo || m.por)
    ? [m.motivo, m.por && `por ${m.por}`, m.desde && fecha(m.desde)].filter(Boolean).join(' · ')
    : null

/** Los estados que se eligen en "Cambiar estado": reservar y dar de baja van por su lado */
export const estadosParaCambiar = (e: DetalleEquipo) =>
  e.estadosSiguientes.filter((estado) => estado !== 'RESERVADO' && estado !== 'INACTIVO')

/** Los ítems de la hoja de entrega (configuración del equipo de cómputo y del celular) */
export const ETIQUETAS_CHECKLIST: Record<string, string> = {
  usuario_admin: 'Usuario administrador',
  usuario_estandar: 'Usuario estándar',
  vpn: 'VPN',
  office: 'Office',
  windows: 'Activación de Windows',
  siga: 'ERP SIGA y carpeta sigga_files',
  antivirus: 'Antivirus',
  firma_outlook: 'Firma en Outlook',
  papel_tapiz: 'Papel tapiz de la empresa',
  bloqueo_pantalla: 'Bloqueo de pantalla a los 5 min',
  bloqueo_usb: 'Bloqueo de USB',
  correo_mfa: 'Correo con MFA',
  onedrive: 'OneDrive con copia de seguridad',
  directiva_contrasena: 'Directiva de contraseña de Windows',
  induccion_ti: 'Inducción de la Política de TI',
  impresoras: 'Impresoras con ID',
  wifi_mac: 'WiFi con MAC ADDRESS',
}

/** Los puntos de una hoja de entrega con su texto: los que se agregan en Formatos ya vienen escritos en su clave */
export const puntosDelChecklist = (checklist: Record<string, boolean> | null | undefined) =>
  Object.keys(checklist ?? {}).map((clave) => ({
    clave,
    etiqueta: ETIQUETAS_CHECKLIST[clave] ?? clave,
  }))
