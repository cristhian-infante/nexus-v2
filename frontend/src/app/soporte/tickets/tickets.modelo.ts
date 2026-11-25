/** Tipos, textos y formatos de la mesa de ayuda (los mismos de v1: types.ts y badges.tsx) */

export type EstadoTicket = 'nuevo' | 'en_progreso' | 'esperando_usuario' | 'resuelto' | 'cerrado';
export type PrioridadTicket = 'baja' | 'media' | 'alta' | 'critica';
export type GrupoTicket = 'soporte' | 'apps';
export type EstadoPlazo =
  'a_tiempo' | 'por_vencer' | 'vencida' | 'pausada' | 'cumplida' | 'incumplida' | 'sin_plazo';

export interface SlaResolucion {
  estado: EstadoPlazo;
  venceEn: string | null;
  restanteSegundos: number | null;
  pausadoDesde: string | null;
}

export interface SlaRespuesta {
  estado: 'pendiente' | 'vencida' | 'cumplida' | 'incumplida' | 'sin_plazo';
  venceEn: string | null;
  cumplidaEn: string | null;
}

export interface Tecnico {
  id: number;
  name: string;
}

export interface TicketResumen {
  id: number;
  codigo: string;
  titulo: string;
  grupo: GrupoTicket;
  estado: EstadoTicket;
  estadoEtiqueta: string;
  prioridad: PrioridadTicket;
  prioridadEtiqueta: string;
  categoria: string | null;
  categoriaIcono: string | null;
  creador: string | null;
  asignado: string | null;
  asignadoId: number | null;
  sede: string | null;
  creadoEn: string;
  actualizadoEn: string;
  respuestas: number;
  sla: SlaResolucion;
}

export interface Contadores {
  activos: number;
  resueltosPorConfirmar: number;
  cerrados: number;
  asignados: number | null;
  sinAsignar: number | null;
  vencidos: number | null;
  /** Abiertos que ningún técnico empezó a atender */
  enEspera: number | null;
}

export interface Bandeja {
  tickets: {
    datos: TicketResumen[];
    pagina: number;
    porPagina: number;
    total: number;
    ultimaPagina: number;
  };
  esTi: boolean;
  puedeRepartir: boolean;
  puedeCrear: boolean;
  tecnicos: Tecnico[];
  resumen: Contadores;
}

export interface Adjunto {
  id: number;
  nombre: string;
  mime: string | null;
  tamano: number;
  esImagen: boolean;
}

export interface TicketDetalleDatos {
  id: number;
  codigo: string;
  titulo: string;
  grupo: GrupoTicket;
  grupoEtiqueta: string;
  estado: EstadoTicket;
  estadoEtiqueta: string;
  prioridad: PrioridadTicket;
  prioridadEtiqueta: string;
  categoria: string | null;
  categoriaIcono: string | null;
  creador: string | null;
  creadorCorreo: string | null;
  asignado: string | null;
  asignadoId: number | null;
  sede: string | null;
  creadoEn: string;
  actualizadoEn: string;
  descripcion: string;
  /** Cuál fue el problema, según el técnico al resolver (la última atención) */
  problema: string | null;
  solucion: string | null;
  moduloSiga: string | null;
  actualizacionSiga: string | null;
  aplicacion: string | null;
  equipo: { id: number; etiqueta: string; tipo: string | null; modelo: string | null } | null;
  resueltoEn: string | null;
  cerradoEn: string | null;
  cerradoPorSilencio: boolean;
  cierreAutomaticoEn: string | null;
  sla: { respuesta: SlaRespuesta; resolucion: SlaResolucion };
  adjuntos: Adjunto[];
}

export interface Comentario {
  id: number;
  cuerpo: string | null;
  esInterno: boolean;
  autor: string | null;
  esMio: boolean;
  esDeQuienReporto: boolean;
  creadoEn: string;
  adjuntos: Adjunto[];
}

export interface Historial {
  id: number;
  campo: string;
  valorAnterior: string | null;
  valorNuevo: string | null;
  usuario: string;
  creadoEn: string;
}

export interface LimitesAdjuntos {
  extensiones: string[];
  maxKb: number;
  maxArchivos: number;
}

