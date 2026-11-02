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
  lucideMoon,
  lucidePackage,
  lucideScanLine,
  lucideSettings2,
  lucideShieldCheck,
  lucideShoppingCart,
  lucideSignature,
  lucideSun,
  lucideTag,
  lucideUser,
  lucideUsers,
  lucideWrench,
  lucideFileUp,
} from '@ng-icons/lucide';
import { HlmSidebarImports, HlmSidebarService } from '@spartan-ng/helm/sidebar';
import { filter, map } from 'rxjs';
import { seccionDeAyuda } from '../ayuda/ayuda';
import { EscanerQr } from '../compartido/escaner-qr';
import { iniciales } from '../compartido/iniciales';
import { ListadoServidor } from '../compartido/listado';
import { ApiService } from '../nucleo/api.service';
import { guardarApariencia, temaOscuro } from '../nucleo/apariencia';
import { navegacion } from '../nucleo/conservar-listados';
import { ColaSinConexion } from '../nucleo/cola-sin-conexion';
import { InactividadService } from '../nucleo/inactividad';
import { NotificacionesPush } from '../nucleo/notificaciones-push';
import { SesionService } from '../nucleo/sesion.service';
import { TiempoRealService } from '../nucleo/tiempo-real.service';
import { NovedadesService } from '../novedades/novedades';
import { QueHayDeNuevo } from '../novedades/que-hay-de-nuevo';
import { BuscadorGlobal } from './buscador-global';
import { Campana } from './campana';
import { GrupoMenu, ItemMenu, MENU } from './menu';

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
  imports: [RouterOutlet, RouterLink, NgIcon, HlmSidebarImports, BuscadorGlobal, Campana, EscanerQr, QueHayDeNuevo],
  providers: [
    provideIcons({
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
      lucideMoon,
      lucidePackage,
      lucideScanLine,
      lucideSettings2,
      lucideShieldCheck,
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
    inject(TiempoRealService).conectar();

    // Al bajar por la pantalla, el título pasa a la barra de arriba (celular)
    const alDesplazar = (): void => this.desplazado.set(window.scrollY > 48);
    window.addEventListener('scroll', alDesplazar, { passive: true });
    inject(DestroyRef).onDestroy(() => window.removeEventListener('scroll', alDesplazar));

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
    const conAlVolver = pantalla as { alVolver?: () => void } & object;
    if (typeof conAlVolver.alVolver === 'function') {
      conAlVolver.alVolver();
    } else {
      Object.values(conAlVolver).filter((valor) => valor instanceof ListadoServidor).forEach((listado) => (listado as ListadoServidor<unknown>).refrescar());
    }

    const desplazamiento = navegacion.desplazamientoPendiente;
    navegacion.desplazamientoPendiente = null;
    if (desplazamiento !== null) {
      requestAnimationFrame(() => window.scrollTo({ top: desplazamiento }));
    }
  }

  /** Solo los grupos e ítems que el usuario puede ver (igual que nav-main de v1) */
  protected readonly menu = computed<GrupoMenu[]>(() => {
    this.sesion.usuario();
    const visibles = (items: ItemMenu[]): ItemMenu[] =>
      items
        .map((item) => (item.hijos ? { ...item, hijos: visibles(item.hijos) } : item))
        .filter((item) => (item.hijos ? item.hijos.length > 0 : this.sesion.puede(item.permiso)));

    return MENU.map((grupo) => ({ ...grupo, items: visibles(grupo.items) })).filter((grupo) => grupo.items.length > 0);
  });

  /** Iniciales del usuario para el avatar del pie del menú */
  protected readonly iniciales = computed(() => iniciales(this.sesion.usuario()?.nombre));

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
  protected readonly tituloActual = computed(() => (this.url() === '/' ? 'Inicio' : (this.migas().at(-1)?.titulo ?? 'Nexus')));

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
    this.router.navigate(['/inventario/equipos', etiqueta]);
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
