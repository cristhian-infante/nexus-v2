/** Informes técnicos de baja (formato OSFC-TI-FT-03) */

export type EstadoInformeBaja = 'POR_FIRMAR' | 'FIRMADO' | 'RECHAZADO';

export const ESTADOS_INFORME_BAJA: Record<EstadoInformeBaja, { nombre: string; clase: string }> = {
  POR_FIRMAR: { nombre: 'Por firmar', clase: 'bg-amber-100 text-amber-800 dark:bg-amber-950 dark:text-amber-300' },
  FIRMADO: { nombre: 'Firmado', clase: 'bg-emerald-100 text-emerald-800 dark:bg-emerald-950 dark:text-emerald-300' },
  RECHAZADO: { nombre: 'Rechazado', clase: 'bg-red-100 text-red-800 dark:bg-red-950 dark:text-red-300' },
};

export interface ResumenInformeBaja {
  id: number;
  codigo: string;
  estado: EstadoInformeBaja;
  etiqueta: string;
  equipo: string | null;
  firmante: string;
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
  accion: 'ENVIADO' | 'RECHAZADO' | 'CORREGIDO' | 'FIRMADO';
  comentario: string | null;
  nombre: string | null;
  fecha: string;
}

export const ACCIONES_INFORME_BAJA: Record<PasoInformeBaja['accion'], { nombre: string; punto: string }> = {
  ENVIADO: { nombre: 'envió el informe a firmar', punto: 'bg-sky-500' },
  RECHAZADO: { nombre: 'rechazó el informe', punto: 'bg-red-500' },
  CORREGIDO: { nombre: 'corrigió y reenvió el informe', punto: 'bg-amber-500' },
  FIRMADO: { nombre: 'firmó el informe', punto: 'bg-emerald-500' },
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
  conceptoTecnico: string;
  tecnico: string | null;
  firmantePersonaId: number;
  firmante: string;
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
