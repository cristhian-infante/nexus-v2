import { Component, computed, inject } from '@angular/core';
import { RouterLink, RouterLinkActive, RouterOutlet } from '@angular/router';
import { MsalService } from '@azure/msal-angular';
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
import { HlmSidebarImports } from '@spartan-ng/helm/sidebar';
import { SesionService } from '../nucleo/sesion.service';
import { GrupoMenu, ItemMenu, MENU } from './menu';

/** Diseño general: menú lateral según los permisos del usuario y el contenido de cada pantalla. */
@Component({
  selector: 'nx-diseno',
  imports: [RouterOutlet, RouterLink, RouterLinkActive, NgIcon, HlmSidebarImports],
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
  private readonly msal = inject(MsalService);

  /** Solo los grupos e ítems que el usuario puede ver (igual que nav-main de v1) */
  protected readonly menu = computed<GrupoMenu[]>(() => {
    this.sesion.usuario();
    const visibles = (items: ItemMenu[]): ItemMenu[] =>
      items
        .map((item) => (item.hijos ? { ...item, hijos: visibles(item.hijos) } : item))
        .filter((item) => (item.hijos ? item.hijos.length > 0 : this.sesion.puede(item.permiso)));

    return MENU.map((grupo) => ({ ...grupo, items: visibles(grupo.items) })).filter((grupo) => grupo.items.length > 0);
  });

  protected salir(): void {
    this.msal.logoutRedirect();
  }
}
