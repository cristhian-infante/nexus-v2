import { Component, ElementRef, HostListener, InjectionToken, computed, inject, input, model, signal } from '@angular/core';
import { enCelular } from './listado';

/** Lo da nx-panel-filtros: en el celular, los filtros de adentro se muestran como secciones de su hoja */
export const EN_PANEL_FILTROS = new InjectionToken<boolean>('EnPanelFiltros');

export interface OpcionFiltro {
  valor: string;
  etiqueta: string;
  /** Cuántos registros hay con esta opción (filtros en cascada); sin ella no se muestra número */
  cantidad?: number;
}

/** Filtro de selección múltiple: un botón con la cantidad elegida que abre la lista de opciones. */
@Component({
  selector: 'nx-filtro-multiple',
  template: `
    <!-- Un filtro sin opciones (en cascada, nada coincide con los demás filtros) no ocupa lugar en la hoja -->
    @if (enHoja && opciones().length > 0) {
      <section class="border-b py-4 first:pt-0 last-of-type:border-0">
        <p class="mb-3 text-sm font-semibold text-muted-foreground">{{ titulo() }}</p>
        @if (opciones().length > 8) {
          <input class="mb-3 h-10 w-full rounded-xl border bg-background px-3" placeholder="Buscar {{ titulo().toLowerCase() }}..." [value]="texto()" (input)="texto.set($any($event.target).value)" />
        }
        <div class="flex max-h-56 flex-wrap gap-2 overflow-y-auto">
          @for (opcion of visibles(); track opcion.valor) {
            <button
              type="button"
              class="h-9 rounded-full border px-3.5 text-sm transition active:scale-95"
              [class]="seleccion().includes(opcion.valor) ? 'border-primary bg-primary text-primary-foreground' : 'bg-background'"
              [attr.aria-pressed]="seleccion().includes(opcion.valor)"
              (click)="alternar(opcion.valor)"
            >
              {{ opcion.etiqueta }}
              @if (opcion.cantidad !== undefined) {
                <span class="ml-1 text-xs tabular-nums opacity-70">{{ opcion.cantidad }}</span>
              }
            </button>
          } @empty {
            <p class="text-sm text-muted-foreground">Sin opciones.</p>
          }
        </div>
      </section>
    } @else if (!enHoja) {
    <div class="relative">
      <button
        type="button"
        class="flex h-9 shrink-0 items-center gap-2 rounded-md border bg-background px-3 text-sm whitespace-nowrap hover:bg-muted max-md:rounded-full"
        [class.border-primary]="seleccion().length > 0"
        (click)="abierto.set(!abierto())"
      >
        {{ titulo() }}
        @if (seleccion().length > 0) {
          <span class="rounded-full bg-primary px-1.5 text-xs text-primary-foreground">{{ seleccion().length }}</span>
        }
      </button>
      @if (abierto()) {
        <!-- En el celular la lista es una hoja que sube desde abajo, con el fondo oscurecido -->
        <div class="fixed inset-0 z-50 bg-black/40 md:hidden" aria-hidden="true" (click)="abierto.set(false)"></div>
        <div class="nx-filtro-hoja absolute z-20 mt-1 max-h-72 w-64 overflow-y-auto rounded-md border bg-popover p-2 shadow-md">
          <p class="mb-2 px-2 pt-3 text-base font-semibold md:hidden">{{ titulo() }}</p>
          @if (opciones().length > 8) {
            <input class="mb-2 h-8 w-full rounded border px-2 text-sm" placeholder="Buscar..." [value]="texto()" (input)="texto.set($any($event.target).value)" />
          }
          @for (opcion of visibles(); track opcion.valor) {
            <label class="flex cursor-pointer items-center gap-2 rounded px-2 py-1 text-sm hover:bg-muted max-md:py-3 max-md:text-base">
              <input type="checkbox" class="size-4 accent-primary" [checked]="seleccion().includes(opcion.valor)" (change)="alternar(opcion.valor)" />
              <span class="flex-1">{{ opcion.etiqueta }}</span>
              @if (opcion.cantidad !== undefined) {
                <span class="text-xs text-muted-foreground tabular-nums">{{ opcion.cantidad }}</span>
              }
            </label>
          } @empty {
            <p class="px-2 py-1 text-sm text-muted-foreground">Sin opciones.</p>
          }
          @if (seleccion().length > 0) {
            <button type="button" class="mt-1 w-full rounded px-2 py-1 text-left text-sm text-muted-foreground hover:bg-muted" (click)="seleccion.set([])">
              Quitar filtro
            </button>
          }
          <button type="button" class="mt-3 h-11 w-full rounded-xl bg-primary text-sm font-medium text-primary-foreground md:hidden" (click)="abierto.set(false)">Listo</button>
        </div>
      }
    </div>
    }
  `,
})
export class FiltroMultiple {
  readonly titulo = input.required<string>();
  readonly opciones = input.required<OpcionFiltro[]>();
  readonly seleccion = model<string[]>([]);

  readonly abierto = signal(false);
  readonly texto = signal('');
  readonly visibles = computed(() => {
    const texto = this.texto().toLowerCase();

    return this.opciones().filter((opcion) => opcion.etiqueta.toLowerCase().includes(texto));
  });

  private readonly elemento = inject(ElementRef);

  /** Dentro de nx-panel-filtros y en el celular: sección de la hoja de filtros con las opciones como chips */
  protected readonly enHoja = inject(EN_PANEL_FILTROS, { optional: true }) === true && enCelular();

  alternar(valor: string): void {
    this.seleccion.update((actual) => (actual.includes(valor) ? actual.filter((v) => v !== valor) : [...actual, valor]));
  }

  /** Se cierra al hacer clic fuera */
  @HostListener('document:click', ['$event'])
  cerrarAfuera(evento: MouseEvent): void {
    if (!this.elemento.nativeElement.contains(evento.target)) {
      this.abierto.set(false);
    }
  }
}
