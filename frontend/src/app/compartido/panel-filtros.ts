import { Component, computed, contentChildren, signal } from '@angular/core';
import { NgIcon, provideIcons } from '@ng-icons/core';
import { lucideSlidersHorizontal, lucideX } from '@ng-icons/lucide';
import { EN_PANEL_FILTROS, FiltroMultiple } from './filtro-multiple';

/**
 * Agrupa los filtros de un listado. En la computadora no cambia nada (los filtros quedan en la fila, como
 * siempre). En el celular se ve un solo botón "Filtros" con la cantidad elegida que abre una hoja desde abajo
 * con todos los filtros, y debajo del buscador quedan solo los filtros activos, cada uno con su ×.
 */
@Component({
  selector: 'nx-panel-filtros',
  imports: [NgIcon],
  providers: [provideIcons({ lucideSlidersHorizontal, lucideX }), { provide: EN_PANEL_FILTROS, useValue: true }],
  host: { class: 'contents' },
  template: `
    <button
      type="button"
      class="relative grid size-10 shrink-0 place-items-center rounded-xl border bg-background transition active:scale-95 md:hidden"
      [class.border-primary]="activos().length > 0"
      [class.text-primary]="activos().length > 0"
      aria-label="Filtros"
      (click)="abierto.set(true)"
    >
      <ng-icon name="lucideSlidersHorizontal" size="18" />
      @if (activos().length > 0) {
        <span class="absolute -top-1.5 -right-1.5 grid min-w-5 place-items-center rounded-full bg-primary px-1 text-[11px] font-semibold text-primary-foreground ring-2 ring-background">
          {{ activos().length }}
        </span>
      }
    </button>

    <!-- Celular: los filtros activos, debajo del buscador -->
    @if (activos().length > 0) {
      <div class="flex basis-full gap-2 overflow-x-auto [scrollbar-width:none] md:hidden">
        @for (activo of activos(); track activo.filtro.titulo() + activo.valor) {
          <button
            type="button"
            class="flex h-8 shrink-0 items-center gap-1.5 rounded-full bg-primary/10 pr-2 pl-3 text-sm font-medium text-primary active:scale-95"
            [attr.aria-label]="'Quitar ' + activo.etiqueta"
            (click)="activo.filtro.alternar(activo.valor)"
          >
            {{ activo.etiqueta }}
            <ng-icon name="lucideX" size="14" />
          </button>
        }
      </div>
    }

    @if (abierto()) {
      <div class="fixed inset-0 z-50 bg-black/40 md:hidden" aria-hidden="true" (click)="abierto.set(false)"></div>
    }
    <div class="nx-panel-filtros" [class.nx-abierto]="abierto()" role="group" aria-label="Filtros">
      <div class="mb-4 flex items-center justify-between md:hidden">
        <p class="text-lg font-semibold">Filtros</p>
        @if (activos().length > 0) {
          <button type="button" class="text-sm font-medium text-primary" (click)="limpiar()">Limpiar todo</button>
        }
      </div>
      <ng-content />
      <button type="button" class="sticky bottom-0 mt-5 h-12 w-full shrink-0 rounded-xl bg-primary shadow-[0_-16px_16px_var(--popover)] text-base font-medium text-primary-foreground active:scale-[0.98] md:hidden" (click)="abierto.set(false)">
        {{ activos().length > 0 ? 'Ver resultados' : 'Listo' }}
      </button>
    </div>
  `,
})
export class PanelFiltros {
  readonly abierto = signal(false);

  private readonly filtros = contentChildren(FiltroMultiple, { descendants: true });

  /** Cada opción elegida, con el filtro al que pertenece (para mostrarla como chip y poder quitarla) */
  readonly activos = computed(() =>
    this.filtros().flatMap((filtro) =>
      filtro.seleccion().map((valor) => ({ filtro, valor, etiqueta: filtro.opciones().find((o) => o.valor === valor)?.etiqueta ?? valor })),
    ),
  );

  limpiar(): void {
    this.filtros().forEach((filtro) => {
      if (filtro.seleccion().length > 0) {
        filtro.seleccion.set([]);
      }
    });
  }
}
