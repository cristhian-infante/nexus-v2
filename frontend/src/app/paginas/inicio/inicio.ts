import { DatePipe, DecimalPipe } from '@angular/common';
import { Component, OnInit, computed, inject, signal } from '@angular/core';
import { ActivatedRoute, RouterLink } from '@angular/router';
import { NgIcon, provideIcons } from '@ng-icons/core';
import {
  lucideArrowRight,
  lucideArrowUpRight,
  lucideBox,
  lucideCalendarX,
  lucideChevronRight,
  lucideClipboardList,
  lucideClock,
  lucideHeadset,
  lucideHourglass,
  lucideInbox,
  lucideKeyRound,
  lucideLaptop,
  lucideMessageCircle,
  lucidePlus,
  lucideTriangleAlert,
  lucideUserCheck,
  lucideWrench,
  lucideCalendarDays,
  lucideFileSignature,
  lucideUserX,
  lucideBookmark,
  lucideUsers,
} from '@ng-icons/lucide';
import { HlmButtonImports } from '@spartan-ng/helm/button';
import { HlmInputImports } from '@spartan-ng/helm/input';
import { ListadoServidor } from '../../compartido/listado';
import { Paginacion } from '../../compartido/paginacion';
import { Ver } from '../../compartido/vista-rapida/ver.directive';
import { ESTADOS, EstadoEquipo, ORDEN_ESTADOS } from '../../inventario/equipos/equipos.modelo';
import { ApiService, Pagina } from '../../nucleo/api.service';
import { avisos } from '../../nucleo/avisos';
import { nombreApp } from '../../nucleo/marca';
import { SesionService } from '../../nucleo/sesion.service';
import { MiEquipo, MisEquipos } from './mis-equipos';
import { MiFirmaCorreo } from '../../operaciones/firmas-correo/mi-firma-correo';
import { QuienEstaFuera } from '../../operaciones/vacaciones/quien-esta-fuera';
import { IndicadoresTi } from './indicadores-ti';

interface TicketResumido {
  id: number;
  codigo: string;
  titulo: string;
  estadoEtiqueta: string;
  prioridadEtiqueta: string;
  categoria: string | null;
  venceResolucionAt: string | null;
}

interface SolicitudResumida {
  id: number;
  codigo: string;
  persona: string;
  estadoEtiqueta: string;
  creadaAt: string;
}

interface Resumen {
  global: boolean;
  estadisticas: {
    total: number;
    activos: number;
    estados: {
      estado: EstadoEquipo;
      total: number;
      porcentaje: number;
      porTipo: { tipo: string; total: number }[];
    }[];
  } | null;
  misEquipos: MiEquipo[];
  acciones: { crearTicket: boolean; crearSolicitud: boolean };
  mios: {
    ticketsActivos: number;
    ticketsEsperandoRespuesta: number;
    ticketsPorConfirmar: number;
    solicitudesEnCurso: number;
    solicitudesPorAprobar: number;
    mantenimientosPorFirmar: number;
    /** Actas de sus equipos e informes de baja que esperan su firma */
    actasPorFirmar?: number;
    informesBajaPorFirmar?: number;
    /** El próximo mantenimiento programado de un equipo del usuario */
    proximoMantenimiento: { id: number; etiqueta: string; fecha: string } | null;
    tickets: TicketResumido[];
    solicitudes: SolicitudResumida[];
  };
  soporte: {
    abiertos: number;
    sinAsignar: number;
    vencidos: number;
    misAsignados: number;
    creadosHoy: number;
    resueltosSemana: number;
    cola: TicketResumido[];
  } | null;
  solicitudesTi: { porAtender: number; enAtencion: number } | null;
  licencias: {
    porVencer: number;
    vencidas: number;
    instalacionesSinLicencia: number;
    proximas: {
      id: number;
      software: string;
      fechaVencimiento: string;
      diasParaVencer: number;
      vigencia: string;
    }[];
  } | null;
  /** Para TI: actas que la persona subió firmadas en papel, esperando su revisión */
  actasPapelPorRevisar?: number | null;
  /** Para TI: lo del inventario que hay que arreglar a mano (Calidad de datos) */
  datosPorRevisar?: {
    asignadosSinPersona: number;
    personasDuplicadas: number;
    /** Quienes dejaron la empresa y aún tienen equipos */
    cesadosConEquipos?: number;
    /** Quienes entraron en los últimos 30 días y no tienen equipo */
    ingresosSinEquipo?: number;
    /** Reservados sin saber para quién, o con la reserva vencida */
    reservasPorRevisar?: number;
  } | null;
  /** Para TI (todos) o para el técnico (los suyos) */
  mantenimientos: {
    atrasados: number;
    estaSemana: number;
    porFirmar: number;
    cerradosMes: number;
    proximos: {
      id: number;
      programacionId: number;
      etiqueta: string;
      fecha: string;
      estado: string;
      tecnico: string | null;
      persona: string | null;
      atrasado: boolean;
    }[];
  } | null;
}

