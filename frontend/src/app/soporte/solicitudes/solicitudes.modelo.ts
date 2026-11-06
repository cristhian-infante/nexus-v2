import { Pagina } from '../../nucleo/api.service';

/** Base de la API de solicitudes */
export const API_SOLICITUDES = '/api/soporte/solicitudes';

export interface Opcion {
  valor: string;
  etiqueta: string;
}

export type EstadoSolicitud = 'requiere_atencion' | 'pend_filtro' | 'pend_jefe' | 'pend_gerencia' | 'aprobada' | 'en_atencion' | 'completada' | 'rechazada' | 'cancelada';
export type Vista = 'mias' | 'por_aprobar' | 'ti' | 'todas';
export type Bloque = 'correo' | 'siga' | 'sap' | 'ia' | 'equipo';

/** Una fila de la bandeja (Fila de SolicitudConsultas) */
export interface FilaSolicitud {
  id: number;
  codigo: string;
  personaNombre: string;
  solicitante: string | null;
  area: string | null;
  estado: EstadoSolicitud;
  estadoEtiqueta: string;
  resumen: string;
  aprobadorActual: string | null;
  /** Primer filtro: aprueba antes que el jefe */
  filtro: string | null;
  jefe: string | null;
  gerente: string | null;
  tecnico: string | null;
  creadaEn: string;
}

export interface Bandeja {
  solicitudes: Pagina<FilaSolicitud>;
  vista: Vista;
  esTi: boolean;
  resumen: { porAprobar: number; miasActivas: number; tiSinTomar: number | null; tiEnAtencion: number | null };
  estados: Opcion[];
}

export interface Bloques {
  correo: { tipo: string; licencias: string[]; detalle: string | null } | null;
  siga: { empresas: string[]; accesos: { modulo: string | null; permiso: string }[]; detalle: string | null } | null;
  sap: { empresas: string[]; modo: string; detalle: string | null } | null;
  ia: { items: string[]; detalle: string | null } | null;
  equipo: { items: string[]; detalle: string | null } | null;
}

export interface HistorialSolicitud {
  id: number;
  accion: string;
  detalle: string | null;
  usuario: string;
  creadaEn: string;
}

/** La solicitud completa (Detalle de SolicitudConsultas) */
export interface DetalleSolicitud extends FilaSolicitud {
  paraQuien: 'para_mi' | 'ingreso_nuevo';
  paraQuienEtiqueta: string;
  fechaIngreso: string | null;
  documento: string | null;
  cargo: string | null;
  empresa: string | null;
  sede: string | null;
  supervisor: string | null;
  contacto: string | null;
  canal: string;
  solicitanteCorreo: string | null;
  aprobadaFiltroEn: string | null;
  aprobadaJefeEn: string | null;
  aprobadaGerenteEn: string | null;
  autoaprobada: boolean;
  rechazadaPor: string | null;
  motivoRechazo: string | null;
  enAtencionEn: string | null;
  completadaEn: string | null;
  notasAtencion: string | null;
  bloques: Bloques;
  /** Pide equipos del inventario: debe registrar con cuáles se atendió antes de completarse */
  pideEquipos: boolean;
  asignaciones: { id: number; equipo: string | null; fecha: string | null; actaId: number | null }[];
  historial: HistorialSolicitud[];
  puede: { aprobar: boolean; cancelar: boolean; atender: boolean; completar: boolean; redirigir: boolean };
  tecnicos: { id: number; nombre: string }[];
  asignacionesDisponibles: { id: number; equipo: string | null; fecha: string | null }[];
  /** Áreas activas para enviarla a sus aprobadores (solo si requiere atención y quien la ve es de TI) */
  areasParaRedirigir: { id: number; nombre: string }[];
}

export interface AreaFormulario {
  id: number;
  nombre: string;
  filtro: string | null;
  jefe: string | null;
  gerente: string | null;
}

export interface EmpresaFormulario {
  id: number;
  razonSocial: string;
  abreviatura: string | null;
  aplicaSiga: boolean;
  aplicaSap: boolean;
}

export interface FormularioSolicitud {
  areas: AreaFormulario[];
  areaSugerida: number | null;
  empresas: EmpresaFormulario[];
  sedes: { id: number; nombre: string }[];
  modulosSiga: { id: number; nombre: string }[];
  yo: {
    nombre: string;
    documento: string | null;
    cargo: string | null;
    empresaId: number | null;
    sedeId: number | null;
    areaAd: string | null;
    jefe: string | null;
  };
  opciones: Record<
    'paraQuien' | 'canales' | 'tiposCorreo' | 'licencias' | 'permisosSiga' | 'modosSap' | 'herramientasIa' | 'equipos' | 'telefonia',
    Opcion[]
  >;
}

