/** Tipos de la API de equipos (EquipoDtos y EquipoConsultas del backend). */

export type EstadoEquipo = 'DISPONIBLE' | 'ASIGNADO' | 'RESERVADO' | 'INOPERATIVO' | 'EN_MANTENIMIENTO' | 'EN_REPARACION' | 'INACTIVO';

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
  numeroSerie: string | null;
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
  asignacionActual: { id: number; persona: string | null; dni: string | null; desde: string } | null;
  historialDeEstados: { estadoAnterior: string | null; estadoNuevo: string; motivo: string | null; fecha: string; usuario: string | null }[];
  historialDeAsignaciones: { id: number; persona: string | null; dni: string | null; desde: string; hasta: string | null; tipo: string | null; motivoDevolucion: string | null;
    actas: { id: number; codigo: string; tipo: 'ENTREGA' | 'DEVOLUCION' | 'VENTA'; estado: 'PENDIENTE' | 'APROBADO' | 'RECHAZADO' }[];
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

export interface OpcionesEquipo {
  tiposActivo: Referencia[];
  fabricantes: { id: number; nombre: string; tipoActivoIds: number[] }[];
  modelos: { id: number; nombre: string; fabricanteId: number; tipoActivoId: number }[];
  empresas: Referencia[];
  sedes: Referencia[];
  sistemasOperativos: Referencia[];
  aplicaciones: { id: number; nombre: string; esAntivirus: boolean }[];
  estados: EstadoEquipo[];
  herramientasRemotas: Record<string, string>;
}

/**
 * Nombre y colores de cada estado (los mismos de v1). "barra" es el color del estado en el gráfico del
 * dashboard: validado para daltonismo en el orden de ORDEN_ESTADOS (Inactivo es gris a propósito).
 */
export const ESTADOS: Record<EstadoEquipo, { nombre: string; clase: string; barra: string }> = {
  DISPONIBLE: { nombre: 'Disponible', clase: 'bg-emerald-100 text-emerald-800 dark:bg-emerald-950 dark:text-emerald-300', barra: 'bg-emerald-500 dark:bg-emerald-600' },
  ASIGNADO: { nombre: 'Asignado', clase: 'bg-sky-100 text-sky-800 dark:bg-sky-950 dark:text-sky-300', barra: 'bg-sky-500 dark:bg-sky-600' },
  RESERVADO: { nombre: 'Reservado', clase: 'bg-violet-100 text-violet-800 dark:bg-violet-950 dark:text-violet-300', barra: 'bg-violet-500' },
  INOPERATIVO: { nombre: 'Inoperativo', clase: 'bg-red-100 text-red-800 dark:bg-red-950 dark:text-red-300', barra: 'bg-red-600' },
  EN_MANTENIMIENTO: { nombre: 'En mantenimiento', clase: 'bg-amber-100 text-amber-800 dark:bg-amber-950 dark:text-amber-300', barra: 'bg-amber-500 dark:bg-amber-600' },
  EN_REPARACION: { nombre: 'En reparación', clase: 'bg-orange-100 text-orange-800 dark:bg-orange-950 dark:text-orange-300', barra: 'bg-orange-600' },
  INACTIVO: { nombre: 'Inactivo', clase: 'bg-zinc-200 text-zinc-700 dark:bg-zinc-800 dark:text-zinc-300', barra: 'bg-zinc-400 dark:bg-zinc-500' },
};

/** Orden fijo de los estados en el gráfico del dashboard (los colores vecinos se distinguen entre sí) */
export const ORDEN_ESTADOS: EstadoEquipo[] = ['ASIGNADO', 'DISPONIBLE', 'EN_MANTENIMIENTO', 'RESERVADO', 'EN_REPARACION', 'INACTIVO', 'INOPERATIVO'];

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

/** Ícono de lucide según el tipo de activo (por palabras del nombre, porque los tipos se crean en el Registro Maestro) */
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
