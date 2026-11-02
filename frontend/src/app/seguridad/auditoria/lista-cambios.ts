import { Component, input } from '@angular/core';
import { NgIcon, provideIcons } from '@ng-icons/core';
import { lucideArrowRight } from '@ng-icons/lucide';
import { CambioAuditado, valorVisible } from './auditoria.modelo';

/** Los campos que cambiaron en un registro de la auditoría: "Campo: antes → después" ("—" si estaba vacío). */
@Component({
  selector: 'nx-lista-cambios',
  imports: [NgIcon],
  providers: [provideIcons({ lucideArrowRight })],
  template: `
    <ul class="space-y-1 text-sm">
      @for (c of cambios(); track c.campo) {
        <li class="flex flex-wrap items-baseline gap-x-1.5">
          <span class="font-medium">{{ c.etiqueta }}:</span>
          @if (c.oculto) {
            <span class="text-muted-foreground italic">cambió (valor protegido)</span>
          } @else {
            <span class="break-all text-muted-foreground line-through decoration-muted-foreground/40">{{ valor(c.antes) }}</span>
            <ng-icon name="lucideArrowRight" size="12" class="self-center text-muted-foreground" />
            <span class="break-all">{{ valor(c.despues) }}</span>
          }
        </li>
      }
    </ul>
  `,
})
export class ListaCambios {
  readonly cambios = input.required<CambioAuditado[]>();

  protected readonly valor = valorVisible;
}
