import { Component, computed, input } from '@angular/core';
import { NgIcon, provideIcons } from '@ng-icons/core';
import {
  lucideCalendarX,
  lucideCircleCheck,
  lucideCircleX,
  lucideClock,
  lucideFiles,
  lucideInfinity,
  lucideTriangleAlert,
} from '@ng-icons/lucide';

export type TonoIndicador = 'exito' | 'aviso' | 'peligro' | 'neutro';

/** Colores del ícono de cada tono (el número va siempre en el color del texto) */
const TONOS: Record<TonoIndicador, string> = {
  exito: 'bg-emerald-100 text-emerald-700 dark:bg-emerald-950 dark:text-emerald-300',
  aviso: 'bg-amber-100 text-amber-700 dark:bg-amber-950 dark:text-amber-300',
  peligro: 'bg-red-100 text-red-700 dark:bg-red-950 dark:text-red-300',
  neutro: 'bg-muted text-muted-foreground',
};

/**
 * Tarjeta de un conteo: ícono con el tono, el número y qué cuenta. Para que filtre, envolverla en un
 * botón y pasar [activo] cuando su filtro esté aplicado.
 */
@Component({
  selector: 'nx-indicador',
  imports: [NgIcon],
  providers: [provideIcons({ lucideCalendarX, lucideCircleCheck, lucideCircleX, lucideClock, lucideFiles, lucideInfinity, lucideTriangleAlert })],
  host: { class: 'block' },
  template: `
    <div
      class="flex h-full items-center gap-3 rounded-xl border bg-card p-4 shadow-xs transition"
      [class]="activo() ? 'border-primary ring-2 ring-primary/15' : 'hover:border-primary/30'"
    >
      <span class="grid size-10 shrink-0 place-items-center rounded-lg" [class]="claseTono()">
        <ng-icon [name]="icono()" size="20" />
      </span>
      <span class="min-w-0">
        <span class="block text-2xl leading-none font-bold tabular-nums">{{ valor() ?? '—' }}</span>
        <span class="mt-1 line-clamp-2 block text-xs leading-tight text-muted-foreground">{{ etiqueta() }}</span>
      </span>
    </div>
  `,
})
export class Indicador {
  readonly valor = input<number | string | null | undefined>();
  readonly etiqueta = input.required<string>();
  readonly icono = input.required<string>();
  readonly tono = input<TonoIndicador>('neutro');
  readonly activo = input(false);

  protected readonly claseTono = computed(() => TONOS[this.tono()]);
}
