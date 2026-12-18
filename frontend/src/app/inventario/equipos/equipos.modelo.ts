/** Tipos de la API de equipos (EquipoDtos y EquipoConsultas del backend). */

import { CategoriaActivo } from '../asignaciones/asignaciones.modelo';

export type EstadoEquipo =
  | 'DISPONIBLE'
  | 'ASIGNADO'
  | 'RESERVADO'
  | 'INOPERATIVO'
  | 'EN_MANTENIMIENTO'
  | 'EN_REPARACION'
  | 'INACTIVO';

export interface Referencia {
  id: number;
  nombre: string;
}

export interface FilaEquipo {
  id: number;
  etiqueta: string;
  numeroSerie: string | null;
  estado: EstadoEquipo;
  tipoActivo: string | null;
  fabricante: string | null;
  modelo: string | null;
  empresa: string | null;
  sede: string | null;
  asignadoA: string | null;
  asignadoDni: string | null;
  asignadoDesde: string | null;
  /** La asignación vigente (para devolver desde el listado) */
  asignacionId: number | null;
  /** Alquilado: por su compra (alquiler) o porque su empresa no pertenece al holding */
  alquilado: boolean;
  /** Tiene un caso de garantía abierto (está con el proveedor): no se abre otro */
  /** Por qué está en su estado (el último cambio a ese estado): se ve al pasar el mouse por el ícono de su estado */
  motivoEstado: { motivo: string | null; por: string | null; desde: string | null } | null;
  enGarantia: boolean;
  /** El lugar dentro de la sede (equipos fijos: impresoras, PCs…) */
  ubicacion: string | null;
  /** Su tipo de activo es fijo (impresora, PC de escritorio…): se ubica en un lugar, no va con una persona */
  fijo: boolean;
  /** La reserva abierta: para quién y hasta cuándo */
  reserva?: {
    persona: string | null;
    paraQue: string;
    hasta: string | null;
    vencida: boolean;
  } | null;
}

/** Dónde está el equipo dentro de su sede; fijo: su tipo de activo es de equipos que no van con una persona */
export interface UbicacionDelEquipo {
  id: number | null;
  nombre: string | null;
  fijo: boolean;
  sedeId: number | null;
  estado: string;
  /** Está asignado: un fijo, en uso en su lugar */
  enUso: boolean;
  /** Tiene una asignación abierta con persona */
  conPersona: boolean;
}

export interface AccesoRemoto {
  herramienta: string;
  codigo: string;
}

export interface SoftwareInstalado {
  id: number;
  nombre: string;
  esAntivirus: boolean;
}

export interface DetalleEquipo {
  id: number;
  etiqueta: string;
  estado: EstadoEquipo;
  estadosSiguientes: EstadoEquipo[];
  tipoActivo: Referencia | null;
  fabricante: Referencia | null;
  modelo: Referencia | null;
  empresa: Referencia | null;
  sede: Referencia | null;
  /** Su empresa no pertenece al holding (leasing, alquiler) */
  alquilado: boolean;
  /** Tiene un caso de garantía abierto (está con el proveedor): no se abre otro */
  enGarantia: boolean;
  /** COMPUTO, MOVIL…: en un celular el número de serie es su IMEI */
  categoriaActivo: CategoriaActivo | null;
  numeroSerie: string | null;
  /** El segundo IMEI de un celular de doble SIM */
  imei2: string | null;
  color: string | null;
  ip: string | null;
  macWifi: string | null;
  macEthernet: string | null;
  nombrePc: string | null;
  nombreUsuarioPc: string | null;
  dominio: string | null;
  osLicenciado: boolean;
  vpn: string | null;
  ultimoMantenimiento: string | null;
  notasCondicion: string | null;
  accesosRemotos: AccesoRemoto[];
  sistemaOperativo: SoftwareInstalado | null;
  aplicaciones: SoftwareInstalado[];
  especificaciones: {
    cpu: string | null;
    ramGb: number | null;
    discoDuroGb: number | null;
    tipoDiscoDuro: string | null;
    ssdGb: number | null;
    gpu: string | null;
    motherboard: string | null;
  } | null;
  asignacionActual: {
    id: number;
    persona: string | null;
    dni: string | null;
    desde: string;
  } | null;
  historialDeEstados: {
    estadoAnterior: string | null;
    estadoNuevo: string;
    motivo: string | null;
    fecha: string;
    usuario: string | null;
    /** La baja: su informe (el código va al final del motivo) */
    informeBajaId: number | null;
    informeBajaCodigo: string | null;
  }[];
  historialDeAsignaciones: {
    id: number;
    persona: string | null;
    dni: string | null;
    desde: string;
    hasta: string | null;
    tipo: string | null;
    motivoDevolucion: string | null;
    /** El informe técnico de la devolución por avería (null si no tiene) */
    informeOrigen?: 'REDACTADO' | 'SUBIDO' | null;
    informeValidacion?: 'PENDIENTE' | 'VALIDADO' | 'RECHAZADO' | null;
    /** Devuelto por avería sin informe técnico (elegido al devolver): el acta no lo espera */
    sinInformeTecnico?: boolean;
    actas: {
      id: number;
      codigo: string;
      tipo: 'ENTREGA' | 'DEVOLUCION' | 'VENTA';
      estado: 'PENDIENTE' | 'APROBADO' | 'RECHAZADO';
    }[];
  }[];
  /** Informes de mantenimiento del equipo, del más reciente al más antiguo */
  historialDeMantenimientos?: {
    id: number;
    codigo: string | null;
    tipo: string;
    fecha: string;
    tecnico: string | null;
    estado: 'PENDIENTE' | 'POR_FIRMAR' | 'FIRMADO' | 'RECHAZADO' | 'SIN_FIRMA' | 'CANCELADO';
    programacion: string;
  }[];
  /** La foto del equipo o, si no tiene, la de su modelo (url de la API) */
  imagen: { fuente: 'EQUIPO' | 'MODELO'; url: string } | null;
  creadoEn: string | null;
  actualizadoEn: string | null;
  /** La reserva abierta (para quién, para qué, hasta cuándo); null si no está reservado para nadie */
  reserva?: ReservaDelEquipo | null;
}

