import { Component, computed, inject, input, output, signal } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { HlmButtonImports } from '@spartan-ng/helm/button';
import { HlmDialogImports } from '@spartan-ng/helm/dialog';
import { HlmInputImports } from '@spartan-ng/helm/input';
import { HlmLabelImports } from '@spartan-ng/helm/label';
import { HlmTableImports } from '@spartan-ng/helm/table';
import { ConfirmacionService } from '../../compartido/confirmacion';
import { ApiService } from '../../nucleo/api.service';
import { API_CATALOGOS, SedeZona, Zona, ejecutarAccion } from './catalogos-soporte.modelo';
import { SelectorBuscable } from '../../compartido/selector-buscable';

/** Zonas (los técnicos cubren zonas completas) y la zona de cada sede. */
@Component({
  selector: 'nx-zonas-soporte',
  imports: [SelectorBuscable, FormsModule, HlmButtonImports, HlmDialogImports, HlmInputImports, HlmLabelImports, HlmTableImports],
  template: `
    <div class="grid lg:grid-cols-[18rem_1fr]">
      <div class="max-md:mb-4 max-md:overflow-hidden max-md:rounded-xl max-md:border max-md:bg-card md:border-b lg:border-r lg:border-b-0">
        <div class="flex items-center justify-between border-b px-4 py-3">
          <div>
            <h2 class="text-sm font-semibold">Zonas</h2>
            <p class="text-xs text-muted-foreground">Los técnicos cubren zonas completas.</p>
          </div>
          <button hlmBtn size="sm" variant="outline" (click)="abrir(null)"><svg class="size-4" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M5 12h14"/><path d="M12 5v14"/></svg><span>Nueva</span></button>
        </div>
        <ul class="divide-y">
          @for (z of zonas(); track z.id) {
            <li class="flex items-center gap-3 px-4 py-2.5">
              <div class="min-w-0 flex-1">
                <p class="text-sm font-medium">{{ z.nombre }}</p>
                <p class="text-xs text-muted-foreground">{{ z.sedesCount === 1 ? '1 sede' : z.sedesCount + ' sedes' }}</p>
              </div>
              <button hlmBtn size="icon-sm" variant="ghost" title="Editar" (click)="abrir(z)"><svg class="size-4" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M21.17 6.81a1 1 0 0 0-3.99-3.99L3.84 16.17a2 2 0 0 0-.5.83l-1.32 4.35a.5.5 0 0 0 .62.62l4.35-1.32a2 2 0 0 0 .83-.5z"/><path d="m15 5 4 4"/></svg><span class="sr-only">Editar</span></button>
              <button hlmBtn size="icon-sm" variant="ghost" title="Eliminar" class="text-destructive hover:text-destructive" (click)="eliminar(z)"><svg class="size-4" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M10 11v6"/><path d="M14 11v6"/><path d="M19 6v14a2 2 0 0 1-2 2H7a2 2 0 0 1-2-2V6"/><path d="M3 6h18"/><path d="M8 6V4a2 2 0 0 1 2-2h4a2 2 0 0 1 2 2v2"/></svg><span class="sr-only">Eliminar</span></button>
            </li>
          } @empty {
            <li class="px-4 py-6 text-center text-sm text-muted-foreground">Aún no hay zonas.</li>
          }
        </ul>
      </div>

      <div>
        <div class="pb-3 md:border-b md:px-4 md:py-3">
          <h2 class="text-sm font-semibold">Sedes</h2>
          <p class="text-xs text-muted-foreground">
            La zona de la sede decide qué técnicos reciben sus tickets.
            @if (sinZona() > 0) {
              <span class="font-medium text-amber-600 dark:text-amber-400">{{ sinZona() }} sin zona.</span>
            }
          </p>
        </div>
        <div hlmTableContainer>
          <table hlmTable>
            <thead hlmTHead>
              <tr hlmTr>
                <th hlmTh>Sede</th>
                <th hlmTh class="w-56">Zona</th>
              </tr>
            </thead>
            <tbody hlmTBody>
              @for (sede of sedes(); track sede.id) {
                <tr hlmTr>
                  <td hlmTd class="font-medium" [class.text-amber-700]="!sede.zonaId">{{ sede.nombre }}</td>
                  <td hlmTd>
                    <select
                      class="h-8 w-full rounded-md border bg-background px-2 text-sm"
                      [attr.aria-label]="'Zona de ' + sede.nombre"
                      [value]="sede.zonaId ? '' + sede.zonaId : ''"
                      (change)="cambiarZona(sede, $any($event.target).value)"
                    >
                      <option value="">Sin zona</option>
                      @for (z of zonas(); track z.id) {
                        <option [value]="'' + z.id" [selected]="z.id === sede.zonaId">{{ z.nombre }}</option>
                      }
                    </select>
                  </td>
                </tr>
              }
            </tbody>
          </table>
        </div>
      </div>
    </div>

    <hlm-dialog [state]="editando() ? 'open' : 'closed'" (closed)="editando.set(null)">
      <hlm-dialog-content *hlmDialogPortal="let ctx" class="sm:max-w-sm">
        <form class="space-y-4" (ngSubmit)="guardar()">
          <hlm-dialog-header>
            <h3 hlmDialogTitle>{{ editando() === 'nueva' ? 'Nueva zona' : 'Editar zona' }}</h3>
            <p hlmDialogDescription>Ej.: Norte, Centro, Sur.</p>
          </hlm-dialog-header>
          <div class="space-y-1.5">
            <label hlmLabel for="zona-nombre">Nombre</label>
            <input hlmInput id="zona-nombre" name="nombre" class="w-full" maxlength="50" [(ngModel)]="nombre" />
            @if (errores()['nombre']) {
              <p class="text-sm text-destructive">{{ errores()['nombre'] }}</p>
            }
          </div>
          <hlm-dialog-footer>
            <button hlmBtn type="button" variant="outline" (click)="editando.set(null)">Cancelar</button>
            <button hlmBtn type="submit" [disabled]="guardando()">{{ guardando() ? 'Guardando...' : 'Guardar' }}</button>
          </hlm-dialog-footer>
        </form>
      </hlm-dialog-content>
    </hlm-dialog>
  `,
})
export class ZonasTab {
  private readonly http = inject(ApiService);
  private readonly confirmacion = inject(ConfirmacionService);

