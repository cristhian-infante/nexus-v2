/** Informes técnicos de baja (formato OSFC-TI-FT-03) */

/** REGISTRADO: baja sin firma (solo el motivo, nadie firma) */
export type EstadoInformeBaja = 'POR_FIRMAR' | 'FIRMADO' | 'RECHAZADO' | 'REGISTRADO' | 'ANULADO';

export const ESTADOS_INFORME_BAJA: Record<EstadoInformeBaja, { nombre: string; clase: string }> = {
  POR_FIRMAR: { nombre: 'Por firmar', clase: 'bg-amber-100 text-amber-800 dark:bg-amber-950 dark:text-amber-300' },
  FIRMADO: { nombre: 'Firmado', clase: 'bg-emerald-100 text-emerald-800 dark:bg-emerald-950 dark:text-emerald-300' },
  RECHAZADO: { nombre: 'Rechazado', clase: 'bg-red-100 text-red-800 dark:bg-red-950 dark:text-red-300' },
  REGISTRADO: { nombre: 'Sin firma', clase: 'bg-slate-100 text-slate-700 dark:bg-slate-800 dark:text-slate-300' },
  ANULADO: { nombre: 'Anulado', clase: 'bg-slate-100 text-slate-700 dark:bg-slate-800 dark:text-slate-300' },
};

/** Los motivos de una baja sin firma (se guardan como texto; "Otro" se explica en el detalle) */
export const MOTIVOS_BAJA_SIN_FIRMA = [
  'Robo o pérdida',
  'Siniestro (agua, incendio, golpe)',
  'Devuelto al proveedor (alquiler o leasing)',
  'Donación o venta',
  'Registro de prueba o duplicado',
  'Otro',
];

export interface ResumenInformeBaja {
  id: number;
  codigo: string;
  estado: EstadoInformeBaja;
  etiqueta: string;
  equipo: string | null;
  /** null en una baja sin firma */
  firmante: string | null;
  fechaInforme: string;
  firmadoEn: string | null;
  creadoEn: string;
}

/** Lo que se propone al dar de baja: datos del equipo, su sede y su último usuario */
export interface BorradorBaja {
  etiqueta: string;
  estado: string;
  tipo: string | null;
  modelo: string | null;
  serie: string | null;
  fechaInforme: string;
  sucursal: string | null;
  ubicacion: string | null;
  unidadFuncional: string | null;
  usuarioEquipo: string | null;
  relacionSolicitud: string;
  asignado: boolean;
  anteriores: ResumenInformeBaja[];
}

/** Un paso del historial del informe: quién y qué dijo (el motivo del rechazo, lo que corrigió TI...) */
export interface PasoInformeBaja {
  accion: 'ENVIADO' | 'RECHAZADO' | 'CORREGIDO' | 'FIRMADO' | 'REGISTRADO' | 'ANULADO';
  comentario: string | null;
  nombre: string | null;
  fecha: string;
}

export const ACCIONES_INFORME_BAJA: Record<PasoInformeBaja['accion'], { nombre: string; punto: string }> = {
  ENVIADO: { nombre: 'envió el informe a firmar', punto: 'bg-sky-500' },
  RECHAZADO: { nombre: 'rechazó el informe', punto: 'bg-red-500' },
  CORREGIDO: { nombre: 'corrigió y reenvió el informe', punto: 'bg-amber-500' },
  FIRMADO: { nombre: 'firmó el informe', punto: 'bg-emerald-500' },
  REGISTRADO: { nombre: 'registró la baja sin firma', punto: 'bg-slate-500' },
  ANULADO: { nombre: 'anuló el informe al restaurar el equipo', punto: 'bg-slate-500' },
};

export interface DetalleInformeBaja {
  id: number;
  codigo: string;
  estado: EstadoInformeBaja;
  etiqueta: string;
  tipo: string | null;
  modelo: string | null;
  serie: string | null;
  fechaInforme: string;
  sucursal: string | null;
  ubicacion: string | null;
  unidadFuncional: string | null;
  usuarioEquipo: string | null;
  relacionSolicitud: string;
  detalleRevision: string;
  /** null en una baja sin firma */
  conceptoTecnico: string | null;
  tecnico: string | null;
  firmantePersonaId: number | null;
  firmante: string | null;
  firmanteDocumento: string | null;
  creadoEn: string;
  firmadoEn: string | null;
  observacionesFirmante: string | null;
  rechazadoEn: string | null;
  motivoRechazo: string | null;
  hash: string | null;
  puedeFirmar: boolean;
  /** Hay imagen de la firma del técnico de TI / del gerente */
  firmaTecnico: boolean;
  firmaGerente: boolean;
  /** Envío, rechazos con su motivo, correcciones con lo que hizo TI y la firma */
  historial: PasoInformeBaja[];
}
