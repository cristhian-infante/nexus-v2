/** Tipos de la API de actas (ActaConsultas del backend) y formatos que usan sus pantallas. */

export type TipoActa = 'ENTREGA' | 'DEVOLUCION' | 'VENTA';
/** SIN_FIRMA: TI la cerró sin firma (la persona se fue de la empresa, o se generó por error) */
/** EN_REVISION: la persona la subió firmada en papel y TI revisa el PDF */
/** ANULADO: estaba firmada y TI la anuló con su motivo (no se borra: sigue visible con su PDF) */
export type EstadoActa =
  'PENDIENTE' | 'APROBADO' | 'RECHAZADO' | 'SIN_FIRMA' | 'EN_REVISION' | 'ANULADO';

export interface FilaActa {
  id: number;
  codigo: string;
  tipo: TipoActa;
  estado: EstadoActa;
  version: number;
  etiqueta: string | null;
  equipo: string | null;
  persona: string | null;
  creadaEn: string;
  aprobadaEn: string | null;
  aprobadaPor: string | null;
  rechazadaPor: string | null;
  /** Última vez que se le recordó firmar a la persona (a mano o solo) y cuántas veces */
  firmaRecordadaEn?: string | null;
  firmaRecordatorios?: number;
  /** La persona no tiene usuario en ORVEX ni correo en su ficha: no hay cómo recordarle */
  sinFormaDeAvisar?: boolean;
}

/** Se le puede recordar hoy: pendiente, con cómo avisarle y sin recordatorio de hoy */
export function sePuedeRecordar(acta: FilaActa, hoy: string): boolean {
  return (
    acta.estado === 'PENDIENTE' &&
    !acta.sinFormaDeAvisar &&
    !(acta.firmaRecordadaEn && acta.firmaRecordadaEn.slice(0, 10) === hoy)
  );
}

export interface ConteosActas {
  pendientes: number;
  aprobadas: number;
  rechazadas: number;
  total: number;
  /** Subidas firmadas en papel por la persona, esperando la revisión de TI */
  porRevisar?: number;
  /** Firmadas y luego anuladas por TI */
  anuladas?: number;
}

/** Los 17 ítems de la hoja oficial, en su orden (ChecklistEntrega del backend) */
export type ClaveChecklist =
  | 'usuario_admin'
  | 'usuario_estandar'
  | 'vpn'
  | 'office'
  | 'windows'
  | 'siga'
  | 'antivirus'
  | 'firma_outlook'
  | 'papel_tapiz'
  | 'bloqueo_pantalla'
  | 'bloqueo_usb'
  | 'correo_mfa'
  | 'onedrive'
  | 'directiva_contrasena'
  | 'induccion_ti'
  | 'impresoras'
  | 'wifi_mac';
/** Solo trae los ítems que admite el tipo de equipo (un celular no lleva Windows; un periférico, ninguno) */
export type Checklist = Partial<Record<ClaveChecklist, boolean>>;

export interface Cuota {
  item: number;
  periodo: string;
  monto: number | string;
}

export interface VersionActa {
  id: number;
  codigo: string;
  version: number;
}

/**
 * Datos del acta tal como estaban al crearla (snapshot_datos de v1, en snake_case). Algunos campos
 * pueden venir como objeto ({nombre}) en actas antiguas.
 */
export interface SnapshotActa {
  equipo?: Record<string, unknown> | null;
  persona?: Record<string, unknown> | null;
  empresa?: { razon_social?: string | null; ruc?: string | null } | null;
  sede?: { nombre?: string | null } | null;
  asignacion?: Record<string, unknown> | null;
  valor_penalidad?: number | string | null;
  moneda_penalidad?: string | null;
  /** Venta: modalidad (PLANILLA o ABONO) y los datos del formato que no están en las fichas */
  venta?: {
    modalidad?: 'PLANILLA' | 'ABONO';
    ciudad?: string | null;
    cargo?: string | null;
  } | null;
}

