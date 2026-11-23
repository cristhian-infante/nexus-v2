import { Component, DestroyRef, computed, effect, inject, signal } from '@angular/core';
import { takeUntilDestroyed, toSignal } from '@angular/core/rxjs-interop';
import { ActivatedRouteSnapshot, NavigationEnd, Router, RouterLink, RouterOutlet } from '@angular/router';
import { NgIcon, provideIcons } from '@ng-icons/core';
import {
  lucideArrowLeftRight,
  lucideBox,
  lucideBuilding2,
  lucideCalendarCheck,
  lucideCalendarDays,
  lucideChartColumn,
  lucideChevronDown,
  lucideChevronLeft,
  lucideChevronRight,
  lucideCircleHelp,
  lucideClipboardCheck,
  lucideClipboardList,
  lucideClipboardPen,
  lucideDatabase,
  lucideFactory,
  lucideFileCheck,
  lucideFilePen,
  lucideFiles,
  lucideHeadset,
  lucideHistory,
  lucideKeyRound,
  lucideLaptop,
  lucideLayers,
  lucideLayoutGrid,
  lucideLogOut,
  lucideMenu,
  lucideMonitor,
  lucideMapPin,
  lucideFileX,
  lucideFileText,
  lucideReceiptText,
  lucideRadioTower,
  lucideSmartphone,
  lucideMoon,
  lucidePackage,
  lucideScanLine,
  lucideSettings2,
  lucideShieldCheck,
  lucideMail,
  lucideShoppingCart,
  lucideSignature,
  lucideSun,
  lucideTag,
  lucideUser,
  lucideUsers,
  lucideWrench,
  lucideFileUp,
  lucideRefreshCw,
} from '@ng-icons/lucide';
import { HlmSidebarImports, HlmSidebarService } from '@spartan-ng/helm/sidebar';
import { filter, map } from 'rxjs';
import { seccionDeAyuda } from '../ayuda/ayuda';
import { EscanerQr } from '../compartido/escaner-qr';
import { VistaRapida } from '../compartido/vista-rapida/vista-rapida';
import { VistaRapidaService } from '../compartido/vista-rapida/vista-rapida.service';
import { iniciales } from '../compartido/iniciales';
import { ListadoServidor } from '../compartido/listado';
import { ApiService } from '../nucleo/api.service';
import { guardarApariencia, temaOscuro } from '../nucleo/apariencia';
import { navegacion } from '../nucleo/conservar-listados';
import { ColaSinConexion } from '../nucleo/cola-sin-conexion';
import { InactividadService } from '../nucleo/inactividad';
import { NotificacionesPush } from '../nucleo/notificaciones-push';
import { SesionService } from '../nucleo/sesion.service';
import { CONFIGURACION } from '../nucleo/configuracion';
import { TiempoRealService, agrupar } from '../nucleo/tiempo-real.service';
import { NovedadesService } from '../novedades/novedades';
import { BuscadorGlobal } from './buscador-global';
import { Campana } from './campana';
import { CondicionMenu, GrupoMenu, ItemMenu, MENU } from './menu';
import { nombreApp } from '../nucleo/marca';

interface PestanaMovil {
  tipo: 'ruta' | 'escanear' | 'menu';
  titulo: string;
  ruta?: string;
  icono?: string;
  permiso?: string;
}

/** Accesos de la barra de abajo en el celular, en orden de preferencia; se muestran los que el usuario puede ver */
const PESTANAS_POSIBLES: PestanaMovil[] = [
  { tipo: 'ruta', titulo: 'Tickets', ruta: '/soporte/tickets', icono: 'lucideHeadset', permiso: 'soporte.tickets.crear' },
  { tipo: 'ruta', titulo: 'Equipos', ruta: '/inventario/equipos', icono: 'lucideBox', permiso: 'inventario.equipos.ver' },
  { tipo: 'ruta', titulo: 'Solicitudes', ruta: '/soporte/solicitudes', icono: 'lucideClipboardList', permiso: 'soporte.solicitudes.crear' },
  { tipo: 'ruta', titulo: 'Vacaciones', ruta: '/operaciones/vacaciones/mias', icono: 'lucideCalendarDays', permiso: 'operaciones.vacaciones.colaborador' },
];

