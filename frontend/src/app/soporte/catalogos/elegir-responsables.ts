import { Component, input, model } from '@angular/core';
import { HlmLabelImports } from '@spartan-ng/helm/label';
import { Opcion } from './catalogos-soporte.modelo';

/**
 * Casillas para marcar los técnicos responsables de una aplicación o de un módulo de SIGA: sus
 * tickets van al responsable disponible con menos tickets en atención.
 */
@Component({
  selector: 'nx-elegir-responsables',
  imports: [HlmLabelImports],
  template: `
    <div class="space-y-1.5">
      <span hlmLabel>Responsables</span>
      @if (opciones().length === 0) {
        <p class="text-xs text-muted-foreground">Aún no hay técnicos activos de TI para elegir.</p>
      } @else {
        <div class="flex flex-wrap gap-2">
          @for (o of opciones(); track o.value) {
            <label
              class="flex cursor-pointer items-center gap-2 rounded-lg border px-3 py-1.5 text-sm"
              [class.border-primary]="elegido(o)"
            >
              <input
                type="checkbox"
                class="size-4 accent-primary"
                [checked]="elegido(o)"
                (change)="alternar(o)"
              />
              {{ o.label }}
            </label>
          }
        </div>
      }
      @if (error()) {
        <p class="text-sm text-destructive">{{ error() }}</p>
      } @else {
        <p class="text-xs text-muted-foreground">{{ ayuda() }}</p>
      }
    </div>
  `,
})
export class ElegirResponsables {
  /** Técnicos activos de TI que se pueden elegir */
  readonly opciones = input.required<Opcion[]>();
  readonly elegidos = model.required<number[]>();
  readonly error = input<string | undefined>();
  readonly ayuda = input(
    'Sus tickets le llegan al responsable disponible con menos tickets en atención. Sin ninguno marcado, se reparten como los demás.',
  );

  elegido(opcion: Opcion): boolean {
    return this.elegidos().includes(Number(opcion.value));
  }

  alternar(opcion: Opcion): void {
    const id = Number(opcion.value);
    this.elegidos.update((actual) =>
      actual.includes(id) ? actual.filter((e) => e !== id) : [...actual, id],
    );
  }
}
