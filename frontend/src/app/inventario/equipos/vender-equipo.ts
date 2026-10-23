import { DecimalPipe } from '@angular/common';
import { Component, computed, inject, input, model, signal } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { Router } from '@angular/router';
import { HlmButtonImports } from '@spartan-ng/helm/button';
import { HlmDialogImports } from '@spartan-ng/helm/dialog';
import { HlmInputImports } from '@spartan-ng/helm/input';
import { HlmLabelImports } from '@spartan-ng/helm/label';
import { HlmTextareaImports } from '@spartan-ng/helm/textarea';
import { BuscarPersona, PersonaEncontrada } from '../../compartido/buscar-persona';
import { ApiService, ErrorApi } from '../../nucleo/api.service';
import { avisos } from '../../nucleo/avisos';

const MESES = ['Enero', 'Febrero', 'Marzo', 'Abril', 'Mayo', 'Junio', 'Julio', 'Agosto', 'Setiembre', 'Octubre', 'Noviembre', 'Diciembre'];

/**
 * Cuotas iguales desde el mes de inicio, con el ajuste del redondeo en la última (como el servidor y
 * v1): 1000 en 3 → 333.33, 333.33, 333.34.
 */
export function cronograma(precio: number, cuotas: number, mesInicio: string): { item: number; periodo: string; monto: number }[] {
  const n = Math.max(1, Math.min(36, Math.trunc(cuotas) || 1));
  const centavos = Math.round(precio * 100);
  const base = Math.floor(centavos / n);
  const [anio, mes] = mesInicio.split('-').map(Number);

  return Array.from({ length: n }, (_, i) => {
    const fecha = new Date(anio, mes - 1 + i, 1);
    return {
      item: i + 1,
      periodo: `${MESES[fecha.getMonth()]} ${fecha.getFullYear()}`,
      monto: (i === n - 1 ? centavos - base * (n - 1) : base) / 100,
    };
  });
}

function mesSiguiente(): string {
  const hoy = new Date();
  const siguiente = new Date(hoy.getFullYear(), hoy.getMonth() + 1, 1);

  return `${siguiente.getFullYear()}-${String(siguiente.getMonth() + 1).padStart(2, '0')}`;
}