export interface ReservaDelEquipo {
  id: number;
  persona: { id: number; nombre: string | null; documento: string | null; cargo: string | null };
  paraQue: string;
  paraQueTexto: string;
  detalle: string | null;
  hasta: string | null;
  reservadoPor: string | null;
  reservadoEn: string;
  vencida: boolean;
}

/** Cuántos equipos hay por opción de cada filtro, con la búsqueda y los demás filtros (GET /facetas) */
export interface FacetasEquipo {
  tipos: Record<string, number>;
  fabricantes: Record<string, number>;
  modelos: Record<string, number>;
  empresas: Record<string, number>;
  sedes: Record<string, number>;
  estados: Record<string, number>;
  modalidades: Record<string, number>;
}

/** Vista previa de la etiqueta del alta; "aviso" dice qué abreviatura falta cuando no se puede armar */
export interface SiguienteEtiqueta {
  etiqueta: string | null;
  ultima: string | null;
  aviso: string | null;
  /** La del último equipo de esa empresa y tipo, siga o no las abreviaturas actuales */
  ultimaRegistrada: string | null;
}

export type CampoDeRed =
  | 'ip'
  | 'macWifi'
  | 'macEthernet'
  | 'pc'
  | 'dominio'
  | 'sistemaOperativo'
  | 'aplicaciones'
  | 'remoto';

/**
 * Qué datos de red y sistema lleva cada categoría de tipo de activo. Solo una computadora exige MAC WiFi,
 * dominio y sistema operativo (igual que el backend); un celular no tiene dominio ni nombre de PC.
 */
export const DATOS_POR_CATEGORIA: Record<CategoriaActivo, { campos: CampoDeRed[]; nota: string }> =
  {
    COMPUTO: {
      campos: [
        'ip',
        'macWifi',
        'macEthernet',
        'pc',
        'dominio',
        'sistemaOperativo',
        'aplicaciones',
        'remoto',
      ],
      nota: '',
    },
    MOVIL: {
      campos: ['macWifi', 'sistemaOperativo'],
      nota: 'Un celular o tablet no lleva dominio, nombre de PC ni acceso remoto; su línea se asigna al entregarlo.',
    },
    CONECTIVIDAD: {
      campos: ['ip', 'macWifi', 'macEthernet'],
      nota: 'Un módem solo lleva sus datos de red, todos opcionales; su línea se asigna al entregarlo.',
    },
    PERIFERICO: {
      campos: ['ip', 'macWifi', 'macEthernet'],
      nota: 'Un periférico no lleva dominio ni sistema operativo; la IP y las MAC solo si se conecta a la red (por ejemplo, una impresora).',
    },
  };

