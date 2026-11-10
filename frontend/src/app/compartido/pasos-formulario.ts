import { Component, input, output } from '@angular/core';
import { NgIcon, provideIcons } from '@ng-icons/core';
import { lucideCheck } from '@ng-icons/lucide';

/**
 * Barra de pasos de un formulario largo (1 · 2 · 3). Los pasos ya hechos se pueden pulsar para volver; los que siguen,
 * no (se llega con "Siguiente", que revisa lo obligatorio).
 */
@Component({
  selector: 'nx-pasos-formulario',
  imports: [NgIcon],
  providers: [provideIcons({ lucideCheck })],
  template: `
    <ol
      class="flex items-center gap-2 rounded-xl border bg-card p-2 shadow-xs sm:gap-3 sm:p-3"
      aria-label="Pasos del formulario"
    >
      @for (paso of pasos(); track paso; let i = $index; let ultimo = $last) {
        <li class="flex min-w-0 flex-1 items-center gap-2 sm:gap-3">
          <button
            type="button"
            class="flex min-w-0 items-center gap-2 rounded-lg px-1.5 py-1 text-left transition disabled:cursor-default"
            [class.hover:bg-muted]="i + 1 < actual()"
            [disabled]="i + 1 >= actual()"
            [attr.aria-current]="i + 1 === actual() ? 'step' : null"
            (click)="elegir.emit(i + 1)"
          >
            <span
              class="grid size-7 shrink-0 place-items-center rounded-full text-xs font-bold transition"
              [class]="
                i + 1 < actual()
                  ? 'bg-emerald-600 text-white'
                  : i + 1 === actual()
                    ? 'bg-primary text-primary-foreground ring-4 ring-primary/15'
                    : 'bg-muted text-muted-foreground'
              "
            >
              @if (i + 1 < actual()) {
                <ng-icon name="lucideCheck" size="14" />
              } @else {
                {{ i + 1 }}
              }
            </span>
            <span
              class="truncate text-sm"
              [class]="i + 1 === actual() ? 'font-semibold' : 'text-muted-foreground max-sm:hidden'"
              >{{ paso }}</span
            >
          </button>
          @if (!ultimo) {
            <span
              class="h-px min-w-3 flex-1"
              [class]="i + 1 < actual() ? 'bg-emerald-500/60' : 'bg-border'"
            ></span>
          }
        </li>
      }
    </ol>
  `,
})
export class PasosFormulario {
  readonly pasos = input.required<string[]>();
  /** El paso en que está (desde 1) */
  readonly actual = input.required<number>();
  /** Pulsó un paso anterior para volver a él */
  readonly elegir = output<number>();
}