export interface Puede {
  gestionar: boolean;
  tomar: boolean;
  asignar: boolean;
  cerrar: boolean;
  comentar: boolean;
  notaInterna: boolean;
  verNotasInternas: boolean;
  confirmar: boolean;
  reabrir: boolean;
}

/** El equipo del ticket, al que TI se conecta para atenderlo */
export interface EquipoRemoto {
  id: number;
  etiqueta: string;
  descripcion: string;
  nombrePc: string | null;
  ip: string | null;
  /** AnyDesk, RustDesk, TeamViewer… con su código */
  accesos: { herramienta: string; codigo: string }[];
}

export interface DetalleTicket {
  ticket: TicketDetalleDatos;
  comentarios: Comentario[];
  historial: Historial[];
  puede: Puede;
  tecnicos: Tecnico[];
  limitesAdjuntos: LimitesAdjuntos;
  /** Solo llega a TI (quien ve las notas internas); null para los demás o si el ticket no tiene equipo */
  conexionRemota: EquipoRemoto | null;
  /** Equipos asignados a quien reportó (solo para quien gestiona): se vinculan con un clic */
  equiposDelSolicitante: EquipoElegible[];
}

export interface CategoriaFormulario {
  id: number;
  nombre: string;
  descripcion: string | null;
  grupo: GrupoTicket;
  pregunta: 'modulo_siga' | 'aplicacion' | null;
  icono: string;
}

export interface Opcion {
  id: number;
  nombre: string;
  descripcion: string | null;
}

/** Un programa de acceso remoto con su ID (herramienta como se guarda: Anydesk, Rustdesk, Teamviewer, Otro) */
export interface AccesoRemoto {
  herramienta: string;
  codigo: string;
}

export interface EquipoElegible {
  id: number;
  etiqueta: string;
  descripcion: string;
  /** Sus accesos remotos guardados (solo en "mis equipos" del formulario) */
  accesos?: AccesoRemoto[];
  /** Es una computadora: solo a esas se conecta TI por acceso remoto (un celular, no) */
  admiteRemoto?: boolean;
}

export interface FormularioTicket {
  categorias: CategoriaFormulario[];
  modulosSiga: Opcion[];
  aplicaciones: Opcion[];
  sedes: Opcion[];
  sedeUsuario: number | null;
  misEquipos: EquipoElegible[];
  limitesAdjuntos: LimitesAdjuntos;
  /** Programas de acceso remoto: valor guardado → nombre visible */
  herramientasRemotas: Record<string, string>;
  /** Ícono de cada programa de acceso remoto que tiene uno: valor guardado → dirección (/api/...?v=...) */
  iconosHerramientas: Record<string, string>;
}

export const API_TICKETS = '/api/soporte/tickets';

export const ESTADOS: { valor: EstadoTicket; etiqueta: string }[] = [
  { valor: 'nuevo', etiqueta: 'En espera' },
  { valor: 'en_progreso', etiqueta: 'En atención' },
  { valor: 'esperando_usuario', etiqueta: 'Esperando usuario' },
  { valor: 'resuelto', etiqueta: 'Resuelto' },
  { valor: 'cerrado', etiqueta: 'Cerrado' },
];

export const PRIORIDADES: { valor: PrioridadTicket; etiqueta: string }[] = [
  { valor: 'baja', etiqueta: 'Baja' },
  { valor: 'media', etiqueta: 'Media' },
  { valor: 'alta', etiqueta: 'Alta' },
  { valor: 'critica', etiqueta: 'Crítica' },
];

export const GRUPOS: { valor: GrupoTicket; etiqueta: string; descripcion: string }[] = [
  {
    valor: 'soporte',
    etiqueta: 'Soporte técnico',
    descripcion:
      'Tu laptop, PC, celular, impresora, internet, correo o algún programa no funciona bien',
  },
  {
    valor: 'apps',
    etiqueta: 'SIGA y aplicaciones',
    descripcion: 'Un error en el SIGA o en una aplicación propia de la empresa (web o móvil)',
  },
];

export const ACTUALIZACIONES_SIGA = [
  { valor: 'erp', etiqueta: 'Actualizar SIGA ERP (producción)' },
  { valor: 'test', etiqueta: 'Actualizar SIGA TEST' },
];

