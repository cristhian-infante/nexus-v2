import { Component, input, model, output } from '@angular/core';
import { HlmDialogImports } from '@spartan-ng/helm/dialog';
import { Asignar } from './asignar';

/**
 * Asignar un equipo sin salir de donde se está (la lista o la ficha de Equipos): el mismo formulario de "Asignar
 * equipo", con sus pasos, fotos, líneas y checklist, en un diálogo. Al asignar se cierra y la pantalla recarga.
 */
@Component({
  selector: 'nx-asignar-en-modal',
  imports: [Asignar, HlmDialogImports],
  template: `
    <hlm-dialog [state]="abierta() ? 'open' : 'closed'" (closed)="abierta.set(false)">
      <hlm-dialog-content
        *hlmDialogPortal="let ctx"
        class="max-h-[92vh] overflow-y-auto sm:max-w-5xl"
      >
        <hlm-dialog-header>
          <h3 hlmDialogTitle>Asignar {{ etiqueta() }}</h3>
          <p hlmDialogDescription>
            Al guardar se crea el acta de entrega, que la persona firma desde "Mis actas".
          </p>
        </hlm-dialog-header>
        <!-- El formulario se carga al abrir (no pesa en la lista) -->
        @defer {
          <nx-asignar
            [enModal]="true"
            [equipo]="etiqueta()"
            (asignado)="alAsignar()"
            (cancelado)="abierta.set(false)"
          />
        } @placeholder {
          <p class="py-10 text-center text-sm text-muted-foreground">Cargando...</p>
        }
      </hlm-dialog-content>
    </hlm-dialog>
  `,
})
export class AsignarEnModal {
  readonly abierta = model(false);
  /** La etiqueta del equipo que se asigna (queda elegido) */
  readonly etiqueta = input.required<string>();
  /** Se asignó: la pantalla recarga */
  readonly hecho = output<void>();

  alAsignar(): void {
    this.abierta.set(false);
    this.hecho.emit();
  }
}
