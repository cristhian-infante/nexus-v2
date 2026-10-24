import { Component, input, output } from '@angular/core';
import { NgIcon, provideIcons } from '@ng-icons/core';
import { lucideChevronLeft, lucideChevronRight } from '@ng-icons/lucide';
import { HlmButtonImports } from '@spartan-ng/helm/button';

/** Pie de un listado: "N registros" y Anterior / página / Siguiente. */
@Component({
  selector: 'nx-paginacion',
  imports: [HlmButtonImports, NgIcon],
  providers: [provideIcons({ lucideChevronLeft, lucideChevronRight })],
  template: `
    <div class="flex items-center justify-between gap-2 py-3 text-sm text-muted-foreground">
      <span><span class="font-medium text-foreground tabular-nums">{{ total() }}</span> {{ total() === 1 ? 'registro' : 'registros' }}</span>
      <div class="flex items-center gap-2">
        <button hlmBtn variant="outline" size="sm" [disabled]="pagina() <= 1" (click)="cambiar.emit(pagina() - 1)">
          <ng-icon name="lucideChevronLeft" />
          <span class="hidden sm:inline">Anterior</span>
        </button>
        <span class="tabular-nums">Página {{ pagina() }} de {{ ultimaPagina() }}</span>
        <button hlmBtn variant="outline" size="sm" [disabled]="pagina() >= ultimaPagina()" (click)="cambiar.emit(pagina() + 1)">
          <span class="hidden sm:inline">Siguiente</span>
          <ng-icon name="lucideChevronRight" />
        </button>
      </div>
    </div>
  `,
})
export class Paginacion {
  readonly pagina = input.required<number>();
  readonly ultimaPagina = input.required<number>();
  readonly total = input.required<number>();
  readonly cambiar = output<number>();
}
