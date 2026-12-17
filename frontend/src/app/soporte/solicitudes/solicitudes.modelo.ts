import { Pagina } from '../../nucleo/api.service';

/** Base de la API de solicitudes */
export const API_SOLICITUDES = '/api/soporte/solicitudes';

export interface Opcion {
  valor: string;
  etiqueta: string;
}

export type EstadoSolicitud = 'requiere_atencion' | 'pend_filtro' | 'pend_jefe' | 'pend_gerencia' | 'aprobada' | 'en_atencion' | 'pend_completar' | 'completada' | 'rechazada' | 'cancelada';
/** Las bandejas (VISTAS de SolicitudConsultas): las de TI son esperan, sin_aprobador, ti, en_atencion y todas */
export type Vista = 'mias' | 'por_aprobar' | 'completadas' | 'esperan' | 'sin_aprobador' | 'ti' | 'en_atencion' | 'todas';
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
  /** Desde cuándo espera en el paso actual (null si ya terminó) */
  esperaDesde: string | null;
  /** Minutos de oficina que lleva esperando (lunes a viernes, 8:00 a 18:00) */
  minutosEspera: number | null;
  /** Le toca aprobarla a quien mira: aprueba o rechaza desde la bandeja */
  puedoAprobar: boolean;
}

/** Una tarea de TI al atender (una por cada cosa pedida) */
export interface TareaSolicitud {
  id: number;
  bloque: Bloque;
  titulo: string;
  hecha: boolean;
  hechaPor: string | null;
  hechaEn: string | null;
  /** Clave de lo pedido (laptop, pc, celular...); null en las tareas de antes */
  item: string | null;
  /** Se hace eligiendo un equipo del inventario (se marca sola) */
  conEquipo: boolean;
  /** El tipo de activo que se ofrece al elegir (null = cualquiera) */
  tipoActivoId: number | null;
  tipoEquipo: string | null;
  /** El equipo elegido y su acta de entrega */
  asignacionId: number | null;
  equipo: string | null;
  equipoDescripcion: string | null;
  actaId: number | null;
  actaCodigo: string | null;
  actaEstado: string | null;
  /** Ya se entregó (y se avisó a quien la pidió) */
  entregada: boolean;
  /** El equipo está por llegar (en otra sede o en camino): su fecha estimada y nota */
  porLlegarFecha: string | null;
  porLlegarNota: string | null;
}

/** Cómo se nombra lo de una tarea en pocas palabras: "cuenta de correo", "accesos a SIGA", "Laptop"... */
export function nombreCorto(tarea: Pick<TareaSolicitud, 'bloque' | 'titulo'>): string {
  switch (tarea.bloque) {
    case 'correo':
      return 'cuenta de correo';
    case 'siga':
      return 'accesos a SIGA';
    case 'sap':
      return 'acceso a SAP';
    case 'ia':
      return tarea.titulo.replace(/^Activar /, '');
    case 'equipo':
      return tarea.titulo.replace(/^Entregar /, '');
    default:
      return tarea.titulo;
  }
}

