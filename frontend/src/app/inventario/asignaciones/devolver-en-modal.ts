import { Component, input, model, output } from '@angular/core';
import { HlmDialogImports } from '@spartan-ng/helm/dialog';
import { Devolver } from './devolver';

/**
 * Registrar la devolución sin salir de donde se está (la lista o la ficha de Equipos): el mismo formulario de
 * "Registrar devolución" en un diálogo. Al terminar se cierra y la pantalla recarga, con sus filtros intactos.
 */
@Component({
  selector: 'nx-devolver-en-modal',
  imports: [Devolver, HlmDialogImports],
  template: `
    <hlm-dialog [state]="abierta() ? 'open' : 'closed'" (closed)="abierta.set(false)">
      <hlm-dialog-content
        *hlmDialogPortal="let ctx"
        class="max-h-[92vh] overflow-y-auto sm:max-w-2xl"
      >
        <hlm-dialog-header>
          <h3 hlmDialogTitle>Registrar devolución{{ etiqueta() ? ' de ' + etiqueta() : '' }}</h3>
        </hlm-dialog-header>
        @defer {
          <nx-devolver
            [enModal]="true"
            [id]="'' + asignacionId()"
            (hecho)="alDevolver()"
            (cancelado)="abierta.set(false)"
          />
        } @placeholder {
          <p class="py-10 text-center text-sm text-muted-foreground">Cargando...</p>
        }
      </hlm-dialog-content>
    </hlm-dialog>
  `,
})
export class DevolverEnModal {
  readonly abierta = model(false);
  readonly asignacionId = input.required<number>();
  readonly etiqueta = input<string | null>(null);
  /** Se registró la devolución: la pantalla recarga */
  readonly hecho = output<void>();

  alDevolver(): void {
    this.abierta.set(false);
    this.hecho.emit();
  }
}