export const CLASES_ESTADO: Record<EstadoTicket, { insignia: string; punto: string }> = {
  nuevo: {
    insignia:
      'border-sky-200 bg-sky-50 text-sky-700 dark:border-sky-900 dark:bg-sky-950/60 dark:text-sky-300',
    punto: 'bg-sky-500',
  },
  en_progreso: {
    insignia:
      'border-indigo-200 bg-indigo-50 text-indigo-700 dark:border-indigo-900 dark:bg-indigo-950/60 dark:text-indigo-300',
    punto: 'bg-indigo-500',
  },
  esperando_usuario: {
    insignia:
      'border-amber-200 bg-amber-50 text-amber-700 dark:border-amber-900 dark:bg-amber-950/60 dark:text-amber-300',
    punto: 'bg-amber-500',
  },
  resuelto: {
    insignia:
      'border-emerald-200 bg-emerald-50 text-emerald-700 dark:border-emerald-900 dark:bg-emerald-950/60 dark:text-emerald-300',
    punto: 'bg-emerald-500',
  },
  cerrado: {
    insignia:
      'border-slate-200 bg-slate-100 text-slate-600 dark:border-slate-800 dark:bg-slate-900 dark:text-slate-400',
    punto: 'bg-slate-400',
  },
};

export const CLASES_PRIORIDAD: Record<PrioridadTicket, { texto: string; icono: string }> = {
  baja: { texto: 'text-slate-500', icono: 'lucideArrowDown' },
  media: { texto: 'text-sky-600 dark:text-sky-400', icono: 'lucideEqual' },
  alta: { texto: 'text-orange-600 dark:text-orange-400', icono: 'lucideArrowUp' },
  critica: { texto: 'text-red-600 dark:text-red-400', icono: 'lucideTriangleAlert' },
};

/** Ícono de lucide (ng-icons) de cada nombre guardado en ticket_categorias.icono */
export const ICONOS_CATEGORIA: Record<string, string> = {
  laptop: 'lucideLaptop',
  monitor: 'lucideMonitor',
  printer: 'lucidePrinter',
  smartphone: 'lucideSmartphone',
  phone: 'lucidePhone',
  wifi: 'lucideWifi',
  globe: 'lucideGlobe',
  mail: 'lucideMail',
  'app-window': 'lucideAppWindow',
  database: 'lucideDatabase',
  'hard-drive': 'lucideHardDrive',
  'key-round': 'lucideKeyRound',
  shield: 'lucideShield',
  tag: 'lucideTag',
  ellipsis: 'lucideEllipsis',
};

export function iconoCategoria(icono: string | null | undefined): string {
  return (icono && ICONOS_CATEGORIA[icono]) || 'lucideTag';
}

/** "2 h 15 min", "3 días", "40 min": cuánto falta o cuánto se pasó. */
export function duracion(segundos: number): string {
  const s = Math.abs(segundos);
  const dias = Math.floor(s / 86400);
  const horas = Math.floor((s % 86400) / 3600);
  const minutos = Math.floor((s % 3600) / 60);

  if (dias >= 1) {
    return `${dias} ${dias === 1 ? 'día' : 'días'}${horas ? ` ${horas} h` : ''}`;
  }
  if (horas >= 1) {
    return `${horas} h${minutos ? ` ${minutos} min` : ''}`;
  }

  return `${Math.max(1, minutos)} min`;
}

/** Segundos que faltan para el plazo (negativo si ya pasó); en pausa, lo que quedaba al pausar. */
export function restante(sla: SlaResolucion, ahora = Date.now()): number {
  if (sla.estado === 'pausada') {
    return sla.restanteSegundos ?? 0;
  }

  return sla.venceEn ? Math.round((new Date(sla.venceEn).getTime() - ahora) / 1000) : 0;
}

