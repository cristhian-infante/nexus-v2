import { Component, computed, inject, signal } from '@angular/core';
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
  lucideChevronRight,
  lucideClipboardCheck,
  lucideClipboardList,
  lucideDatabase,
  lucideFactory,
  lucideFileCheck,
  lucideFilePen,
  lucideFiles,
  lucideHeadset,
  lucideKeyRound,
  lucideLaptop,
  lucideLayers,
  lucideLayoutGrid,
  lucideLogOut,
  lucideMonitor,
  lucideMoon,
  lucidePackage,
  lucideSettings2,
  lucideShieldCheck,
  lucideShoppingCart,
  lucideSignature,
  lucideSun,
  lucideTag,
  lucideUser,
  lucideUsers,
} from '@ng-icons/lucide';
import { HlmSidebarImports, HlmSidebarService } from '@spartan-ng/helm/sidebar';
import { filter, map } from 'rxjs';
import { ApiService } from '../nucleo/api.service';
import { guardarApariencia } from '../nucleo/apariencia';
import { SesionService } from '../nucleo/sesion.service';
import { TiempoRealService } from '../nucleo/tiempo-real.service';
import { Campana } from './campana';
import { GrupoMenu, ItemMenu, MENU } from './menu';

/** Diseño general: menú lateral según los permisos del usuario, cabecera con la ubicación actual y el contenido de cada pantalla. */
@Component({
  selector: 'nx-diseno',
  imports: [RouterOutlet, RouterLink, NgIcon, HlmSidebarImports, Campana],
  providers: [
    provideIcons({
      lucideArrowLeftRight,
      lucideBox,
      lucideBuilding2,
      lucideCalendarCheck,
      lucideCalendarDays,
      lucideChartColumn,
      lucideChevronDown,
      lucideChevronRight,
      lucideClipboardCheck,
      lucideClipboardList,
      lucideDatabase,
      lucideFactory,
      lucideFileCheck,
      lucideFilePen,
      lucideFiles,
      lucideHeadset,
      lucideKeyRound,
      lucideLaptop,
      lucideLayers,
      lucideLayoutGrid,
      lucideLogOut,
      lucideMonitor,
      lucideMoon,
      lucidePackage,
      lucideSettings2,
      lucideShieldCheck,
      lucideShoppingCart,
      lucideSignature,
      lucideSun,
      lucideTag,
      lucideUser,
      lucideUsers,
    }),
  ],
  templateUrl: './diseno.html',
})
export class Diseno {
  protected readonly sesion = inject(SesionService);
  private readonly api = inject(ApiService);
  private readonly router = inject(Router);

  /** Submenús que el usuario abrió o cerró a mano (por título); los demás se abren solos si contienen la pantalla actual */
  private readonly submenusElegidos = signal<Record<string, boolean>>({});

  protected readonly oscuro = signal(document.documentElement.classList.contains('dark'));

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

    // En el celular, el panel del menú se cierra al ir a otra pantalla
    const menuLateral = inject(HlmSidebarService);
    this.router.events
      .pipe(
        filter((evento) => evento instanceof NavigationEnd),
        takeUntilDestroyed(),
      )
      .subscribe(() => menuLateral.setOpenMobile(false));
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
  protected readonly iniciales = computed(() => {
    const palabras = (this.sesion.usuario()?.nombre ?? '').trim().split(/\s+/).filter(Boolean);
    const iniciales = (palabras[0]?.[0] ?? '') + (palabras.length > 1 ? palabras[palabras.length - 1][0] : '');

    return iniciales.toUpperCase() || '?';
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
    const oscuro = !this.oscuro();
    guardarApariencia(oscuro ? 'dark' : 'light');
    this.oscuro.set(oscuro);
  }

  /** Cierra la sesión de Nexus y la de Microsoft (si no, al volver entraría solo con la misma cuenta). */
  protected async salir(): Promise<void> {
    await this.api.post('/api/salir').catch(() => undefined);
    const volver = encodeURIComponent(window.location.origin);
    window.location.href = `https://login.microsoftonline.com/common/oauth2/v2.0/logout?post_logout_redirect_uri=${volver}`;
  }

  private contiene(ruta: string, url: string): boolean {
    return ruta === '/' ? url === '/' : url === ruta || url.startsWith(ruta + '/');
  }
}
