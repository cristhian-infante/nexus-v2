import { Component, computed, inject } from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { NavigationEnd, Router, RouterLink, RouterLinkActive, RouterOutlet } from '@angular/router';
import { NgIcon, provideIcons } from '@ng-icons/core';
import {
  lucideBox,
  lucideCalendarDays,
  lucideChartColumn,
  lucideChevronRight,
  lucideCircleCheck,
  lucideClipboardCheck,
  lucideClipboardList,
  lucideDatabase,
  lucideFileCheck,
  lucideHeadset,
  lucideLayoutGrid,
  lucideLogOut,
  lucidePackage,
  lucideSettings2,
  lucideShieldCheck,
  lucideShoppingCart,
  lucideUser,
} from '@ng-icons/lucide';
import { HlmSidebarImports, HlmSidebarService } from '@spartan-ng/helm/sidebar';
import { filter } from 'rxjs';
import { ApiService } from '../nucleo/api.service';
import { SesionService } from '../nucleo/sesion.service';
import { TiempoRealService } from '../nucleo/tiempo-real.service';
import { Campana } from './campana';
import { GrupoMenu, ItemMenu, MENU } from './menu';

/** Diseño general: menú lateral según los permisos del usuario y el contenido de cada pantalla. */
@Component({
  selector: 'nx-diseno',
  imports: [RouterOutlet, RouterLink, RouterLinkActive, NgIcon, HlmSidebarImports, Campana],
  providers: [
    provideIcons({
      lucideBox,
      lucideCalendarDays,
      lucideChartColumn,
      lucideChevronRight,
      lucideCircleCheck,
      lucideClipboardCheck,
      lucideClipboardList,
      lucideDatabase,
      lucideFileCheck,
      lucideHeadset,
      lucideLayoutGrid,
      lucideLogOut,
      lucidePackage,
      lucideSettings2,
      lucideShieldCheck,
      lucideShoppingCart,
      lucideUser,
    }),
  ],
  templateUrl: './diseno.html',
})
export class Diseno {
  protected readonly sesion = inject(SesionService);
  private readonly api = inject(ApiService);

  constructor() {
    // Una conexión de tiempo real por pestaña, desde que el usuario entra
    inject(TiempoRealService).conectar();

    // En el celular, el panel del menú se cierra al ir a otra pantalla
    const menuLateral = inject(HlmSidebarService);
    inject(Router)
      .events.pipe(filter((evento) => evento instanceof NavigationEnd), takeUntilDestroyed())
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

  /** Cierra la sesión de Nexus y la de Microsoft (si no, al volver entraría solo con la misma cuenta). */
  protected async salir(): Promise<void> {
    await this.api.post('/api/salir').catch(() => undefined);
    const volver = encodeURIComponent(window.location.origin);
    window.location.href = `https://login.microsoftonline.com/common/oauth2/v2.0/logout?post_logout_redirect_uri=${volver}`;
  }
}