/** Venta del equipo a un colaborador (VenderEquipoDialog de v1): queda reservado hasta que firme el acta. */
@Component({
  selector: 'nx-vender-equipo',
  imports: [DecimalPipe, FormsModule, HlmButtonImports, HlmDialogImports, HlmInputImports, HlmLabelImports, HlmTextareaImports, BuscarPersona],
  template: `
    <hlm-dialog [state]="abierto() ? 'open' : 'closed'" (closed)="abierto.set(false)">
      <hlm-dialog-content *hlmDialogPortal="let ctx" class="sm:max-w-2xl">
        <form class="space-y-4" (ngSubmit)="vender()">
          <hlm-dialog-header>
            <h3 hlmDialogTitle>Vender {{ etiqueta() }}</h3>
            <p hlmDialogDescription>El equipo queda reservado hasta que el comprador firme el acta de venta; el descuento se hace por planilla.</p>
          </hlm-dialog-header>

          <div class="space-y-1.5">
            <span hlmLabel>Comprador</span>
            <nx-buscar-persona idEntrada="comprador" [(elegida)]="comprador" />
            @if (errores()['personaId']) { <p class="text-sm text-destructive">{{ errores()['personaId'] }}</p> }
          </div>

          <div class="grid gap-3 sm:grid-cols-3">
            <div class="space-y-1.5">
              <label hlmLabel for="precio">Precio (S/)</label>
              <input hlmInput id="precio" name="precio" type="number" min="1" step="0.01" class="w-full" [ngModel]="precio()" (ngModelChange)="precio.set($event)" />
              @if (errores()['precio']) { <p class="text-sm text-destructive">{{ errores()['precio'] }}</p> }
            </div>
            <div class="space-y-1.5">
              <label hlmLabel for="cuotas">Cuotas</label>
              <input hlmInput id="cuotas" name="cuotas" type="number" min="1" max="36" class="w-full" [ngModel]="cuotas()" (ngModelChange)="cuotas.set($event)" />
              @if (errores()['cuotas']) { <p class="text-sm text-destructive">{{ errores()['cuotas'] }}</p> }
            </div>
            <div class="space-y-1.5">
              <label hlmLabel for="mesInicio">Primer descuento</label>
              <input hlmInput id="mesInicio" name="mesInicio" type="month" class="w-full" [ngModel]="mesInicio()" (ngModelChange)="mesInicio.set($event)" />
              @if (errores()['mesInicio']) { <p class="text-sm text-destructive">{{ errores()['mesInicio'] }}</p> }
            </div>
          </div>

          @if (cuotasCalculadas().length > 0) {
            <div class="max-h-48 overflow-auto rounded-md border">
              <table class="w-full text-sm">
                <thead class="bg-muted text-xs text-muted-foreground"><tr><th class="px-3 py-1.5 text-left">Cuota</th><th class="px-3 py-1.5 text-left">Periodo</th><th class="px-3 py-1.5 text-right">Monto</th></tr></thead>
                <tbody class="divide-y">
                  @for (c of cuotasCalculadas(); track c.item) {
                    <tr><td class="px-3 py-1">{{ c.item }}</td><td class="px-3 py-1">{{ c.periodo }}</td><td class="px-3 py-1 text-right tabular-nums">S/ {{ c.monto | number: '1.2-2' }}</td></tr>
                  }
                </tbody>
              </table>
            </div>
          }

          <div class="space-y-1.5">
            <label hlmLabel for="observacionesVenta">Observaciones (opcional)</label>
            <textarea hlmTextarea id="observacionesVenta" name="observaciones" rows="2" maxlength="2000" class="w-full" [(ngModel)]="observaciones"></textarea>
          </div>
          @if (errores()['equipo']) { <p class="text-sm text-destructive">{{ errores()['equipo'] }}</p> }

          <hlm-dialog-footer>
            <button hlmBtn type="button" variant="outline" (click)="abierto.set(false)">Cancelar</button>
            <button hlmBtn type="submit" [disabled]="guardando() || !comprador()">{{ guardando() ? 'Registrando...' : 'Registrar venta' }}</button>
          </hlm-dialog-footer>
        </form>
      </hlm-dialog-content>
    </hlm-dialog>
  `,
})
export class VenderEquipo {
  private readonly http = inject(ApiService);
  private readonly router = inject(Router);

  readonly abierto = model(false);
  readonly etiqueta = input.required<string>();

  readonly comprador = signal<PersonaEncontrada | null>(null);
  readonly precio = signal<number | null>(null);
  readonly cuotas = signal(1);
  readonly mesInicio = signal(mesSiguiente());
  readonly errores = signal<Record<string, string>>({});
  readonly guardando = signal(false);
  observaciones = '';

  readonly cuotasCalculadas = computed(() => {
    const precio = Number(this.precio());
    return precio >= 1 && this.mesInicio() ? cronograma(precio, Number(this.cuotas()), this.mesInicio()) : [];
  });

  async vender(): Promise<void> {
    this.guardando.set(true);
    this.errores.set({});
    try {
      const resultado = await this.http.post<{ actaId: number; codigo: string }>(`/api/inventario/equipos/${encodeURIComponent(this.etiqueta())}/vender`, {
        personaId: this.comprador()?.id,
        precio: this.precio(),
        cuotas: this.cuotas(),
        mesInicio: this.mesInicio(),
        observaciones: this.observaciones,
      });
      avisos.exito(`Venta registrada: ${this.etiqueta()} queda reservado hasta que el comprador firme el acta ${resultado.codigo}.`);
      this.abierto.set(false);
      this.router.navigate(['/inventario/actas', resultado.actaId]);
    } catch (error) {
      const errorApi = ErrorApi.desde(error);
      errorApi.estado === 422 ? this.errores.set(errorApi.errores) : avisos.error(errorApi);
    } finally {
      this.guardando.set(false);
    }
  }
}
