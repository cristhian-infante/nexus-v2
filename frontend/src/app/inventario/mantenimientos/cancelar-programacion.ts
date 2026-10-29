import { Component, effect, inject, input, model, output, signal } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { HlmButtonImports } from '@spartan-ng/helm/button';
import { HlmDialogImports } from '@spartan-ng/helm/dialog';
import { HlmLabelImports } from '@spartan-ng/helm/label';
import { HlmTextareaImports } from '@spartan-ng/helm/textarea';
import { ApiService, ErrorApi } from '../../nucleo/api.service';
import { avisos } from '../../nucleo/avisos';
import { API_MANTENIMIENTOS, DetalleProgramacion } from './mantenimientos.modelo';

/** Diálogo para cancelar una programación con su motivo (desde el listado o el detalle). */
@Component({
  selector: 'nx-cancelar-programacion',
  imports: [FormsModule, HlmButtonImports, HlmDialogImports, HlmLabelImports, HlmTextareaImports],
  template: `
    <hlm-dialog [state]="abierto() ? 'open' : 'closed'" (closed)="cerrar()">
      <hlm-dialog-content *hlmDialogPortal="let ctx" class="sm:max-w-xl">
        @if (programacion(); as p) {
          <form class="space-y-4" (ngSubmit)="cancelar()">
            <hlm-dialog-header>
              <h3 hlmDialogTitle class="text-red-600">Cancelar {{ p.codigo }}</h3>
              <p hlmDialogDescription>
                Se cancelará <strong>{{ p.nombre }}</strong>. Los equipos que aún no tienen informe quedarán como cancelados; los informes ya enviados se conservan.
              </p>
            </hlm-dialog-header>

            <div class="space-y-1.5">
              <label hlmLabel for="motivo-cancelacion">Motivo</label>
              <textarea
                hlmTextarea
                id="motivo-cancelacion"
                name="motivo"
                rows="4"
                maxlength="500"
                class="w-full"
                placeholder="Ej: Se reprogramará para el próximo mes..."
                [disabled]="guardando()"
                [(ngModel)]="motivo"
              ></textarea>
              @if (errores()['motivo']) {
                <p class="text-sm text-destructive">{{ errores()['motivo'] }}</p>
              }
            </div>

            <hlm-dialog-footer>
              <button hlmBtn type="button" variant="outline" [disabled]="guardando()" (click)="cerrar()">Volver</button>
              <button hlmBtn type="submit" variant="destructive" [disabled]="guardando() || motivo.trim().length === 0">
                {{ guardando() ? 'Cancelando...' : 'Cancelar programación' }}
              </button>
            </hlm-dialog-footer>
          </form>
        }
      </hlm-dialog-content>
    </hlm-dialog>
  `,
})
export class CancelarProgramacion {
  private readonly http = inject(ApiService);

  readonly abierto = model(false);
  readonly programacion = input<{ id: number; codigo: string; nombre: string } | null>(null);
  readonly cancelada = output<DetalleProgramacion>();

  readonly guardando = signal(false);
  readonly errores = signal<Record<string, string>>({});
  motivo = '';

  constructor() {
    // Cada vez que se abre empieza vacío
    effect(() => {
      if (this.abierto()) {
        this.motivo = '';
        this.errores.set({});
      }
    });
  }

  cerrar(): void {
    if (!this.guardando()) {
      this.abierto.set(false);
    }
  }

  async cancelar(): Promise<void> {
    const programacion = this.programacion();
    if (!programacion) {
      return;
    }
    this.guardando.set(true);
    this.errores.set({});
    try {
      const detalle = await this.http.post<DetalleProgramacion>(`${API_MANTENIMIENTOS}/${programacion.id}/cancelar`, { motivo: this.motivo.trim() });
      avisos.exito(`Programación ${programacion.codigo} cancelada.`);
      this.guardando.set(false);
      this.abierto.set(false);
      this.cancelada.emit(detalle);
    } catch (error) {
      const errorApi = ErrorApi.desde(error);
      errorApi.estado === 422 ? this.errores.set(errorApi.errores) : avisos.error(errorApi);
    } finally {
      this.guardando.set(false);
    }
  }
}
