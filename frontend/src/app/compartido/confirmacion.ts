import { Component, Injectable, inject, signal } from '@angular/core';
import { HlmButtonImports } from '@spartan-ng/helm/button';
import { HlmDialogImports } from '@spartan-ng/helm/dialog';

interface PedidoDeConfirmacion {
  titulo: string;
  mensaje: string;
  textoConfirmar: string;
  peligroso: boolean;
  responder: (confirmado: boolean) => void;
}

/** Pregunta antes de una acción (como el useConfirmStore de v1): await confirmacion.pedir({...}). */
@Injectable({ providedIn: 'root' })
export class ConfirmacionService {
  readonly pedido = signal<PedidoDeConfirmacion | null>(null);

  pedir(opciones: { titulo: string; mensaje: string; textoConfirmar?: string; peligroso?: boolean }): Promise<boolean> {
    return new Promise((resolver) => {
      this.pedido.set({
        titulo: opciones.titulo,
        mensaje: opciones.mensaje,
        textoConfirmar: opciones.textoConfirmar ?? 'Confirmar',
        peligroso: opciones.peligroso ?? false,
        responder: (confirmado) => {
          this.pedido.set(null);
          resolver(confirmado);
        },
      });
    });
  }
}

/** Diálogo único de confirmación; va una sola vez en el diseño general. */
@Component({
  selector: 'nx-confirmacion',
  imports: [HlmDialogImports, HlmButtonImports],
  template: `
    <hlm-dialog [state]="servicio.pedido() ? 'open' : 'closed'" (closed)="servicio.pedido()?.responder(false)">
      <hlm-dialog-content *hlmDialogPortal="let ctx" class="sm:max-w-md">
        @if (servicio.pedido(); as pedido) {
          <hlm-dialog-header>
            <h3 hlmDialogTitle>{{ pedido.titulo }}</h3>
            <p hlmDialogDescription>{{ pedido.mensaje }}</p>
          </hlm-dialog-header>
          <hlm-dialog-footer>
            <button hlmBtn variant="outline" (click)="pedido.responder(false)">Cancelar</button>
            <button hlmBtn [variant]="pedido.peligroso ? 'destructive' : 'default'" (click)="pedido.responder(true)">
              {{ pedido.textoConfirmar }}
            </button>
          </hlm-dialog-footer>
        }
      </hlm-dialog-content>
    </hlm-dialog>
  `,
})
export class Confirmacion {
  protected readonly servicio = inject(ConfirmacionService);
}