export interface AreaConfig {
  id: number;
  nombre: string;
  padreId: number | null;
  padre: string | null;
  /** Primer filtro: aprueba antes que el jefe */
  filtroId: number | null;
  filtro: string | null;
  jefeId: number | null;
  jefe: string | null;
  gerenteId: number | null;
  gerente: string | null;
  estado: boolean;
  solicitudes: number;
  /** Usuarios activos de esta área según RR.HH. (o Microsoft) */
  personas: number;
}

/** Colores de cada estado (EstadoSolicitudBadge de v1) */
export const ESTILOS_ESTADO: Record<EstadoSolicitud, { insignia: string; punto: string }> = {
  requiere_atencion: {
    insignia: 'border-rose-200 bg-rose-50 text-rose-700 dark:border-rose-900 dark:bg-rose-950/60 dark:text-rose-300',
    punto: 'bg-rose-500',
  },
  pend_filtro: {
    insignia: 'border-yellow-200 bg-yellow-50 text-yellow-700 dark:border-yellow-900 dark:bg-yellow-950/60 dark:text-yellow-300',
    punto: 'bg-yellow-500',
  },
  pend_jefe: {
    insignia: 'border-amber-200 bg-amber-50 text-amber-700 dark:border-amber-900 dark:bg-amber-950/60 dark:text-amber-300',
    punto: 'bg-amber-500',
  },
  pend_gerencia: {
    insignia: 'border-orange-200 bg-orange-50 text-orange-700 dark:border-orange-900 dark:bg-orange-950/60 dark:text-orange-300',
    punto: 'bg-orange-500',
  },
  aprobada: {
    insignia: 'border-sky-200 bg-sky-50 text-sky-700 dark:border-sky-900 dark:bg-sky-950/60 dark:text-sky-300',
    punto: 'bg-sky-500',
  },
  en_atencion: {
    insignia: 'border-indigo-200 bg-indigo-50 text-indigo-700 dark:border-indigo-900 dark:bg-indigo-950/60 dark:text-indigo-300',
    punto: 'bg-indigo-500',
  },
  completada: {
    insignia: 'border-emerald-200 bg-emerald-50 text-emerald-700 dark:border-emerald-900 dark:bg-emerald-950/60 dark:text-emerald-300',
    punto: 'bg-emerald-500',
  },
  rechazada: {
    insignia: 'border-red-200 bg-red-50 text-red-700 dark:border-red-900 dark:bg-red-950/60 dark:text-red-300',
    punto: 'bg-red-500',
  },
  cancelada: {
    insignia: 'border-slate-200 bg-slate-100 text-slate-600 dark:border-slate-800 dark:bg-slate-900 dark:text-slate-400',
    punto: 'bg-slate-400',
  },
};

/** Los cinco bloques de una solicitud: ícono (lucide), título y descripción. */
export const BLOQUES: Record<Bloque, { titulo: string; descripcion: string; icono: string }> = {
  correo: { titulo: 'Correo y licencias', descripcion: 'Cuenta de correo laboral, Power BI, Project, Visio', icono: 'lucideMail' },
  siga: { titulo: 'Accesos a SIGA', descripcion: 'Módulos del ERP con su nivel de permiso', icono: 'lucideDatabase' },
  sap: { titulo: 'Acceso a SAP', descripcion: 'Sociedades y modo de acceso', icono: 'lucideAppWindowMac' },
  ia: { titulo: 'Cuentas de IA', descripcion: 'Claude, ChatGPT, Gemini, Copilot', icono: 'lucideBot' },
  equipo: { titulo: 'Equipos y telefonía', descripcion: 'Laptop, PC, impresora, tablet, línea o celular', icono: 'lucideLaptop' },
};

export const LISTA_BLOQUES = Object.keys(BLOQUES) as Bloque[];

/** Cómo se lee cada acción del historial */
export const ACCIONES_HISTORIAL: Record<string, string> = {
  creada: 'envió la solicitud',
  requiere_atencion: 'quedó sin aprobador: requiere atención',
  redirigida: 'la envió a los aprobadores de su área',
  aprobada_filtro: 'aprobó como primer filtro',
  aprobada_jefe: 'aprobó como jefe',
  aprobada_gerente: 'aprobó como gerente',
  rechazada: 'rechazó la solicitud',
  cancelada: 'canceló la solicitud',
  en_atencion: 'tomó la solicitud',
  completada: 'completó la solicitud',
  asignacion_vinculada: 'vinculó una asignación',
  asignacion_desvinculada: 'desvinculó una asignación',
  renumerada: 'renumeró la solicitud',
};

/** Iniciales para el avatar de una persona ("Ana Ruiz" → "AR") */
export function iniciales(nombre: string | null): string {
  return (nombre ?? '?')
    .replace(/\(.*\)/, '')
    .trim()
    .split(/\s+/)
    .slice(0, 2)
    .map((parte) => parte[0]?.toUpperCase() ?? '')
    .join('');
}
