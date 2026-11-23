import { Component, input } from '@angular/core';
import { ErrorApi } from '../../nucleo/api.service';

/** Lo que dice el modal cuando no se pudo cargar: sin permiso, ya no existe o falló la conexión */
export function mensajeDeVista(error: unknown): string {
  const problema = ErrorApi.desde(error);
  if (problema.estado === 403) {
    return 'No tienes permiso para ver esto.';
  }
  if (problema.estado === 404) {
    return 'Ya no existe: puede que lo hayan eliminado.';
  }

  return problema.message || 'No se pudo cargar. Inténtalo de nuevo.';
}

/**
 * Mientras carga, el esqueleto de la ficha; si falló, el porqué. Lo usan todas las vistas rápidas para verse igual.
 */
@Component({
  selector: 'nx-estado-vista',
  template: `
    @if (error()) {
      <div class="py-10 text-center">
        <p class="text-sm font-medium">{{ error() }}</p>
        <p class="mt-1 text-xs text-muted-foreground">Ciérralo o vuelve al anterior con Atrás.</p>
      </div>
    } @else {
      <div class="animate-pulse space-y-4" aria-busy="true" aria-label="Cargando">
        <div class="flex items-center gap-4">
          <div class="size-16 shrink-0 rounded-lg bg-muted"></div>
          <div class="flex-1 space-y-2">
            <div class="h-5 w-1/3 rounded bg-muted"></div>
            <div class="h-4 w-2/3 rounded bg-muted"></div>
          </div>
        </div>
        <div class="grid grid-cols-2 gap-3">
          @for (n of [1, 2, 3, 4]; track n) {
            <div class="space-y-1.5">
              <div class="h-3 w-1/3 rounded bg-muted"></div>
              <div class="h-4 w-2/3 rounded bg-muted"></div>
            </div>
          }
        </div>
      </div>
    }
  `,
})
export class EstadoVista {
  /** null mientras carga */
  readonly error = input<string | null>(null);
}
