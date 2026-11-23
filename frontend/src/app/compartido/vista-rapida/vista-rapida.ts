import { Component, DestroyRef, computed, inject } from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { NavigationStart, Router, RouterLink } from '@angular/router';
import { NgIcon, provideIcons } from '@ng-icons/core';
import { lucideArrowLeft, lucideExternalLink } from '@ng-icons/lucide';
import { HlmButtonImports } from '@spartan-ng/helm/button';
import { HlmDialogImports } from '@spartan-ng/helm/dialog';
import { filter } from 'rxjs';
import { NOMBRE_VISTA, VistaRapidaService, rutaDe } from './vista-rapida.service';
import { VistaActa } from './vistas/vista-acta';
import { VistaAsignacion } from './vistas/vista-asignacion';
import { VistaEquipo } from './vistas/vista-equipo';
import { VistaLinea } from './vistas/vista-linea';
import { VistaMantenimiento } from './vistas/vista-mantenimiento';
import { VistaPersona } from './vistas/vista-persona';
import { VistaSolicitud } from './vistas/vista-solicitud';
import { VistaTicket } from './vistas/vista-ticket';

/**
 * El modal de la vista rápida (va una sola vez, en el diseño de la app). Muestra el de encima de la pila; Atrás vuelve
 * al anterior, la X o Esc cierran todos y «Abrir ficha completa» lleva a la página de siempre.
 */
@Component({
  selector: 'nx-vista-rapida',
  imports: [
    RouterLink,
    NgIcon,
    HlmButtonImports,
    HlmDialogImports,
    VistaEquipo,
    VistaPersona,
    VistaActa,
    VistaAsignacion,
    VistaLinea,
    VistaTicket,
    VistaSolicitud,
    VistaMantenimiento,
  ],
  providers: [provideIcons({ lucideArrowLeft, lucideExternalLink })],
  template: `
    <hlm-dialog [state]="vistas.actual() ? 'open' : 'closed'" (closed)="vistas.cerrar()">
      <hlm-dialog-content
        *hlmDialogPortal="let ctx"
        class="flex max-h-[88vh] flex-col gap-0 p-0 sm:max-w-2xl"
      >
        @if (vistas.anterior(); as anterior) {
          <div class="border-b px-5 py-2.5">
            <button
              type="button"
              class="inline-flex items-center gap-1.5 text-sm font-medium text-muted-foreground hover:text-foreground"
              (click)="vistas.atras()"
            >
              <ng-icon name="lucideArrowLeft" size="16" />Volver {{ articulo(anterior.tipo) }}
            </button>
          </div>
        }

        <!-- Una vista nueva por cada cosa que se abre (se vuelve a crear al cambiar) -->
        <div class="min-h-0 flex-1 overflow-y-auto px-5 pt-5 pb-4">
          @for (v of abierta(); track v.tipo + ':' + v.id) {
            @switch (v.tipo) {
              @case ('equipo') {
                <nx-vista-equipo [id]="v.id" />
              }
              @case ('persona') {
                <nx-vista-persona [id]="v.id" />
              }
              @case ('acta') {
                <nx-vista-acta [id]="v.id" />
              }
              @case ('asignacion') {
                <nx-vista-asignacion [id]="v.id" />
              }
              @case ('linea') {
                <nx-vista-linea [id]="v.id" />
              }
              @case ('ticket') {
                <nx-vista-ticket [id]="v.id" />
              }
              @case ('solicitud') {
                <nx-vista-solicitud [id]="v.id" />
              }
              @case ('mantenimiento') {
                <nx-vista-mantenimiento [id]="v.id" />
              }
            }
          }
        </div>

        @if (vistas.actual(); as actual) {
          <div
            class="flex flex-col-reverse gap-2 border-t bg-muted/30 px-5 py-3 sm:flex-row sm:items-center sm:justify-between"
          >
            <p class="text-xs text-muted-foreground">
              Ctrl + clic en un enlace lo abre en otra pestaña.
            </p>
            <div class="flex gap-2">
              <a hlmBtn variant="outline" size="sm" [routerLink]="ruta()">
                <ng-icon name="lucideExternalLink" size="14" />Abrir ficha completa
              </a>
              <button hlmBtn size="sm" type="button" (click)="vistas.cerrar()">Cerrar</button>
            </div>
          </div>
        }
      </hlm-dialog-content>
    </hlm-dialog>
  `,
})
export class VistaRapida {
  protected readonly vistas = inject(VistaRapidaService);

  /** La de encima, en una lista de uno: así cada cosa nueva crea su vista desde cero */
  protected readonly abierta = computed(() => {
    const actual = this.vistas.actual();
    return actual ? [actual] : [];
  });
  protected readonly ruta = computed(() => {
    const actual = this.vistas.actual();
    return actual ? rutaDe(actual.tipo, actual.id) : [];
  });

  constructor() {
    // Al ir a otra página (Abrir ficha completa, el menú, Atrás del navegador) los modales se cierran
    inject(Router)
      .events.pipe(
        filter((evento) => evento instanceof NavigationStart),
        takeUntilDestroyed(inject(DestroyRef)),
      )
      .subscribe(() => this.vistas.cerrar());
  }

  /** «al equipo», «a la persona» */
  protected articulo(tipo: keyof typeof NOMBRE_VISTA): string {
    const femeninos = new Set(['persona', 'acta', 'asignacion', 'linea', 'solicitud']);
    return (femeninos.has(tipo) ? 'a la ' : 'al ') + NOMBRE_VISTA[tipo];
  }
}