export interface OpcionesEquipo {
  tiposActivo: (Referencia & { categoria: CategoriaActivo })[];
  fabricantes: { id: number; nombre: string; tipoActivoIds: number[] }[];
  modelos: { id: number; nombre: string; fabricanteId: number; tipoActivoId: number }[];
  empresas: Referencia[];
  sedes: Referencia[];
  sistemasOperativos: Referencia[];
  aplicaciones: { id: number; nombre: string; esAntivirus: boolean }[];
  estados: EstadoEquipo[];
  herramientasRemotas: Record<string, string>;
  /** Ícono de cada programa de acceso remoto que tiene uno: valor guardado → dirección (/api/...?v=...) */
  iconosHerramientas: Record<string, string>;
}

/**
 * Nombre y colores de cada estado (los mismos de v1). "barra" es el color del estado en el gráfico del
 * dashboard: validado para daltonismo en el orden de ORDEN_ESTADOS (Inactivo es gris a propósito).
 */
export const ESTADOS: Record<EstadoEquipo, { nombre: string; clase: string; barra: string }> = {
  DISPONIBLE: {
    nombre: 'Disponible',
    clase: 'bg-emerald-100 text-emerald-800 dark:bg-emerald-950 dark:text-emerald-300',
    barra: 'bg-emerald-500 dark:bg-emerald-600',
  },
  ASIGNADO: {
    nombre: 'Asignado',
    clase: 'bg-sky-100 text-sky-800 dark:bg-sky-950 dark:text-sky-300',
    barra: 'bg-sky-500 dark:bg-sky-600',
  },
  RESERVADO: {
    nombre: 'Reservado',
    clase: 'bg-violet-100 text-violet-800 dark:bg-violet-950 dark:text-violet-300',
    barra: 'bg-violet-500',
  },
  INOPERATIVO: {
    nombre: 'Inoperativo',
    clase: 'bg-red-100 text-red-800 dark:bg-red-950 dark:text-red-300',
    barra: 'bg-red-600',
  },
  EN_MANTENIMIENTO: {
    nombre: 'En mantenimiento',
    clase: 'bg-amber-100 text-amber-800 dark:bg-amber-950 dark:text-amber-300',
    barra: 'bg-amber-500 dark:bg-amber-600',
  },
  EN_REPARACION: {
    nombre: 'En reparación',
    clase: 'bg-orange-100 text-orange-800 dark:bg-orange-950 dark:text-orange-300',
    barra: 'bg-orange-600',
  },
  INACTIVO: {
    nombre: 'Inactivo',
    clase: 'bg-zinc-200 text-zinc-700 dark:bg-zinc-800 dark:text-zinc-300',
    barra: 'bg-zinc-400 dark:bg-zinc-500',
  },
};

/** Orden fijo de los estados en el gráfico del dashboard (los colores vecinos se distinguen entre sí) */
export const ORDEN_ESTADOS: EstadoEquipo[] = [
  'ASIGNADO',
  'DISPONIBLE',
  'EN_MANTENIMIENTO',
  'RESERVADO',
  'EN_REPARACION',
  'INACTIVO',
  'INOPERATIVO',
];

/** Al escribir: solo hexadecimales, en mayúsculas y de dos en dos (como formatearMac de v1) */
export function formatearMac(valor: string): string {
  return (
    valor
      .replace(/[^0-9a-f]/gi, '')
      .toUpperCase()
      .slice(0, 12)
      .match(/.{1,2}/g) ?? []
  ).join(':');
}

/** Ícono de lucide según el tipo de activo (por palabras del nombre, porque los tipos se crean en el Registro maestro) */
export function iconoDelTipo(tipo: string | null | undefined): string {
  const nombre = (tipo ?? '').toLowerCase();
  const reglas: [RegExp, string][] = [
    [/laptop|port[aá]til|notebook/, 'lucideLaptop'],
    [/celular|smartphone|tel[eé]fono m[oó]vil/, 'lucideSmartphone'],
    [/tablet/, 'lucideTablet'],
    [/impresora|multifuncional|esc[aá]ner/, 'lucidePrinter'],
    [/servidor|server|nas/, 'lucideServer'],
    [/router|switch|access point|firewall|red/, 'lucideRouter'],
    [/televisor|tv|proyector/, 'lucideTv'],
    [/teclado/, 'lucideKeyboard'],
    [/mouse|rat[oó]n/, 'lucideMouse'],
    [/aud[ií]fono|headset|diadema/, 'lucideHeadphones'],
    [/monitor|pantalla|desktop|escritorio|pc|cpu|all in one/, 'lucideMonitor'],
  ];

  return reglas.find(([patron]) => patron.test(nombre))?.[1] ?? 'lucideBox';
}
