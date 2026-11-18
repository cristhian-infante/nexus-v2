import { OpcionFiltro } from '../compartido/filtro-multiple';

/** Tipos de software por URL: /software/{slug} → permisos inventario.{slug}.* (como v1) */
export type SlugSoftware = 'sistemas-operativos' | 'aplicaciones';

/** Con "nuevo" ("Nuevo" o "Nueva", según el género del tipo) se arman el botón y el título del diálogo */
export const TIPOS_SOFTWARE: Record<SlugSoftware, { valor: string; singular: string; nuevo: string; plural: string; descripcion: string }> = {
  'sistemas-operativos': {
    valor: 'sistema_operativo',
    singular: 'sistema operativo',
    nuevo: 'Nuevo',
    plural: 'Sistemas operativos',
    descripcion: 'Sistemas operativos que se instalan en los equipos.',
  },
  aplicaciones: {
    valor: 'aplicacion',
    singular: 'aplicación',
    nuevo: 'Nueva',
    plural: 'Aplicaciones',
    descripcion: 'Aplicaciones y antivirus, con la ficha de las aplicaciones internas.',
  },
};

export interface FilaSoftware {
  id: number;
  tipo: string;
  nombre: string;
  nombreMostrar: string;
  version: string;
  fabricante: string | null;
  arquitectura: string | null;
  descripcion: string | null;
  requiereLicencia: boolean;
  esAntivirus: boolean;
  criticidad: string | null;
  tipoAplicacion: string | null;
  cicloVida: string | null;
  stackFront: string | null;
  stackBack: string | null;
  stackDb: string | null;
  infraestructura: string | null;
  mecanismoDespliegue: string | null;
  repositorioUrl: string | null;
  estado: boolean;
  licencias: number;
  instalaciones: number;
  creadoPor: string | null;
  actualizadoPor: string | null;
  creadoEn: string | null;
  actualizadoEn: string | null;
  /** Tiene imagen (logo): solo las aplicaciones */
  tieneImagen: boolean;
}

export interface Opcion {
  valor: string;
  etiqueta: string;
}

const opciones = (pares: Record<string, string>): Opcion[] => Object.entries(pares).map(([valor, etiqueta]) => ({ valor, etiqueta }));

export const ARQUITECTURAS = ['x64', 'x86', 'arm64'];

/** Ficha de las aplicaciones (constantes de Software en v1) */
export const CRITICIDADES = opciones({
  mision_critica: 'Misión crítica (detiene la operación)',
  alta: 'Alta',
  media: 'Media',
  baja: 'Baja',
});
export const TIPOS_APLICACION = opciones({
  monolito_web: 'Monolito web',
  microservicio_api: 'Microservicio / API',
  batch_job: 'Batch / Job',
  movil: 'Móvil',
  escritorio: 'Escritorio',
  saas: 'SaaS de terceros',
});
export const CICLOS_VIDA = opciones({
  en_desarrollo: 'En desarrollo',
  en_produccion: 'En producción',
  en_mantenimiento: 'En mantenimiento',
  deprecada: 'Deprecada',
  en_retiro: 'En retiro',
});
export const INFRAESTRUCTURAS = opciones({
  on_premise: 'On-premise (servidor propio)',
  azure: 'Nube Azure',
  aws: 'Nube AWS',
  gcp: 'Nube Google',
  hibrido: 'Híbrido',
  hosting: 'Hosting de terceros',
});
export const MECANISMOS_DESPLIEGUE = opciones({
  kubernetes: 'Kubernetes / Helm',
  docker_compose: 'Docker Compose',
  maquina_virtual: 'Máquina virtual',
  bare_metal: 'Bare metal',
});

export function etiquetaDe(lista: Opcion[], valor: string | null | undefined): string {
  return lista.find((o) => o.valor === valor)?.etiqueta ?? valor ?? '—';
}

// =========================================================
//  LICENCIAS
// =========================================================

export const API_LICENCIAS = '/api/software/licencias';

export type Vigencia = 'sin_vencimiento' | 'vigente' | 'por_vencer' | 'vencida';