  readonly zonas = input.required<Zona[]>();
  readonly sedes = input.required<SedeZona[]>();
  readonly cambio = output<void>();

  readonly sinZona = computed(() => this.sedes().filter((s) => !s.zonaId).length);
  readonly editando = signal<Zona | 'nueva' | null>(null);
  readonly errores = signal<Record<string, string>>({});
  readonly guardando = signal(false);
  readonly nombre = signal('');

  abrir(zona: Zona | null): void {
    this.errores.set({});
    this.nombre.set(zona?.nombre ?? '');
    this.editando.set(zona ?? 'nueva');
  }

  async guardar(): Promise<void> {
    const editando = this.editando();
    if (!editando) {
      return;
    }

    this.guardando.set(true);
    const ok = await ejecutarAccion(
      () =>
        editando === 'nueva'
          ? this.http.post<{ message: string }>(`${API_CATALOGOS}/zonas`, { nombre: this.nombre() })
          : this.http.put<{ message: string }>(`${API_CATALOGOS}/zonas/${editando.id}`, { nombre: this.nombre() }),
      this.errores,
    );
    this.guardando.set(false);

    if (ok) {
      this.editando.set(null);
      this.cambio.emit();
    }
  }

  async eliminar(zona: Zona): Promise<void> {
    const confirmado = await this.confirmacion.pedir({
      titulo: `Eliminar zona ${zona.nombre}`,
      mensaje: `Sus ${zona.sedesCount} sedes quedarán sin zona: sus tickets solo irán a técnicos que cubren todas las zonas.`,
      textoConfirmar: 'Eliminar',
      peligroso: true,
    });

    if (confirmado && (await ejecutarAccion(() => this.http.delete<{ message: string }>(`${API_CATALOGOS}/zonas/${zona.id}`)))) {
      this.cambio.emit();
    }
  }

  async cambiarZona(sede: SedeZona, valor: string): Promise<void> {
    const zonaId = valor ? Number(valor) : null;
    if (await ejecutarAccion(() => this.http.patch<{ message: string }>(`${API_CATALOGOS}/sedes/${sede.id}/zona`, { zonaId }))) {
      this.cambio.emit();
    }
  }
}
