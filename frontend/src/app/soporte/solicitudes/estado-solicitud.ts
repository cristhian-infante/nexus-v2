import { Component, computed, input } from '@angular/core';
import { ESTILOS_ESTADO, EstadoSolicitud } from './solicitudes.modelo';

/** Insignia del estado de una solicitud, con su punto de color (EstadoSolicitudBadge de v1). */
@Component({
  selector: 'nx-estado-solicitud',
  template: `
    <span class="inline-flex items-center gap-1.5 rounded-full border px-2 py-0.5 text-xs font-medium whitespace-nowrap" [class]="estilo().insignia">
      <span class="size-1.5 rounded-full" [class]="estilo().punto"></span>
      {{ etiqueta() }}
    </span>
  `,
})
export class EstadoSolicitudInsignia {
  readonly estado = input.required<EstadoSolicitud>();
  readonly etiqueta = input.required<string>();

  protected readonly estilo = computed(() => ESTILOS_ESTADO[this.estado()]);
}