/** Texto del plazo de resolución en una línea ("Vence en 2 h", "Vencido hace 1 día", "En pausa"...) */
export function textoPlazo(
  sla: SlaResolucion,
  ahora = Date.now(),
): { texto: string; clase: string } | null {
  switch (sla.estado) {
    case 'a_tiempo':
      return {
        texto: `Vence en ${duracion(restante(sla, ahora))}`,
        clase: 'text-muted-foreground',
      };
    case 'por_vencer':
      return {
        texto: `Vence en ${duracion(restante(sla, ahora))}`,
        clase: 'font-medium text-amber-600 dark:text-amber-400',
      };
    case 'vencida':
      return {
        texto: `Vencido hace ${duracion(restante(sla, ahora))}`,
        clase: 'font-medium text-red-600 dark:text-red-400',
      };
    case 'pausada':
      return { texto: 'En pausa', clase: 'text-slate-500' };
    case 'cumplida':
      return { texto: 'A tiempo', clase: 'text-emerald-600 dark:text-emerald-400' };
    case 'incumplida':
      return { texto: 'Fuera de plazo', clase: 'text-red-600/80 dark:text-red-400/80' };
    default:
      return null;
  }
}

export const RESPUESTA: Record<SlaRespuesta['estado'], { texto: string; clase: string }> = {
  pendiente: { texto: 'Pendiente', clase: 'text-muted-foreground' },
  vencida: { texto: 'Vencida', clase: 'font-medium text-red-600 dark:text-red-400' },
  cumplida: { texto: 'A tiempo', clase: 'text-emerald-600 dark:text-emerald-400' },
  incumplida: { texto: 'Fuera de plazo', clase: 'text-red-600/80 dark:text-red-400/80' },
  sin_plazo: { texto: '—', clase: 'text-muted-foreground' },
};

const formatoFechaHora = new Intl.DateTimeFormat('es-PE', {
  day: 'numeric',
  month: 'short',
  year: 'numeric',
  hour: '2-digit',
  minute: '2-digit',
});

export function fechaHora(iso: string | null | undefined): string {
  return iso ? formatoFechaHora.format(new Date(iso)) : '—';
}

const relativo = new Intl.RelativeTimeFormat('es-PE', { numeric: 'auto' });

/** "hace 5 minutos", "ayer"... Para fechas de más de 30 días muestra la fecha. */
export function haceCuanto(iso: string, ahora = Date.now()): string {
  const segundos = Math.round((new Date(iso).getTime() - ahora) / 1000);
  const abs = Math.abs(segundos);
  if (abs < 60) {
    return 'hace un momento';
  }
  if (abs < 3600) {
    return relativo.format(Math.round(segundos / 60), 'minute');
  }
  if (abs < 86400) {
    return relativo.format(Math.round(segundos / 3600), 'hour');
  }
  if (abs < 86400 * 30) {
    return relativo.format(Math.round(segundos / 86400), 'day');
  }

  return fechaHora(iso);
}

export function tamanoLegible(bytes: number): string {
  return bytes < 1024 * 1024
    ? `${Math.max(1, Math.round(bytes / 1024))} KB`
    : `${(bytes / 1024 / 1024).toFixed(1)} MB`;
}

/** Texto de un evento del historial, como en la conversación de v1 */
export function textoEvento(h: Historial): string {
  switch (h.campo) {
    case 'creado':
      return `registró el ticket ${h.valorNuevo ?? ''}`.trim();
    case 'estado':
      return `cambió el estado a ${h.valorNuevo}`;
    case 'prioridad':
      return `cambió la prioridad a ${h.valorNuevo}`;
    case 'asignado':
      if (!h.valorNuevo) {
        return 'quitó la asignación';
      }
      // Quien se lo asigna a sí mismo lo está tomando: "Ana tomó el ticket", no "Ana asignó el ticket a Ana"
      if (h.valorNuevo === h.usuario) {
        return h.valorAnterior ? `tomó el ticket (lo tenía ${h.valorAnterior})` : 'tomó el ticket';
      }
      return h.valorAnterior
        ? `reasignó el ticket de ${h.valorAnterior} a ${h.valorNuevo}`
        : `asignó el ticket a ${h.valorNuevo}`;
    case 'recordatorio':
      return 'pidió confirmar la solución';
    case 'equipo':
      return h.valorNuevo ? `vinculó el equipo ${h.valorNuevo}` : 'desvinculó el equipo';
    case 'solucion':
      return h.valorNuevo === 'Registrada' ? 'registró la solución' : 'actualizó la solución';
    default:
      return `cambió ${h.campo}`;
  }
}