export interface DetalleActa {
  id: number;
  codigo: string;
  tipo: TipoActa;
  estado: EstadoActa;
  version: number;
  asignacionId: number;
  snapshot: SnapshotActa | null;
  checklist: Partial<Checklist> | null;
  observacionesAdmin: string | null;
  observacionesUsuario: string | null;
  motivoRechazo: string | null;
  fechaRechazo: string | null;
  rechazadoPor: string | null;
  fechaAprobacion: string | null;
  aprobadoPor: string | null;
  motivoDevolucion: string | null;
  estadoFisico: string | null;
  accesorios: string[] | null;
  causaAveria: string | null;
  costoReparacion: number | null;
  monedaReparacion: string | null;
  precioVenta: number | null;
  monedaVenta: string | null;
  cronograma: Cuota[] | null;
  precioEnLetras: string | null;
  hash: string | null;
  creadaEn: string;
  creadaPor: string | null;
  entregadoPor: string | null;
  recibidoPor: string | null;
  firmas: { id: number; tipo: string; firmante: string | null; firmadoEn: string }[];
  evidencias: { id: number; categoria: string; tipoEvento: string; notas: string | null }[];
  anterior: VersionActa | null;
  posteriores: VersionActa[];
  esBeneficiario: boolean;
  /** Aprobada con el PDF escaneado del acta firmada en papel (sin firmas digitales) */
  firmadaEnPapel: boolean;
  /** Foto del equipo: la frontal del acta o la de su modelo (ruta de la API), o null */
  imagenEquipo: string | null;
  /** La persona del acta sigue en la empresa (activa): si no, nadie la va a firmar */
  beneficiarioActivo?: boolean;
  /** Anulada: el motivo, cuándo y quién la anuló */
  motivoAnulacion?: string | null;
  fechaAnulacion?: string | null;
  anuladoPor?: string | null;
}

export const TIPOS_ACTA: Record<TipoActa, { nombre: string; clase: string }> = {
  ENTREGA: {
    nombre: 'Entrega',
    clase: 'bg-sky-100 text-sky-800 dark:bg-sky-950 dark:text-sky-300',
  },
  DEVOLUCION: {
    nombre: 'Devolución',
    clase: 'bg-violet-100 text-violet-800 dark:bg-violet-950 dark:text-violet-300',
  },
  VENTA: {
    nombre: 'Venta',
    clase: 'bg-emerald-100 text-emerald-800 dark:bg-emerald-950 dark:text-emerald-300',
  },
};

export const ESTADOS_ACTA: Record<EstadoActa, { nombre: string; clase: string }> = {
  PENDIENTE: {
    nombre: 'Pendiente',
    clase: 'bg-amber-100 text-amber-800 dark:bg-amber-950 dark:text-amber-300',
  },
  APROBADO: {
    nombre: 'Aprobado',
    clase: 'bg-emerald-100 text-emerald-800 dark:bg-emerald-950 dark:text-emerald-300',
  },
  RECHAZADO: {
    nombre: 'Rechazado',
    clase: 'bg-red-100 text-red-800 dark:bg-red-950 dark:text-red-300',
  },
  EN_REVISION: {
    nombre: 'Por revisar',
    clase: 'bg-violet-100 text-violet-800 dark:bg-violet-950 dark:text-violet-300',
  },
  SIN_FIRMA: {
    nombre: 'Cerrada sin firma',
    clase: 'bg-zinc-200 text-zinc-700 dark:bg-zinc-800 dark:text-zinc-300',
  },
  ANULADO: {
    nombre: 'Anulada',
    clase: 'bg-slate-200 text-slate-700 dark:bg-slate-800 dark:text-slate-300',
  },
};

/** Lo que TI puede hacer con un acta desde "Todas las actas", según su estado (un acta firmada tiene valor legal) */
export function accionesDeActa(acta: { tipo: TipoActa; estado: EstadoActa }): {
  editar: boolean;
  eliminar: boolean;
  anular: boolean;
  cerrarSinFirma: boolean;
} {
  const sinFirmar = acta.estado === 'PENDIENTE' || acta.estado === 'RECHAZADO';

  return {
    // Pendiente: se corrige; rechazada: se corrige y se reenvía como nueva versión. La venta no se edita.
    editar: sinFirmar && acta.tipo !== 'VENTA',
    // Una venta pendiente no se elimina: se anula la venta (devuelve el equipo)
    eliminar: sinFirmar && !(acta.tipo === 'VENTA' && acta.estado === 'PENDIENTE'),
    // Una venta firmada no se anula: el equipo ya se vendió
    anular: acta.estado === 'APROBADO' && acta.tipo !== 'VENTA',
    // Pendiente que nadie va a firmar (la persona se fue, o se generó por error); la venta se anula, no se cierra
    cerrarSinFirma: acta.estado === 'PENDIENTE' && acta.tipo !== 'VENTA',
  };
}