export interface FilaLicencia {
  id: number;
  softwareId: number;
  software: string;
  softwareTipo: string;
  tipoLicencia: string;
  cantidadPuestos: number;
  enUso: number;
  sinLicencia: number;
  proveedor: string | null;
  numeroDocumento: string | null;
  documentoUrl: string | null;
  costo: number | null;
  moneda: 'PEN' | 'USD' | null;
  fechaAdquisicion: string | null;
  fechaInicio: string | null;
  fechaVencimiento: string | null;
  observaciones: string | null;
  estado: boolean;
  vigencia: Vigencia;
  diasParaVencer: number | null;
  tieneClave: boolean;
  creadoPor: string | null;
  actualizadoPor: string | null;
  creadoEn: string | null;
  actualizadoEn: string | null;
  eliminadoEn: string | null;
  eliminadoPor: string | null;
}

export interface SoftwareOpcion {
  id: number;
  nombre: string;
  tipo: string;
  requiereLicencia: boolean;
}

/** Equipo que usa (o puede usar) una licencia */
export interface EquipoDeLicencia {
  id: number;
  etiqueta: string;
  nombrePc: string | null;
  usuario: string | null;
  otraLicencia: boolean;
  enPapelera: boolean;
}

export const DIAS_POR_VENCER = 30;

export const TIPOS_LICENCIA: OpcionFiltro[] = [
  { valor: 'perpetua', etiqueta: 'Perpetua' },
  { valor: 'suscripcion', etiqueta: 'Suscripción' },
  { valor: 'oem', etiqueta: 'OEM' },
  { valor: 'volumen', etiqueta: 'Volumen' },
  { valor: 'gratuita', etiqueta: 'Gratuita' },
];

export const TIPOS_SOFTWARE_FILTRO: OpcionFiltro[] = [
  { valor: 'sistema_operativo', etiqueta: 'Sistema operativo' },
  { valor: 'aplicacion', etiqueta: 'Aplicación' },
];

export const VIGENCIAS: Record<Vigencia, { etiqueta: string; clase: string }> = {
  vigente: { etiqueta: 'Vigente', clase: 'bg-emerald-100 text-emerald-700 dark:bg-emerald-950 dark:text-emerald-400' },
  por_vencer: { etiqueta: 'Por vencer', clase: 'bg-amber-100 text-amber-700 dark:bg-amber-950 dark:text-amber-400' },
  vencida: { etiqueta: 'Vencida', clase: 'bg-red-100 text-red-700 dark:bg-red-950 dark:text-red-400' },
  sin_vencimiento: { etiqueta: 'Perpetua', clase: 'bg-slate-100 text-slate-700 dark:bg-slate-800 dark:text-slate-300' },
};

export const OPCIONES_VIGENCIA: OpcionFiltro[] = (Object.keys(VIGENCIAS) as Vigencia[]).map((valor) => ({ valor, etiqueta: VIGENCIAS[valor].etiqueta }));

/** "Vence en 12 días", "Venció hace 3 días", "Vence hoy" */
export function textoVencimiento(dias: number | null): string {
  if (dias === null) {
    return 'Sin vencimiento';
  }
  if (dias === 0) {
    return 'Vence hoy';
  }
  if (dias > 0) {
    return `Vence en ${dias} ${dias === 1 ? 'día' : 'días'}`;
  }

  return `Venció hace ${Math.abs(dias)} ${dias === -1 ? 'día' : 'días'}`;
}

export function etiquetaTipoLicencia(valor: string): string {
  return TIPOS_LICENCIA.find((t) => t.valor === valor)?.etiqueta ?? valor;
}

/** "S/ 1,250.50" o "US$ 1,250.50"; null sin costo */
export function textoCosto(costo: number | null, moneda: string | null): string | null {
  if (costo === null || costo === undefined) {
    return null;
  }

  return `${moneda === 'USD' ? 'US$' : 'S/'} ${Number(costo).toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;
}

/** Valores de un parámetro "a,b" que están entre las opciones */
export function valoresConocidos(parametro: string | null, opciones: OpcionFiltro[]): string[] {
  const validos = new Set(opciones.map((o) => o.valor));

  return (parametro ?? '')
    .split(',')
    .map((v) => v.trim())
    .filter((v) => validos.has(v));
}
