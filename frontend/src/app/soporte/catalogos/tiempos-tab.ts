import { Component, effect, inject, input, output, signal } from '@angular/core';
import { HlmButtonImports } from '@spartan-ng/helm/button';
import { HlmInputImports } from '@spartan-ng/helm/input';
import { HlmTableImports } from '@spartan-ng/helm/table';
import { ApiService } from '../../nucleo/api.service';
import { API_CATALOGOS, Sla, ejecutarAccion, horasLegibles } from './catalogos-soporte.modelo';

interface FilaTiempo {
  prioridad: string;
  etiqueta: string;
  horasRespuesta: number;
  horasResolucion: number;
}

/**
 * Tiempos de atención (SLA) por prioridad, en horas corridas. Los cambios aplican a los tickets
 * nuevos y a los que cambien de prioridad.
 */
@Component({
  selector: 'nx-tiempos-soporte',
  imports: [HlmButtonImports, HlmInputImports, HlmTableImports],
  template: `
    <form (submit)="$event.preventDefault(); guardar()">
      <div class="flex flex-col gap-3 pb-3 sm:flex-row sm:items-center sm:justify-between md:border-b md:px-4 md:py-3">
        <div>
          <h2 class="text-sm font-semibold">Tiempos de atención (SLA)</h2>
          <p class="text-xs text-muted-foreground">Horas corridas desde que se registra el ticket. El reloj se detiene mientras se espera al usuario.</p>
        </div>
        <button hlmBtn type="submit" size="sm" [disabled]="guardando() || !modificado()">{{ guardando() ? 'Guardando...' : 'Guardar tiempos' }}</button>
      </div>

      <div hlmTableContainer>
        <table hlmTable>
          <thead hlmTHead>
            <tr hlmTr>
              <th hlmTh>Prioridad</th>
              <th hlmTh>Primera respuesta</th>
              <th hlmTh>Resolución</th>
            </tr>
          </thead>
          <tbody hlmTBody>
            @for (fila of filas(); track fila.prioridad; let i = $index) {
              <tr hlmTr>
                <td hlmTd class="font-medium">{{ fila.etiqueta }}</td>
                <td hlmTd>
                  <div class="flex items-center gap-2">
                    <input
                      hlmInput
                      type="number"
                      min="1"
                      max="720"
                      class="h-8 w-20 tabular-nums"
                      [attr.aria-label]="'Primera respuesta para prioridad ' + fila.etiqueta"
                      [value]="fila.horasRespuesta"
                      (input)="cambiar(i, 'horasRespuesta', $any($event.target).value)"
                    />
                    <span class="text-xs text-muted-foreground">h {{ legible(fila.horasRespuesta) }}</span>
                  </div>
                  @if (errores()['slas[' + i + '].horasRespuesta']; as error) {
                    <p class="text-sm text-destructive">{{ error }}</p>
                  }
                </td>
                <td hlmTd>
                  <div class="flex items-center gap-2">
                    <input
                      hlmInput
                      type="number"
                      min="1"
                      max="2160"
                      class="h-8 w-20 tabular-nums"
                      [attr.aria-label]="'Resolución para prioridad ' + fila.etiqueta"
                      [value]="fila.horasResolucion"
                      (input)="cambiar(i, 'horasResolucion', $any($event.target).value)"
                    />
                    <span class="text-xs text-muted-foreground">h {{ legible(fila.horasResolucion) }}</span>
                  </div>
                  @if (errores()['slas[' + i + '].horasResolucion']; as error) {
                    <p class="text-sm text-destructive">{{ error }}</p>
                  }
                </td>
              </tr>
            }
          </tbody>
        </table>
      </div>
      <p class="px-4 py-3 text-xs text-muted-foreground">Los cambios aplican a los tickets nuevos y a los que cambien de prioridad.</p>
    </form>
  `,
})
export class TiemposTab {
  private readonly http = inject(ApiService);

  readonly slas = input.required<Sla[]>();
  readonly cambio = output<void>();

  /** Sin tiempos configurados se proponen 8 y 24 horas, como v1 */
  readonly filas = signal<FilaTiempo[]>([]);
  readonly modificado = signal(false);
  readonly errores = signal<Record<string, string>>({});
  readonly guardando = signal(false);

  constructor() {
    effect(() => {
      this.filas.set(
        this.slas().map((s) => ({
          prioridad: s.prioridad,
          etiqueta: s.etiqueta,
          horasRespuesta: s.horasRespuesta ?? 8,
          horasResolucion: s.horasResolucion ?? 24,
        })),
      );
      this.modificado.set(false);
    });
  }

  legible(horas: number): string {
    return horasLegibles(horas);
  }

  cambiar(indice: number, campo: 'horasRespuesta' | 'horasResolucion', valor: string): void {
    this.filas.update((filas) => filas.map((fila, i) => (i === indice ? { ...fila, [campo]: Number(valor) } : fila)));
    this.modificado.set(true);
  }

  async guardar(): Promise<void> {
    this.guardando.set(true);
    const slas = this.filas().map(({ prioridad, horasRespuesta, horasResolucion }) => ({ prioridad, horasRespuesta, horasResolucion }));
    const ok = await ejecutarAccion(() => this.http.put<{ message: string }>(`${API_CATALOGOS}/tiempos`, { slas }), this.errores);
    this.guardando.set(false);

    if (ok) {
      this.cambio.emit();
    }
  }
}