export const ETIQUETAS_CHECKLIST: Record<ClaveChecklist, string> = {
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
};

/** Las claves que trae un checklist, en el orden de la hoja */
export function clavesDe(checklist: Checklist | null | undefined): ClaveChecklist[] {
  return (Object.keys(ETIQUETAS_CHECKLIST) as ClaveChecklist[]).filter(
    (clave) => !!checklist && clave in checklist,
  );
}

export const MOTIVOS_DEVOLUCION: Record<string, string> = {
  AVERIA: 'Avería',
  CESE: 'Finalización de contrato',
  ACTUALIZACION: 'Actualización / Reemplazo',
  PRESTAMO: 'Fin de préstamo',
  OTRO: 'Otro',
};

export const CAUSAS_AVERIA: Record<string, string> = {
  FALLA_EQUIPO: 'Falla del equipo',
  ERROR_USUARIO: 'Error del usuario',
};

export const ESTADOS_FISICOS: Record<string, string> = {
  BUENO: 'Bueno',
  REGULAR: 'Regular',
  DAÑADO: 'Dañado',
};

export const CATEGORIAS_EVIDENCIA: Record<string, string> = {
  FRONTAL: 'Frontal',
  TRASERA: 'Trasera',
  LATERAL: 'Lateral',
  TECLADO: 'Teclado',
  PANTALLA: 'Pantalla',
  NUMERO_SERIE: 'N° de serie',
  DEFECTO: 'Defecto',
  OTRO: 'Otro',
};

const MESES = [
  'enero',
  'febrero',
  'marzo',
  'abril',
  'mayo',
  'junio',
  'julio',
  'agosto',
  'septiembre',
  'octubre',
  'noviembre',
  'diciembre',
];

/** 1250.5 → "S/ 1,250.50" (como Intl es-PE, pero igual en cualquier navegador). USD → "$ 1,250.50". */
export function formatoMoneda(
  monto: number | string | null | undefined,
  moneda: string | null = 'PEN',
): string {
  const numero = Number(monto ?? 0);
  const simbolo = moneda === 'USD' ? 'US$' : 'S/';
  const [entero, decimales] = Math.abs(numero).toFixed(2).split('.');
  const conMiles = entero.replace(/\B(?=(\d{3})+(?!\d))/g, ',');

  return `${numero < 0 ? '-' : ''}${simbolo} ${conMiles}.${decimales}`;
}

/** "2026-11" → "Noviembre 2026" */
export function periodoTexto(periodo: string): string {
  const [anio, mes] = periodo.split('-').map(Number);
  const nombre = MESES[mes - 1];

  return nombre ? `${nombre.charAt(0).toUpperCase()}${nombre.slice(1)} ${anio}` : periodo;
}

/** "2026-10-23T10:15:00" → "23 de octubre de 2026" */
export function fechaLarga(fecha: string | null | undefined): string {
  const partes = /^(\d{4})-(\d{2})-(\d{2})/.exec(fecha ?? '');
  if (!partes) {
    return '—';
  }

  return `${Number(partes[3])} de ${MESES[Number(partes[2]) - 1]} de ${partes[1]}`;
}

/** Texto de un campo del snapshot que puede venir plano o como objeto ({nombre} / {nombre_mostrar}). */
export function textoSnapshot(valor: unknown): string | null {
  if (valor === null || valor === undefined || valor === '') {
    return null;
  }
  if (typeof valor === 'object') {
    const objeto = valor as Record<string, unknown>;
    const texto = objeto['nombre_mostrar'] ?? objeto['nombre'];

    return typeof texto === 'string' && texto !== '' ? texto : null;
  }

  return String(valor);
}

/** Une los textos que no están vacíos ("Lenovo" + null + "T14" → "Lenovo T14"). */
export function unir(partes: unknown[], separador = ' '): string {
  return partes
    .map(textoSnapshot)
    .filter((parte): parte is string => parte !== null)
    .join(separador);
}

/** Un bloque de los términos que acepta quien firma (GET /actas/{id}/terminos): las cláusulas del acta en texto */
export interface SeccionTerminos {
  titulo: string;
  parrafos: string[];
}