interface EquipoDeEstado {
  id: number;
  etiqueta: string;
  tipo: string | null;
  fabricante: string | null;
  modelo: string | null;
  numeroSerie: string | null;
  sede: string | null;
  usuario: string | null;
}

/** Una cifra del resumen de TI: lleva a su pantalla; "aviso" (lo urgente) va en rojo junto al detalle */
interface CifraResumen {
  titulo: string;
  valor: number;
  detalle: string;
  aviso?: string;
  ruta: string;
  parametros?: Record<string, string>;
  icono: string;
}

/** Tarjeta de "Pendientes": solo se muestra si hay algo (como v1) */
interface Pendiente {
  texto: string;
  total: number;
  ruta: string;
  parametros?: Record<string, string>;
  icono: string;
  /** Lo vencido se marca en rojo; lo demás, en ámbar */
  urgente?: boolean;
  /** La sección de la página a la que lleva (#sin-persona) */
  fragmento?: string;
}

/** "1 ticket vencido", "3 tickets vencidos" */
function cantidad(n: number, singular: string, plural: string): string {
  return `${n} ${n === 1 ? singular : plural}`;
}

/** "a, b y c" */
function enumerar(partes: string[]): string {
  return partes.length > 1
    ? `${partes.slice(0, -1).join(', ')} y ${partes.at(-1)}`
    : (partes[0] ?? '');
}

/**
 * El mensaje bajo el saludo: si hay algo urgente lo dice (no promete "todo bajo control" con tickets vencidos); si no,
 * invita a ver el resumen. En el panel de TI habla de los equipos de la empresa; en el del colaborador, de lo suyo.
 */
export function mensajeDelDia(r: Pick<Resumen, 'global' | 'soporte' | 'mios'> | null): string {
  if (!r) {
    return '';
  }
  if (r.global) {
    const s = r.soporte;
    const urgentes = [
      s?.vencidos ? cantidad(s.vencidos, 'ticket vencido', 'tickets vencidos') : '',
      s?.sinAsignar ? `${s.sinAsignar} sin asignar` : '',
    ].filter(Boolean);
    return urgentes.length
      ? `Tienes ${enumerar(urgentes)}. Empieza por ahí; el resto del resumen está abajo.`
      : 'Todo bajo control. Aquí tienes el resumen de los equipos, la mesa de ayuda y las solicitudes.';
  }
  const m = r.mios;
  const pendientes = [
    m.actasPorFirmar ? cantidad(m.actasPorFirmar, 'acta por firmar', 'actas por firmar') : '',
    m.ticketsEsperandoRespuesta
      ? cantidad(
          m.ticketsEsperandoRespuesta,
          'ticket esperando tu respuesta',
          'tickets esperando tu respuesta',
        )
      : '',
    m.solicitudesPorAprobar
      ? cantidad(m.solicitudesPorAprobar, 'solicitud por aprobar', 'solicitudes por aprobar')
      : '',
    m.mantenimientosPorFirmar
      ? cantidad(m.mantenimientosPorFirmar, 'mantenimiento por firmar', 'mantenimientos por firmar')
      : '',
  ].filter(Boolean);
  return pendientes.length
    ? `Tienes ${enumerar(pendientes)}. Aquí abajo está todo lo tuyo.`
    : 'Todo al día. Aquí tienes tus equipos, tus tickets y tus solicitudes.';
}

