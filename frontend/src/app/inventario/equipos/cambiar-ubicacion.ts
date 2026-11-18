import { Component, effect, inject, input, model, output, signal, untracked } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { HlmButtonImports } from '@spartan-ng/helm/button';
import { HlmDialogImports } from '@spartan-ng/helm/dialog';
import { HlmLabelImports } from '@spartan-ng/helm/label';
import { ApiService, ErrorApi } from '../../nucleo/api.service';
import { avisos } from '../../nucleo/avisos';
import { SelectorBuscable } from '../../compartido/selector-buscable';
import { Ubicacion } from '../catalogos/sedes';
import { OpcionesEquipo, UbicacionDelEquipo } from './equipos.modelo';

const API = '/api/inventario/equipos';

/**
 * Dónde está el equipo: su sede y el lugar dentro de ella (Oficina de Administración, Almacén…). Se usa desde el
 * menú ⋯ de Equipos y desde la ficha; al cambiar la sede, solo se ofrecen los lugares de la nueva.
 */
@Component({
  selector: 'nx-cambiar-ubicacion',
  imports: [FormsModule, HlmButtonImports, HlmDialogImports, HlmLabelImports, SelectorBuscable],
  template: `
    <hlm-dialog [state]="abierta() ? 'open' : 'closed'" (closed)="cerrar()">
      <hlm-dialog-content *hlmDialogPortal="let ctx" class="sm:max-w-md">
        <form class="space-y-4" (ngSubmit)="guardar()">
          <hlm-dialog-header>
            <h3 hlmDialogTitle>Ubicación de {{ etiqueta() }}</h3>
            <p hlmDialogDescription>La sede donde está el equipo y el lugar dentro de ella.</p>
          </hlm-dialog-header>

          <div class="space-y-1.5">
            <label hlmLabel for="ubicacionSede">Sede</label>
            <select
              id="ubicacionSede"
              name="sede"
              data-buscador
              class="h-9 w-full rounded-md border bg-background px-3 text-sm"
              [disabled]="cargando()"
              [ngModel]="sedeId()"
              (ngModelChange)="elegirSede($event)"
            >
              <option [ngValue]="null" disabled>Elige una sede</option>
              @for (sede of sedes(); track sede.id) {
                <option [ngValue]="sede.id">{{ sede.nombre }}</option>
              }
            </select>
            @if (errores()['sedeId']) {
              <p class="text-sm text-destructive">{{ errores()['sedeId'] }}</p>
            }
          </div>

          <div class="space-y-1.5">
            <label hlmLabel for="ubicacionLugar">Lugar dentro de la sede</label>
            <select
              id="ubicacionLugar"
              name="lugar"
              data-buscador
              class="h-9 w-full rounded-md border bg-background px-3 text-sm"
              [disabled]="cargando() || !sedeId()"
              [ngModel]="ubicacionId()"
              (ngModelChange)="ubicacionId.set($event)"
            >
              <option [ngValue]="null">Sin ubicación</option>
              @for (u of ubicaciones(); track u.id) {
                <option [ngValue]="u.id">{{ u.nombre }}</option>
              }
            </select>
            @if (errores()['ubicacionId']) {
              <p class="text-sm text-destructive">{{ errores()['ubicacionId'] }}</p>
            } @else if (sedeId() && !cargando() && ubicaciones().length === 0) {
              <p class="text-xs text-muted-foreground">
                Esta sede aún no tiene lugares: se agregan en Sedes › ⋯ › Ubicaciones.
              </p>
            }
          </div>

          <!-- Un equipo fijo no va con una persona: está en uso en su lugar -->
          @if (fijo() && !conPersona()) {
            <label
              class="flex cursor-pointer items-start gap-3 rounded-md border p-3 text-sm"
              [class.opacity-60]="!ubicacionId()"
            >
              <input
                type="checkbox"
                name="enUso"
                class="mt-0.5 size-4 accent-primary"
                [disabled]="!ubicacionId()"
                [ngModel]="enUso() && !!ubicacionId()"
                (ngModelChange)="enUso.set($event)"
              />
              <span>
                <span class="font-medium">En uso en este lugar</span>
                <span class="block text-xs text-muted-foreground"
                  >Queda como Asignado, sin persona. Desmárcalo cuando deje de usarse.</span
                >
              </span>
            </label>
            @if (errores()['enUso']) {
              <p class="text-sm text-destructive">{{ errores()['enUso'] }}</p>
            }
          }

          <hlm-dialog-footer>
            <button
              hlmBtn
              type="button"
              variant="outline"
              [disabled]="guardando()"
              (click)="cerrar()"
            >
              Cancelar
            </button>
            <button hlmBtn type="submit" [disabled]="guardando() || cargando() || !sedeId()">
              {{ guardando() ? 'Guardando...' : 'Guardar' }}
            </button>
          </hlm-dialog-footer>
        </form>
      </hlm-dialog-content>
    </hlm-dialog>
  `,
})
export class CambiarUbicacion {
  private readonly http = inject(ApiService);