/** Diseño general: menú lateral según los permisos del usuario, cabecera con la ubicación actual y el contenido de cada pantalla. */
@Component({
  selector: 'nx-diseno',
  imports: [RouterOutlet, RouterLink, NgIcon, HlmSidebarImports, BuscadorGlobal, Campana, EscanerQr, VistaRapida],
  providers: [
    provideIcons({
      lucideRefreshCw,
      lucideArrowLeftRight,
      lucideBox,
      lucideBuilding2,
      lucideCalendarCheck,
      lucideCalendarDays,
      lucideChartColumn,
      lucideChevronDown,
      lucideChevronLeft,
      lucideChevronRight,
      lucideCircleHelp,
      lucideClipboardCheck,
      lucideClipboardList,
      lucideClipboardPen,
      lucideDatabase,
      lucideFactory,
      lucideFileCheck,
      lucideFilePen,
      lucideFiles,
      lucideHeadset,
      lucideHistory,
      lucideKeyRound,
      lucideLaptop,
      lucideLayers,
      lucideLayoutGrid,
      lucideLogOut,
      lucideMenu,
      lucideMonitor,
      lucideMapPin,
      lucideFileX,
      lucideFileText,
      lucideReceiptText,
      lucideRadioTower,
      lucideSmartphone,
      lucideMoon,
      lucidePackage,
      lucideScanLine,
      lucideSettings2,
      lucideShieldCheck,
      lucideMail,
      lucideShoppingCart,
      lucideSignature,
      lucideSun,
      lucideTag,
      lucideUser,
      lucideUsers,
      lucideWrench,
      lucideFileUp,
    }),
  ],
  templateUrl: './diseno.html',
})
export class Diseno {
  /** El nombre del sistema (APP_NOMBRE) */
  protected readonly app = nombreApp();
  protected readonly sesion = inject(SesionService);
  private readonly api = inject(ApiService);
  private readonly router = inject(Router);
  private readonly cola = inject(ColaSinConexion);
  private readonly push = inject(NotificacionesPush);

  /** Versión de Nexus (pie del menú) y la etiqueta "Nuevo" de las pantallas nuevas */
  protected readonly novedades = inject(NovedadesService);

  /** Submenús que el usuario abrió o cerró a mano (por título); los demás se abren solos si contienen la pantalla actual */
  private readonly submenusElegidos = signal<Record<string, boolean>>({});

  protected readonly oscuro = temaOscuro;
  private readonly menuLateral = inject(HlmSidebarService);

  /** El lector de QR que abre el botón central de la barra de abajo (celular) */
  readonly escaneando = signal(false);

  /** Si se bajó por la pantalla: en el celular muestra el título en la barra de arriba */
  readonly desplazado = signal(false);

  /** La pantalla que muestra el router-outlet: es la que se actualiza al deslizar hacia abajo */
  private pantallaActual: unknown = null;

  /** Cuánto se jaló hacia abajo desde el tope (celular), en píxeles; null si no se está jalando */
  readonly jalando = signal<number | null>(null);

  /** Se está actualizando la pantalla tras soltar el gesto */
  readonly actualizando = signal(false);