/**
 * Dashboard (DashboardController + PanelResumen de v1): pendientes, mis equipos, mis tickets y
 * solicitudes, la mesa de ayuda para quien atiende, licencias por vencer y, con el permiso global,
 * los equipos por estado.
 */
@Component({
  selector: 'nx-inicio',
  imports: [
    IndicadoresTi,
    RouterLink,
    Ver,
    DatePipe,
    DecimalPipe,
    NgIcon,
    HlmButtonImports,
    HlmInputImports,
    Paginacion,
    MisEquipos,
    MiFirmaCorreo,
    QuienEstaFuera,
  ],
  providers: [
    provideIcons({
      lucideArrowUpRight,
      lucideArrowRight,
      lucideBox,
      lucideCalendarX,
      lucideChevronRight,
      lucideClipboardList,
      lucideClock,
      lucideHeadset,
      lucideHourglass,
      lucideInbox,
      lucideKeyRound,
      lucideLaptop,
      lucideMessageCircle,
      lucidePlus,
      lucideTriangleAlert,
      lucideUserCheck,
      lucideWrench,
      lucideCalendarDays,
      lucideFileSignature,
      lucideUserX,
      lucideBookmark,
      lucideUsers,
    }),
  ],
  templateUrl: './inicio.html',
})
export class Inicio implements OnInit {
  private readonly http = inject(ApiService);
  protected readonly sesion = inject(SesionService);
  protected readonly sinPermiso = inject(ActivatedRoute).snapshot.queryParamMap.has('sinPermiso');
  protected readonly estados = ESTADOS;

  readonly resumen = signal<Resumen | null>(null);
  /** El nombre del sistema (APP_NOMBRE): la marca de agua del saludo */
  protected readonly app = nombreApp();
  /** Bajo el saludo: lo urgente si lo hay; si no, "todo bajo control" */
  readonly mensaje = computed(() => mensajeDelDia(this.resumen()));
  readonly estadoElegido = signal<EstadoEquipo | null>(null);
  readonly equiposDelEstado = new ListadoServidor<EquipoDeEstado>((buscar, pagina) =>
    this.http.get<Pagina<EquipoDeEstado>>('/api/panel/equipos-por-estado', {
      estado: this.estadoElegido(),
      buscar,
      pagina,
    }),
  );

  /** Primer nombre para el saludo */
  readonly primerNombre = computed(
    () => (this.sesion.usuario()?.nombre ?? '').trim().split(/\s+/)[0] ?? '',
  );

  readonly saludo = (() => {
    const hora = new Date().getHours();

    return hora < 12 ? 'Buenos días' : hora < 19 ? 'Buenas tardes' : 'Buenas noches';
  })();

  readonly hoy = new Date();

  /** Estados del gráfico en su orden fijo (el color sigue al estado, no a su tamaño) */
  readonly estadosOrdenados = computed(() => {
    const estados = this.resumen()?.estadisticas?.estados ?? [];

    return ORDEN_ESTADOS.map((estado) => estados.find((s) => s.estado === estado)).filter(
      (s) => !!s,
    );
  });

  readonly porTipoDelElegido = computed(
    () => this.estadosOrdenados().find((s) => s.estado === this.estadoElegido())?.porTipo ?? [],
  );

