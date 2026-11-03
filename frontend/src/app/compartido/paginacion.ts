import { AfterViewInit, Component, DestroyRef, ElementRef, inject, input, output, viewChild } from '@angular/core';
import { NgIcon, provideIcons } from '@ng-icons/core';
import { lucideChevronLeft, lucideChevronRight, lucideLoaderCircle } from '@ng-icons/lucide';
import { HlmButtonImports } from '@spartan-ng/helm/button';
import { enCelular } from './listado';

/**
 * Pie de un listado: "N registros" y Anterior / página / Siguiente. En el celular no hay botones:
 * al llegar al final de la lista se pide la página siguiente, que el listado agrega debajo (como una app).
 */
@Component({
  selector: 'nx-paginacion',
  imports: [HlmButtonImports, NgIcon],
  providers: [provideIcons({ lucideChevronLeft, lucideChevronRight, lucideLoaderCircle })],
  template: `
    <div class="hidden items-center justify-between gap-2 py-3 text-sm text-muted-foreground md:flex">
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

    <!-- Celular: al asomar este pie se carga lo que sigue -->
    <div #pie class="flex flex-col items-center gap-1 py-4 text-sm text-muted-foreground md:hidden">
      @if (pagina() < ultimaPagina()) {
        <span class="flex items-center gap-2"><ng-icon name="lucideLoaderCircle" class="animate-spin" />Cargando más…</span>
      } @else if (total() > 0) {
        <span><span class="font-medium text-foreground tabular-nums">{{ total() }}</span> {{ total() === 1 ? 'registro' : 'registros' }} · fin de la lista</span>
      }
    </div>
  `,
})
export class Paginacion implements AfterViewInit {
  readonly pagina = input.required<number>();
  readonly ultimaPagina = input.required<number>();
  readonly total = input.required<number>();
  readonly cambiar = output<number>();

  private readonly pie = viewChild.required<ElementRef<HTMLElement>>('pie');
  private readonly destruir = inject(DestroyRef);

  ngAfterViewInit(): void {
    if (typeof IntersectionObserver === 'undefined') {
      return;
    }
    // Se adelanta un poco (300 px) para que la lista no se detenga al llegar al final
    const observador = new IntersectionObserver(
      (entradas) => {
        if (entradas.some((e) => e.isIntersecting) && enCelular() && this.pagina() < this.ultimaPagina()) {
          this.cambiar.emit(this.pagina() + 1);
        }
      },
      { rootMargin: '0px 0px 300px 0px' },
    );
    observador.observe(this.pie().nativeElement);
    this.destruir.onDestroy(() => observador.disconnect());
  }
}