/** Iniciales para el avatar: "Ana Ruiz" → "AR" */
export function iniciales(nombre: string | null | undefined): string {
  if (!nombre) {
    return '?';
  }
  const partes = nombre
    .replace(/\s*\(.*\)\s*$/, '')
    .trim()
    .split(/\s+/);

  return (
    (partes[0]?.[0] ?? '') + (partes.length > 1 ? partes[partes.length - 1][0] : '')
  ).toUpperCase();
}

const EXTENSION_DE_IMAGEN: Record<string, string> = {
  'image/png': 'png',
  'image/jpeg': 'jpg',
  'image/gif': 'gif',
  'image/webp': 'webp',
};

/**
 * Las imágenes pegadas (Ctrl+V de una captura) como archivos para adjuntar. El navegador las llama
 * siempre "image.png": se renombran "captura-AAAAMMDD-HHMMSS.png" para distinguirlas. Sin imágenes,
 * vacío (y el texto se pega normal). Si también viene texto (celdas de Excel, párrafos de Word, que
 * traen además una imagen de lo copiado) se pega el texto y no se adjunta nada.
 */
export function imagenesPegadas(
  portapapeles: Pick<DataTransfer, 'items'> | null,
  ahora = new Date(),
): File[] {
  if (
    !portapapeles ||
    Array.from(portapapeles.items).some(
      (item) => item.kind === 'string' && item.type === 'text/plain',
    )
  ) {
    return [];
  }
  const dos = (n: number) => String(n).padStart(2, '0');
  const sello = `${ahora.getFullYear()}${dos(ahora.getMonth() + 1)}${dos(ahora.getDate())}-${dos(ahora.getHours())}${dos(ahora.getMinutes())}${dos(ahora.getSeconds())}`;

  const imagenes = Array.from(portapapeles.items)
    .filter((item) => item.kind === 'file' && item.type.startsWith('image/'))
    .map((item) => item.getAsFile())
    .filter((archivo): archivo is File => archivo !== null);

  return imagenes.map((imagen, i) => {
    const extension = EXTENSION_DE_IMAGEN[imagen.type] ?? imagen.type.slice('image/'.length);
    const numero = imagenes.length > 1 ? `-${i + 1}` : '';

    return new File([imagen], `captura-${sello}${numero}.${extension}`, { type: imagen.type });
  });
}

/** Revisa los archivos elegidos con los límites del servidor; devuelve el error o null. */
export function revisarArchivos(archivos: File[], limites: LimitesAdjuntos): string | null {
  if (archivos.length > limites.maxArchivos) {
    return `Puedes adjuntar hasta ${limites.maxArchivos} archivos.`;
  }
  for (const archivo of archivos) {
    const extension = archivo.name.includes('.')
      ? archivo.name.split('.').pop()!.toLowerCase()
      : '';
    if (!limites.extensiones.includes(extension)) {
      return `${archivo.name}: solo se aceptan imágenes, PDF, Word, Excel o texto.`;
    }
    if (archivo.size > limites.maxKb * 1024) {
      return `${archivo.name}: cada archivo puede pesar hasta ${limites.maxKb / 1024} MB.`;
    }
  }

  return null;
}

/** "TIC-00012", "APP-3" (o los antiguos TK-/SA-) o "12": la búsqueda es por número (el servidor la interpreta igual). */
export function esBusquedaPorNumero(texto: string): boolean {
  return /^(?:(tic|app|tk|sa)-?)?0*(\d+)$/i.test(texto.trim());
}

/** Para enviar "datos" como parte JSON de un multipart */
export function parteJson(valor: unknown): Blob {
  return new Blob([JSON.stringify(valor)], { type: 'application/json' });
}

/** Primer error de una respuesta 422 para los adjuntos (adjuntos o adjuntos.N) */
export function errorDeAdjuntos(errores: Record<string, string>): string | undefined {
  return (
    errores['adjuntos'] ??
    Object.entries(errores).find(([campo]) => campo.startsWith('adjuntos.'))?.[1]
  );
}