  readonly pendientes = computed<Pendiente[]>(() => {
    const r = this.resumen();
    if (!r) {
      return [];
    }
    const lista: Pendiente[] = [
      {
        texto: 'Actas por firmar',
        total: r.mios.actasPorFirmar ?? 0,
        ruta: '/inventario/actas',
        icono: 'lucideFileSignature',
      },
      {
        texto: 'Actas en papel por revisar',
        total: r.actasPapelPorRevisar ?? 0,
        ruta: '/inventario/actas/todas',
        parametros: { estado: 'EN_REVISION' },
        icono: 'lucideFileSignature',
      },
      {
        texto: 'Informes de baja por firmar',
        total: r.mios.informesBajaPorFirmar ?? 0,
        ruta: '/inventario/bajas',
        icono: 'lucideFileSignature',
      },
      {
        texto: 'Solicitudes por aprobar',
        total: r.mios.solicitudesPorAprobar,
        ruta: '/soporte/solicitudes',
        parametros: { vista: 'por_aprobar' },
        icono: 'lucideClipboardList',
      },
      {
        texto: 'Tickets esperando tu respuesta',
        total: r.mios.ticketsEsperandoRespuesta,
        ruta: '/soporte/tickets',
        parametros: { estado: 'esperando_usuario' },
        icono: 'lucideMessageCircle',
      },
      {
        texto: 'Tickets resueltos por confirmar',
        total: r.mios.ticketsPorConfirmar,
        ruta: '/soporte/tickets',
        parametros: { estado: 'resuelto' },
        icono: 'lucideUserCheck',
      },
      {
        texto: 'Tickets sin asignar',
        total: r.soporte?.sinAsignar ?? 0,
        ruta: '/soporte/tickets',
        parametros: { vista: 'sin_asignar' },
        icono: 'lucideInbox',
      },
      {
        texto: 'Tickets vencidos',
        total: r.soporte?.vencidos ?? 0,
        ruta: '/soporte/tickets',
        parametros: { vista: 'vencidos' },
        icono: 'lucideTriangleAlert',
        urgente: true,
      },
      {
        texto: 'Solicitudes por atender',
        total: r.solicitudesTi?.porAtender ?? 0,
        ruta: '/soporte/solicitudes',
        parametros: { vista: 'ti' },
        icono: 'lucideHourglass',
      },
      {
        texto: 'Informes de mantenimiento por firmar',
        total: r.mios.mantenimientosPorFirmar,
        ruta: '/inventario/mantenimientos/mios',
        icono: 'lucideWrench',
      },
      {
        texto: 'Mantenimientos atrasados',
        total: r.mantenimientos?.atrasados ?? 0,
        ruta: this.rutaDeMantenimientos(r),
        icono: 'lucideWrench',
        urgente: true,
      },
      {
        texto: 'Licencias vencidas',
        total: r.licencias?.vencidas ?? 0,
        ruta: '/software/licencias',
        parametros: { vigencia: 'vencida' },
        icono: 'lucideCalendarX',
        urgente: true,
      },
      {
        texto: 'Licencias por vencer',
        total: r.licencias?.porVencer ?? 0,
        ruta: '/software/licencias',
        parametros: { vigencia: 'por_vencer' },
        icono: 'lucideKeyRound',
      },
      {
        texto: 'Cesados que aún tienen equipos',
        total: r.datosPorRevisar?.cesadosConEquipos ?? 0,
        ruta: '/inventario/calidad-datos',
        fragmento: 'cesados',
        icono: 'lucideUserX',
        urgente: true,
      },
      {
        texto: 'Ingresos recientes sin equipo',
        total: r.datosPorRevisar?.ingresosSinEquipo ?? 0,
        ruta: '/inventario/calidad-datos',
        fragmento: 'ingresos',
        icono: 'lucideUsers',
      },
      {
        texto: 'Reservas por revisar',
        total: r.datosPorRevisar?.reservasPorRevisar ?? 0,
        ruta: '/inventario/calidad-datos',
        fragmento: 'reservas',
        icono: 'lucideBookmark',
      },
      {
        texto: 'Equipos asignados sin persona',
        total: r.datosPorRevisar?.asignadosSinPersona ?? 0,
        ruta: '/inventario/calidad-datos',
        fragmento: 'sin-persona',
        icono: 'lucideUserX',
      },
      {
        texto: 'Personas duplicadas',
        total: r.datosPorRevisar?.personasDuplicadas ?? 0,
        ruta: '/inventario/calidad-datos',
        fragmento: 'personas',
        icono: 'lucideUsers',
      },
    ];

    return lista.filter((p) => p.total > 0);
  });