export interface Bandeja {
  solicitudes: Pagina<FilaSolicitud>;
  vista: Vista;
  esTi: boolean;
  /** Contadores de las tarjetas; los de TI llegan null a los demás */
  resumen: {
    porAprobar: number;
    miasActivas: number;
    /** Las tuyas completadas; para TI, las completadas este mes */
    completadas: number;
    esperanAprobacion: number | null;
    /** De las que esperan aprobación, las que llevan 2 días de oficina o más */
    esperanAtrasadas: number | null;
    sinAprobador: number | null;
    tiSinTomar: number | null;
    tiEnAtencion: number | null;
    enAtencionMias: number | null;
    todas: number | null;
  };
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
/** Quién atiende un tipo de pedido (correo, SIGA, SAP, IA, equipos) y su suplente */
export interface ResponsableBloque {
  bloque: 'correo' | 'siga' | 'sap' | 'ia' | 'equipo';
  titulo: string;
  responsableId: number | null;
  responsable: string | null;
  suplenteId: number | null;
  suplente: string | null;
}

export interface DetalleSolicitud extends Omit<FilaSolicitud, 'puedoAprobar'> {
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
  puede: { aprobar: boolean; cancelar: boolean; atender: boolean; completar: boolean; redirigir: boolean; reabrir: boolean; asignar: boolean };
  tecnicos: { id: number; nombre: string }[];
  asignacionesDisponibles: { id: number; equipo: string | null; fecha: string | null }[];
  /** Áreas activas para enviarla a sus aprobadores (solo si requiere atención y quien la ve es de TI) */
  areasParaRedirigir: { id: number; nombre: string }[];
  /** La persona que recibe lo pedido (su ficha), si se encontró: para asignarle los equipos */
  personaId: number | null;
  /** Lo que TI tiene que hacer al atenderla; al marcar la última, se completa sola */
  tareas: TareaSolicitud[];
  /** Responsable y suplente de cada cosa que pide (Áreas y aprobadores › Responsables) */
  responsables: ResponsableBloque[];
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
    /** El área de RR.HH. (o, si no tiene, la de Microsoft) */
    areaAd: string | null;
    jefe: string | null;
    /** Su gerente según RR.HH.: es quien aprueba */
    gerente: string | null;
    gerenteEnNexus: boolean;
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
  /** El gerente que RR.HH. tiene para el área, si aún no tiene usuario: no aprueba hasta tenerlo */
  gerenteRrhhSinUsuario: string | null;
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
  pend_completar: {
    insignia: 'border-teal-200 bg-teal-50 text-teal-700 dark:border-teal-900 dark:bg-teal-950/60 dark:text-teal-300',
    punto: 'bg-teal-500',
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
  recordatorio: 'envió un recordatorio',
  tarea_hecha: 'marcó como hecho',
  tarea_pendiente: 'volvió a dejar pendiente',
  entrega_parcial: 'entregó una parte',
  por_llegar: 'marcó un equipo por llegar',
  por_llegar_quitado: 'quitó el "por llegar" de un equipo',
  equipo_elegido: 'eligió el equipo',
  equipo_cambiado: 'cambió el equipo',
  reabierta: 'reabrió la solicitud',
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

/** Un paso del recorrido de una solicitud, para la línea de avance de la bandeja */
export interface PasoAvance {
  nombre: string;
  estado: 'hecho' | 'actual' | 'pendiente';
}

/**
 * Los pasos por los que pasa la solicitud (primer filtro, jefe y gerencia solo si el área los tiene; TI
 * siempre) y en cuál está. Requiere atención, rechazada y cancelada no tienen línea: se cortaron o aún
 * no empiezan.
 */
export function pasosAvance(s: Pick<FilaSolicitud, 'estado' | 'filtro' | 'jefe' | 'gerente'>): PasoAvance[] {
  const posicion: Partial<Record<EstadoSolicitud, string>> = {
    pend_filtro: 'Filtro',
    pend_jefe: 'Jefe',
    pend_gerencia: 'Gerencia',
    aprobada: 'TI',
    en_atencion: 'TI',
    pend_completar: 'TI',
  };
  if (!posicion[s.estado] && s.estado !== 'completada') {
    return [];
  }
  const nombres = [
    s.filtro || s.estado === 'pend_filtro' ? 'Filtro' : null,
    s.jefe || s.estado === 'pend_jefe' ? 'Jefe' : null,
    s.gerente || s.estado === 'pend_gerencia' ? 'Gerencia' : null,
    'TI',
  ].filter((nombre): nombre is string => nombre !== null);
  const actual = s.estado === 'completada' ? nombres.length : nombres.indexOf(posicion[s.estado]!);

  return nombres.map((nombre, i) => ({ nombre, estado: i < actual ? 'hecho' : i === actual ? 'actual' : 'pendiente' }));
}

/** Qué falta, en palabras: "Espera a Ana (jefe)", "Falta que TI la tome", "En atención con Jorge"... */
export function textoAvance(s: Pick<FilaSolicitud, 'estado' | 'aprobadorActual' | 'tecnico'>): { quien: string | null; texto: string } {
  switch (s.estado) {
    case 'pend_filtro':
      return { quien: s.aprobadorActual, texto: '(primer filtro)' };
    case 'pend_jefe':
      return { quien: s.aprobadorActual, texto: '(jefe)' };
    case 'pend_gerencia':
      return { quien: s.aprobadorActual, texto: '(gerente)' };
    case 'aprobada':
      return { quien: null, texto: 'Aprobada · falta que TI la tome' };
    case 'en_atencion':
      return { quien: null, texto: s.tecnico ? `En atención con ${s.tecnico}` : 'En atención' };
    case 'pend_completar':
      return { quien: null, texto: 'Entregada en parte · falta completar' };
    case 'completada':
      return { quien: null, texto: s.tecnico ? `Atendida por ${s.tecnico}` : 'Atendida' };
    case 'requiere_atencion':
      return { quien: null, texto: 'TI debe elegir el área para enviarla a sus aprobadores' };
    default:
      return { quien: null, texto: '' };
  }
}

/** Fecha corta para listas: "Hoy 11:59", "Ayer 08:10", "03/11 10:08" o, de otro año, "03/11/2025" */
export function fechaCorta(iso: string, ahora = new Date()): string {
  const fecha = new Date(iso);
  const dos = (n: number): string => String(n).padStart(2, '0');
  const hora = `${dos(fecha.getHours())}:${dos(fecha.getMinutes())}`;
  const dia = (d: Date): number => new Date(d.getFullYear(), d.getMonth(), d.getDate()).getTime();
  const dias = Math.round((dia(ahora) - dia(fecha)) / 86_400_000);
  if (dias === 0) {
    return `Hoy ${hora}`;
  }
  if (dias === 1) {
    return `Ayer ${hora}`;
  }
  if (fecha.getFullYear() === ahora.getFullYear()) {
    return `${dos(fecha.getDate())}/${dos(fecha.getMonth() + 1)} ${hora}`;
  }

  return `${dos(fecha.getDate())}/${dos(fecha.getMonth() + 1)}/${fecha.getFullYear()}`;
}

/** Misma persona aunque cambien mayúsculas o tildes (para no repetir "para X · pidió X") */
export function mismaPersona(a: string | null, b: string | null): boolean {
  const limpio = (t: string | null): string => (t ?? '').normalize('NFD').replace(/[̀-ͯ]/g, '').trim().toLowerCase();

  return limpio(a) === limpio(b);
}

/** Un día de oficina (8:00 a 18:00), en minutos */
const MINUTOS_POR_DIA = 600;

/** Desde los 2 días de oficina esperando, la espera se marca en rojo */
export const MINUTOS_ESPERA_LARGA = 2 * MINUTOS_POR_DIA;

/** Cuánto lleva esperando, en tiempo de oficina: "menos de 1 h", "3 h", "1 día", "4 días" */
export function textoEspera(minutos: number | null): string {
  if (minutos === null) {
    return '';
  }
  if (minutos < 60) {
    return 'menos de 1 h';
  }
  if (minutos < MINUTOS_POR_DIA) {
    return `${Math.floor(minutos / 60)} h`;
  }
  const dias = Math.floor(minutos / MINUTOS_POR_DIA);

  return dias === 1 ? '1 día' : `${dias} días`;
}