  readonly abierta = model(false);
  readonly etiqueta = input.required<string>();
  /** Se guardó: la pantalla recarga lo que muestra */
  readonly guardado = output<UbicacionDelEquipo>();

  readonly sedes = signal<{ id: number; nombre: string }[]>([]);
  readonly ubicaciones = signal<Ubicacion[]>([]);
  readonly sedeId = signal<number | null>(null);
  readonly ubicacionId = signal<number | null>(null);
  /** Su tipo es fijo: se puede poner en uso en su lugar */
  readonly fijo = signal(false);
  /** Tiene una asignación con persona: su uso lo lleva la asignación */
  readonly conPersona = signal(false);
  readonly enUso = signal(false);
  readonly cargando = signal(false);
  readonly guardando = signal(false);
  readonly errores = signal<Record<string, string>>({});

  constructor() {
    effect(() => {
      if (this.abierta()) {
        untracked(() => this.cargar());
      }
    });
  }

  private async cargar(): Promise<void> {
    this.cargando.set(true);
    this.errores.set({});
    try {
      const [actual, opciones] = await Promise.all([
        this.http.get<UbicacionDelEquipo>(
          `${API}/${encodeURIComponent(this.etiqueta())}/ubicacion`,
        ),
        this.sedes().length
          ? Promise.resolve(null)
          : this.http.get<OpcionesEquipo>(`${API}/opciones`),
      ]);
      if (opciones) {
        this.sedes.set(opciones.sedes);
      }
      this.sedeId.set(actual.sedeId);
      this.ubicacionId.set(actual.id);
      this.fijo.set(actual.fijo);
      this.conPersona.set(actual.conPersona);
      this.enUso.set(actual.enUso);
      await this.cargarUbicaciones();
    } catch (error) {
      avisos.error(error);
    } finally {
      this.cargando.set(false);
    }
  }

  private async cargarUbicaciones(): Promise<void> {
    const sede = this.sedeId();
    this.ubicaciones.set(
      sede ? await this.http.get<Ubicacion[]>('/api/inventario/ubicaciones', { sedeId: sede }) : [],
    );
  }

  /** Otra sede: sus lugares son otros, así que se empieza sin ubicación */
  async elegirSede(sede: number | null): Promise<void> {
    this.sedeId.set(sede);
    this.ubicacionId.set(null);
    this.cargando.set(true);
    try {
      await this.cargarUbicaciones();
    } catch (error) {
      avisos.error(error);
    } finally {
      this.cargando.set(false);
    }
  }

  cerrar(): void {
    if (!this.guardando()) {
      this.abierta.set(false);
    }
  }

  async guardar(): Promise<void> {
    this.guardando.set(true);
    this.errores.set({});
    try {
      const ubicacion = await this.http.patch<UbicacionDelEquipo>(
        `${API}/${encodeURIComponent(this.etiqueta())}/ubicacion`,
        {
          sedeId: this.sedeId(),
          ubicacionId: this.ubicacionId(),
          enUso: this.fijo() && !this.conPersona() ? this.enUso() && !!this.ubicacionId() : null,
        },
      );
      avisos.exito('Ubicación actualizada.');
      this.abierta.set(false);
      this.guardado.emit(ubicacion);
    } catch (error) {
      const e = ErrorApi.desde(error);
      e.estado === 422 ? this.errores.set(e.errores) : avisos.error(e);
    } finally {
      this.guardando.set(false);
    }
  }
}