  /** Resumen para TI (panel global): una cifra por área, con lo que conviene mirar debajo */
  readonly resumenTi = computed<CifraResumen[]>(() => {
    const r = this.resumen();
    if (!r?.global) {
      return [];
    }
    const cifras: CifraResumen[] = [];
    if (r.estadisticas) {
      cifras.push({
        titulo: 'Equipos',
        valor: r.estadisticas.total,
        detalle: `${r.estadisticas.activos} en uso o disponibles`,
        ruta: '/inventario/equipos',
        icono: 'lucideBox',
      });
    }
    if (r.soporte) {
      const s = r.soporte;
      cifras.push({
        titulo: 'Tickets abiertos',
        valor: s.abiertos,
        detalle: `${s.sinAsignar} sin asignar`,
        aviso:
          s.vencidos > 0 ? `${s.vencidos} ${s.vencidos === 1 ? 'vencido' : 'vencidos'}` : undefined,
        ruta: '/soporte/tickets',
        parametros: { bandeja: 'activos' },
        icono: 'lucideHeadset',
      });
    }
    if (r.mantenimientos) {
      const m = r.mantenimientos;
      cifras.push({
        titulo: 'Mantenimientos',
        valor: m.estaSemana,
        detalle: 'en los próximos 7 días',
        aviso:
          m.atrasados > 0
            ? `${m.atrasados} ${m.atrasados === 1 ? 'atrasado' : 'atrasados'}`
            : undefined,
        ruta: this.rutaDeMantenimientos(r),
        icono: 'lucideWrench',
      });
    }
    if (r.licencias) {
      const l = r.licencias;
      cifras.push({
        titulo: 'Licencias por vencer',
        valor: l.porVencer,
        detalle: 'en los próximos 30 días',
        aviso:
          l.vencidas > 0 ? `${l.vencidas} ${l.vencidas === 1 ? 'vencida' : 'vencidas'}` : undefined,
        ruta: '/software/licencias',
        parametros: { vigencia: 'por_vencer' },
        icono: 'lucideKeyRound',
      });
    }

    return cifras;
  });

  /** Las cifras de la mesa de ayuda, cada una con la bandeja de Tickets que abre */
  cifrasSoporte(
    s: NonNullable<Resumen['soporte']>,
  ): { titulo: string; valor: number; bandeja: string; alerta: boolean }[] {
    return [
      { titulo: 'Abiertos', valor: s.abiertos, bandeja: 'activos', alerta: false },
      { titulo: 'Asignados a mí', valor: s.misAsignados, bandeja: 'asignados', alerta: false },
      { titulo: 'Sin asignar', valor: s.sinAsignar, bandeja: 'sin_asignar', alerta: false },
      { titulo: 'Vencidos', valor: s.vencidos, bandeja: 'vencidos', alerta: s.vencidos > 0 },
    ];
  }

  /** El técnico sin acceso al listado va a la programación de su mantenimiento más atrasado */
  rutaDeMantenimientos(r: Resumen): string {
    const primero = r.mantenimientos?.proximos[0];
    return this.sesion.puede('inventario.mantenimientos.ver') || !primero
      ? '/inventario/mantenimientos'
      : `/inventario/mantenimientos/${primero.programacionId}`;
  }

  async ngOnInit(): Promise<void> {
    try {
      this.resumen.set(await this.http.get<Resumen>('/api/panel'));
    } catch (error) {
      avisos.error(error);
    }
  }

  verEstado(estado: EstadoEquipo): void {
    this.estadoElegido.set(this.estadoElegido() === estado ? null : estado);
    if (this.estadoElegido()) {
      this.equiposDelEstado.busqueda.set('');
      this.equiposDelEstado.cargar(1);
    }
  }
}
