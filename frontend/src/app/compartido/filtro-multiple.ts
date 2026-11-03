import { Component, ElementRef, HostListener, computed, inject, input, model, signal } from '@angular/core';

export interface OpcionFiltro {
  valor: string;
  etiqueta: string;
}

/** Filtro de selección múltiple: un botón con la cantidad elegida que abre la lista de opciones. */
@Component({
  selector: 'nx-filtro-multiple',
  template: `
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
              {{ opcion.etiqueta }}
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