  /** URL actual sin parámetros: decide qué ítem se marca y qué migas se muestran */
  private readonly url = toSignal(
    this.router.events.pipe(
      filter((evento) => evento instanceof NavigationEnd),
      map(() => this.router.url.split(/[?#]/)[0]),
    ),
    { initialValue: this.router.url.split(/[?#]/)[0] },
  );

  constructor() {
    // Una conexión de tiempo real por pestaña, desde que el usuario entra
    const tiempoReal = inject(TiempoRealService);
    tiempoReal.conectar();

    // "Mis informes de baja": se revisa al entrar y con cada aviso (uno nuevo por firmar, uno firmado...)
    void this.cargarInformesBaja();
    const revisarInformesBaja = agrupar(() => void this.cargarInformesBaja(), 1000);
    const dejarDeEscuchar = tiempoReal.escuchar((evento) => evento.tipo === 'notificacion' && revisarInformesBaja());
    inject(DestroyRef).onDestroy(dejarDeEscuchar);

    // La versión que corre (pie del menú). Sus novedades no salen en una ventana: se ven al pulsar la versión
    void this.novedades.cargar();

    // Al bajar por la pantalla, el título pasa a la barra de arriba (celular)
    // y el botón flotante se encoge a un "+" al bajar y vuelve a mostrar su texto al subir (como en Android)
    let anterior = 0;
    const alDesplazar = (): void => {
      const actual = window.scrollY;
      this.desplazado.set(actual > 48);
      if (Math.abs(actual - anterior) > 8) {
        document.documentElement.toggleAttribute('data-fab-compacto', actual > 48 && actual > anterior);
        anterior = actual;
      }
    };
    window.addEventListener('scroll', alDesplazar, { passive: true });
    inject(DestroyRef).onDestroy(() => window.removeEventListener('scroll', alDesplazar));

    this.escucharDeslizarParaActualizar();

    // Tras 20 minutos sin usar Nexus se cierra la sesión
    inject(InactividadService).vigilar(inject(DestroyRef));

    // Al entrar a una pantalla nueva del menú, su etiqueta "Nuevo" desaparece
    effect(() => {
      const ruta = this.ubicacion()?.item.ruta;
      if (ruta) {
        this.novedades.marcarRutaVista(ruta);
      }
    });

    // Lo guardado sin conexión se envía solo al volver la red; las notificaciones push siguen a quien entró
    this.cola.iniciar();
    const usuario = this.sesion.usuario();
    if (usuario) {
      void this.push.alEntrar(usuario.id).catch(() => undefined);
    }
    // El informe de mantenimiento se llena en campo, a veces sin red: su pantalla queda descargada de antemano
    // (el service worker la guarda), también después de publicar una versión nueva
    setTimeout(() => void import('../inventario/mantenimientos/informe-mantenimiento').catch(() => undefined), 5000);

    // En el celular, el panel del menú se cierra al ir a otra pantalla
    this.router.events
      .pipe(
        filter((evento) => evento instanceof NavigationEnd),
        takeUntilDestroyed(),
      )
      .subscribe(() => this.menuLateral.setOpenMobile(false));
  }

  /**
   * Se volvió a un listado conservado (ConservarListados): queda en el mismo sitio de la pantalla y
   * sus datos se actualizan en silencio, con la misma búsqueda, filtros, página y orden. Una pantalla
   * puede decidir qué actualizar con alVolver().
   */
  protected alVolverAlListado(pantalla: unknown): void {
    this.actualizarDatos(pantalla);

    const desplazamiento = navegacion.desplazamientoPendiente;
    navegacion.desplazamientoPendiente = null;
    if (desplazamiento !== null) {
      requestAnimationFrame(() => window.scrollTo({ top: desplazamiento }));
    }
  }

  protected alActivar(pantalla: unknown): void {
    this.pantallaActual = pantalla;
  }

  /**
   * Actualiza los datos de una pantalla con su alVolver() o, si no tiene, con los ListadoServidor que tenga.
   * Devuelve false si la pantalla no tiene nada que actualizar (un formulario, una ficha).
   */
  private actualizarDatos(pantalla: unknown): Promise<unknown> | false {
    const conAlVolver = pantalla as { alVolver?: () => unknown } & object;
    if (!pantalla || typeof pantalla !== 'object') {
      return false;
    }
    if (typeof conAlVolver.alVolver === 'function') {
      return Promise.resolve(conAlVolver.alVolver());
    }
    const listados = Object.values(conAlVolver).filter((valor) => valor instanceof ListadoServidor) as ListadoServidor<unknown>[];

    return listados.length > 0 ? Promise.all(listados.map((listado) => listado.refrescar())) : false;
  }

  /**
   * Celular: en un listado, jalar hacia abajo desde el tope y soltar lo actualiza (como en las apps).
   * Solo cuenta un gesto vertical que empieza con la pantalla arriba del todo y fuera de diálogos y menús.
   */
  private escucharDeslizarParaActualizar(): void {
    const umbral = 72;
    let inicioY: number | null = null;
    let inicioX = 0;

    const alTocar = (evento: TouchEvent): void => {
      const objetivo = evento.target as Element | null;
      const enCapa = objetivo?.closest?.('.cdk-overlay-container, [role="dialog"], .nx-filtro-hoja, nav');
      inicioY = window.scrollY <= 0 && !enCapa && !this.actualizando() && evento.touches.length === 1 ? evento.touches[0].clientY : null;
      inicioX = evento.touches[0]?.clientX ?? 0;
    };
    const alMover = (evento: TouchEvent): void => {
      if (inicioY === null) {
        return;
      }
      const dy = evento.touches[0].clientY - inicioY;
      const dx = Math.abs(evento.touches[0].clientX - inicioX);
      if (dy <= 0 || window.scrollY > 0 || (this.jalando() === null && dx > dy)) {
        inicioY = this.jalando() === null && dx > dy ? null : inicioY;
        this.jalando.set(null);
        return;
      }
      // Resistencia: cuanto más se jala, menos avanza (como en iOS/Android)
      this.jalando.set(Math.min(120, dy * 0.5));
    };
    const alSoltar = (): void => {
      const distancia = this.jalando();
      inicioY = null;
      this.jalando.set(null);
      if (distancia === null || distancia < umbral * 0.75) {
        return;
      }
      const actualizacion = this.actualizarDatos(this.pantallaActual);
      if (actualizacion === false) {
        return;
      }
      this.actualizando.set(true);
      navigator.vibrate?.(10);
      void actualizacion.catch(() => undefined).finally(() => this.actualizando.set(false));
    };

    window.addEventListener('touchstart', alTocar, { passive: true });
    window.addEventListener('touchmove', alMover, { passive: true });
    window.addEventListener('touchend', alSoltar, { passive: true });
    window.addEventListener('touchcancel', alSoltar, { passive: true });
    inject(DestroyRef).onDestroy(() => {
      window.removeEventListener('touchstart', alTocar);
      window.removeEventListener('touchmove', alMover);
      window.removeEventListener('touchend', alSoltar);
      window.removeEventListener('touchcancel', alSoltar);
    });
  }

  /** Si firma informes de baja y cuántos le esperan: la entrada "Mis informes de baja" y su número */
  protected readonly informesBaja = signal<{ firmante: boolean; porFirmar: number }>({ firmante: false, porFirmar: 0 });

  private cumple(condicion?: CondicionMenu): boolean {
    if (condicion === 'firmaInformesBaja') {
      // TI ya tiene la lista completa en Inventario › Actas › Informes de baja
      return this.informesBaja().firmante && !this.sesion.puede('inventario.equipos.ver-detalle');
    }

    return true;
  }

  /** El número junto a la entrada (pendientes por firmar); null si no lleva */
  protected contador(item: ItemMenu): number | null {
    return item.soloSi === 'firmaInformesBaja' && this.informesBaja().porFirmar > 0 ? this.informesBaja().porFirmar : null;
  }

  private async cargarInformesBaja(): Promise<void> {
    try {
      this.informesBaja.set(await this.api.get<{ firmante: boolean; porFirmar: number }>('/api/inventario/bajas/mios/resumen'));
    } catch {
      // Sin conexión: se queda como estaba
    }
  }

  /** Solo los grupos e ítems que el usuario puede ver (igual que nav-main de v1) */
  protected readonly menu = computed<GrupoMenu[]>(() => {
    this.sesion.usuario();
    const visibles = (items: ItemMenu[]): ItemMenu[] =>
      items
        .map((item) => (item.hijos ? { ...item, hijos: visibles(item.hijos) } : item))
        .filter((item) => (item.hijos ? item.hijos.length > 0 : this.sesion.puede(item.permiso) && this.cumple(item.soloSi)));

    return MENU.map((grupo) => ({ ...grupo, items: visibles(grupo.items) })).filter((grupo) => grupo.items.length > 0);
  });

  /** Iniciales del usuario para el avatar del pie del menú */
  protected readonly vistas = inject(VistaRapidaService);
  protected readonly iniciales = computed(() => iniciales(this.sesion.usuario()?.nombre));
  private readonly apiUrl = inject(CONFIGURACION).apiUrl;
  /** Su foto de Microsoft; si no tiene (o falla) quedan las iniciales */
  protected readonly miFotoFallida = signal<string | null>(null);
  protected readonly miFoto = computed(() => {
    const id = this.sesion.usuario()?.id;
    const url = id ? `${this.apiUrl}/api/usuarios/${id}/foto` : null;
    return url && url !== this.miFotoFallida() ? url : null;
  });

  /** Ruta del ítem del menú que corresponde a la pantalla actual (la más larga que la contiene) y su grupo */
  private readonly ubicacion = computed<{ grupo: string; padre?: string; item: ItemMenu } | null>(() => {
    const url = this.url();
    let mejor: { grupo: string; padre?: string; item: ItemMenu } | null = null;
    const revisar = (grupo: string, items: ItemMenu[], padre?: string): void => {
      for (const item of items) {
        if (item.hijos) {
          revisar(grupo, item.hijos, item.titulo);
        } else if (item.ruta && this.contiene(item.ruta, url) && (!mejor || item.ruta.length > (mejor.item.ruta ?? '').length)) {
          mejor = { grupo, padre, item };
        }
      }
    };
    MENU.forEach((grupo) => revisar(grupo.titulo, grupo.items));

    return mejor;
  });

  /** Migas de la cabecera: grupo › sección del menú › pantalla (el título de la ruta, si es otra) */
  protected readonly migas = computed<{ titulo: string; ruta?: string }[]>(() => {
    const url = this.url();
    const ubicacion = this.ubicacion();
    let hoja: ActivatedRouteSnapshot = this.router.routerState.snapshot.root;
    while (hoja.firstChild) {
      hoja = hoja.firstChild;
    }
    const pantalla = (hoja.title ?? '').replace(/\s*·\s*Nexus$/, '');

    if (!ubicacion || ubicacion.item.ruta === '/') {
      return [{ titulo: pantalla && pantalla !== 'Nexus' ? pantalla : 'Dashboard' }];
    }
    const migas: { titulo: string; ruta?: string }[] = [
      { titulo: ubicacion.grupo },
      ...(ubicacion.padre ? [{ titulo: ubicacion.padre }] : []),
      { titulo: ubicacion.item.titulo, ruta: url === ubicacion.item.ruta ? undefined : ubicacion.item.ruta },
    ];
    if (pantalla && pantalla !== ubicacion.item.titulo && url !== ubicacion.item.ruta) {
      migas.push({ titulo: pantalla });
    }

    return migas;
  });

  /**
   * Pestañas de la barra de abajo en el celular: Inicio y hasta tres accesos según los permisos, el
   * botón de escanear en el centro (si puede ver equipos) y "Menú", que abre el menú completo.
   */
  protected readonly pestanasMoviles = computed<PestanaMovil[]>(() => {
    this.sesion.usuario();
    const accesos: PestanaMovil[] = [
      { tipo: 'ruta', titulo: 'Inicio', ruta: '/', icono: 'lucideLayoutGrid' } as PestanaMovil,
      ...PESTANAS_POSIBLES.filter((p) => this.sesion.puede(p.permiso)),
    ].slice(0, 3);
    const pestanas: PestanaMovil[] = [...accesos];
    if (this.sesion.puede('inventario.equipos.ver')) {
      pestanas.splice(Math.min(2, pestanas.length), 0, { tipo: 'escanear', titulo: 'Escanear' });
    }

    return [...pestanas, { tipo: 'menu', titulo: 'Menú' }];
  });

  /** El botón "?": la guía en la sección de la pantalla actual (o su portada) */
  protected readonly enlaceAyuda = computed(() => {
    const seccion = seccionDeAyuda(this.url());

    return seccion ? ['/ayuda', seccion] : ['/ayuda'];
  });

  /** Etiqueta "Nuevo" junto a un ítem (o un submenú que tiene uno nuevo) */
  protected esNuevo(item: ItemMenu): boolean {
    return item.hijos ? item.hijos.some((hijo) => this.novedades.llevaEtiquetaNuevo(hijo.ruta)) : this.novedades.llevaEtiquetaNuevo(item.ruta);
  }

  protected pestanaActiva(ruta: string | undefined): boolean {
    return !!ruta && this.contiene(ruta, this.url());
  }

  /** Título de la pantalla en la barra de arriba del celular (la última miga) */
  protected readonly tituloActual = computed(() => (this.url() === '/' ? 'Inicio' : (this.migas().at(-1)?.titulo ?? nombreApp())));

  /** En una ficha (no en una pantalla del menú), adónde vuelve la flecha de la barra de arriba del celular */
  protected readonly volverA = computed<string | null>(() => {
    const ruta = this.ubicacion()?.item.ruta;
    if (ruta) {
      return ruta !== this.url() ? ruta : null;
    }

    // Pantallas fuera del menú (mi perfil, mi equipo): vuelven al inicio
    return this.url() !== '/' ? '/' : null;
  });

  protected abrirMenu(): void {
    this.menuLateral.setOpenMobile(true);
  }

  protected abrirEquipo(etiqueta: string): void {
    this.vistas.abrir('equipo', etiqueta);
  }

  protected submenuAbierto(item: ItemMenu): boolean {
    return this.submenusElegidos()[item.titulo] ?? this.contieneActual(item);
  }

  protected alternarSubmenu(item: ItemMenu): void {
    const abierto = this.submenuAbierto(item);
    this.submenusElegidos.update((elegidos) => ({ ...elegidos, [item.titulo]: !abierto }));
  }

  /** Si la pantalla actual está dentro de este submenú (marca al padre y lo abre) */
  protected contieneActual(item: ItemMenu): boolean {
    const actual = this.ubicacion()?.item.ruta;

    return !!actual && !!item.hijos?.some((hijo) => hijo.ruta === actual);
  }

  protected esActual(item: ItemMenu): boolean {
    return !!item.ruta && this.ubicacion()?.item.ruta === item.ruta;
  }

  protected alternarTema(): void {
    guardarApariencia(this.oscuro() ? 'light' : 'dark');
  }

  /** Cierra la sesión de Nexus y la de Microsoft (si no, al volver entraría solo con la misma cuenta). */
  protected async salir(): Promise<void> {
    // Este dispositivo deja de recibir los avisos de esta persona y no queda nada suyo para abrir sin conexión
    await this.push.desactivar().catch(() => undefined);
    await this.cola.olvidarLecturas();
    this.sesion.olvidar();
    await this.api.post('/api/salir').catch(() => undefined);
    const volver = encodeURIComponent(window.location.origin);
    window.location.href = `https://login.microsoftonline.com/common/oauth2/v2.0/logout?post_logout_redirect_uri=${volver}`;
  }

  private contiene(ruta: string, url: string): boolean {
    return ruta === '/' ? url === '/' : url === ruta || url.startsWith(ruta + '/');
  }
}
