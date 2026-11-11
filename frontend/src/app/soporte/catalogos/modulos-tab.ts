import { Component, inject, input, output, signal } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { NgIcon, provideIcons } from '@ng-icons/core';
import { lucideEllipsis, lucidePencil, lucidePower, lucideTrash2 } from '@ng-icons/lucide';
import { HlmBadgeImports } from '@spartan-ng/helm/badge';
import { HlmButtonImports } from '@spartan-ng/helm/button';
import { HlmDialogImports } from '@spartan-ng/helm/dialog';
import { HlmDropdownMenuImports } from '@spartan-ng/helm/dropdown-menu';
import { HlmInputImports } from '@spartan-ng/helm/input';
import { HlmLabelImports } from '@spartan-ng/helm/label';
import { HlmTableImports } from '@spartan-ng/helm/table';
import { ConfirmacionService } from '../../compartido/confirmacion';
import { ApiService } from '../../nucleo/api.service';
import { API_CATALOGOS, Modulo, OpcionesCatalogo, ejecutarAccion } from './catalogos-soporte.modelo';
import { ElegirResponsables } from './elegir-responsables';

/** Módulos de SIGA: se ofrecen al reportar un problema de SIGA y en las solicitudes de acceso; sus tickets van a sus responsables. */
@Component({
  selector: 'nx-modulos-siga',
  imports: [NgIcon, ElegirResponsables, FormsModule, HlmBadgeImports, HlmButtonImports, HlmDialogImports, HlmInputImports, HlmLabelImports, HlmTableImports, HlmDropdownMenuImports],
  providers: [provideIcons({ lucideEllipsis, lucidePencil, lucidePower, lucideTrash2 })],
  template: `
    <div class="flex flex-col gap-3 pb-3 sm:flex-row sm:items-center sm:justify-between md:border-b md:px-4 md:py-3">
      <div>
        <h2 class="text-sm font-semibold">Módulos de SIGA</h2>
        <p class="text-xs text-muted-foreground">Se ofrecen al reportar un problema de SIGA y sus tickets van a sus responsables. La misma lista usan las solicitudes de accesos.</p>
      </div>
      <button hlmBtn size="sm" (click)="abrir(null)"><svg class="size-4" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M5 12h14"/><path d="M12 5v14"/></svg><span>Nuevo módulo</span></button>
    </div>
    <div hlmTableContainer>
      <table hlmTable>
        <thead hlmTHead>
          <tr hlmTr>
            <th hlmTh>Módulo</th>
            <th hlmTh>Responsables</th>
            <th hlmTh class="text-center">Tickets</th>
            <th hlmTh>Estado</th>
            <th hlmTh class="text-right">Acciones</th>
          </tr>
        </thead>
        <tbody hlmTBody>
          @for (m of modulos(); track m.id) {
            <tr hlmTr [class.opacity-60]="!m.estado">
              <td hlmTd class="font-medium">{{ m.nombre }}</td>
              <td hlmTd>
                @if (m.responsables.length) {
                  <span class="text-sm">{{ nombres(m) }}</span>
                } @else {
                  <span class="text-xs text-muted-foreground">Se reparte como los demás</span>
                }
              </td>
              <td hlmTd class="text-center text-xs tabular-nums" [class.text-muted-foreground]="!m.ticketsCount">{{ m.ticketsCount }}</td>
              <td hlmTd>
                <span hlmBadge [variant]="m.estado ? 'default' : 'secondary'">{{ m.estado ? 'Activo' : 'Inactivo' }}</span>
              </td>
              <td hlmTd class="text-right">
                <button hlmBtn size="icon-sm" variant="ghost" [hlmDropdownMenuTrigger]="acciones" align="end" [attr.aria-label]="'Acciones de ' + m.nombre" title="Acciones">
                  <ng-icon name="lucideEllipsis" />
                </button>
                <ng-template #acciones>
                  <hlm-dropdown-menu class="w-48">
                    <button hlmDropdownMenuItem (click)="abrir(m)"><ng-icon name="lucidePencil" />Editar</button>
                    <button hlmDropdownMenuItem (click)="cambiarEstado(m)"><ng-icon name="lucidePower" />{{ m.estado ? 'Desactivar' : 'Activar' }}</button>
                    <hlm-dropdown-menu-separator />
                    <button hlmDropdownMenuItem variant="destructive" [disabled]="m.ticketsCount > 0" (click)="eliminar(m)"><ng-icon name="lucideTrash2" /><span class="flex flex-col"><span>Eliminar</span>@if (m.ticketsCount > 0) {<span class="text-xs font-normal text-muted-foreground">{{ 'Tiene tickets: desactívalo' }}</span>}</span></button>
                  </hlm-dropdown-menu>
                </ng-template>
              </td>
            </tr>
          } @empty {
            <tr hlmTr>
              <td hlmTd colspan="5" class="py-8 text-center text-muted-foreground">Aún no hay módulos.</td>
            </tr>
          }
        </tbody>
      </table>
    </div>

    <hlm-dialog [state]="editando() ? 'open' : 'closed'" (closed)="editando.set(null)">
      <hlm-dialog-content *hlmDialogPortal="let ctx" class="max-h-[90vh] overflow-y-auto sm:max-w-lg">
        <form class="space-y-4" (ngSubmit)="guardar()">
          <hlm-dialog-header>
            <h3 hlmDialogTitle>{{ editando() === 'nuevo' ? 'Nuevo módulo' : 'Editar módulo' }}</h3>
          </hlm-dialog-header>
          <div class="space-y-1.5">
            <label hlmLabel for="modulo-nombre">Nombre</label>
            <input hlmInput id="modulo-nombre" name="nombre" class="w-full" maxlength="100" [(ngModel)]="nombre" />
            @if (errores()['nombre']) {
              <p class="text-sm text-destructive">{{ errores()['nombre'] }}</p>
            }
          </div>
          <nx-elegir-responsables [opciones]="opciones().responsables" [(elegidos)]="responsables" [error]="errores()['responsables']" />
          <label class="flex items-center gap-2 text-sm">
            <input type="checkbox" class="size-4 accent-primary" name="estado" [(ngModel)]="estado" /> Activo
          </label>
          <hlm-dialog-footer>
            <button hlmBtn type="button" variant="outline" (click)="editando.set(null)">Cancelar</button>
            <button hlmBtn type="submit" [disabled]="guardando()">{{ guardando() ? 'Guardando...' : 'Guardar' }}</button>
          </hlm-dialog-footer>
        </form>
      </hlm-dialog-content>
    </hlm-dialog>
  `,
})
export class ModulosTab {
  private readonly http = inject(ApiService);
  private readonly confirmacion = inject(ConfirmacionService);

  readonly modulos = input.required<Modulo[]>();
  readonly opciones = input.required<OpcionesCatalogo>();
  readonly cambio = output<void>();

  readonly editando = signal<Modulo | 'nuevo' | null>(null);
  readonly errores = signal<Record<string, string>>({});
  readonly guardando = signal(false);
  readonly nombre = signal('');
  readonly estado = signal(true);
  readonly responsables = signal<number[]>([]);

  nombres(modulo: Modulo): string {
    return modulo.responsables.map((r) => r.nombre).join(', ');
  }

  abrir(modulo: Modulo | null): void {
    this.errores.set({});
    this.nombre.set(modulo?.nombre ?? '');
    this.estado.set(modulo?.estado ?? true);
    this.responsables.set(modulo?.responsables.map((r) => r.id) ?? []);
    this.editando.set(modulo ?? 'nuevo');
  }

  async guardar(): Promise<void> {
    const editando = this.editando();
    if (!editando) {
      return;
    }

    const datos = { nombre: this.nombre(), estado: this.estado(), responsables: this.responsables() };
    this.guardando.set(true);
    const ok = await ejecutarAccion(
      () =>
        editando === 'nuevo'
          ? this.http.post<{ message: string }>(`${API_CATALOGOS}/modulos-siga`, datos)
          : this.http.put<{ message: string }>(`${API_CATALOGOS}/modulos-siga/${editando.id}`, datos),
      this.errores,
    );
    this.guardando.set(false);

    if (ok) {
      this.editando.set(null);
      this.cambio.emit();
    }
  }

  async cambiarEstado(modulo: Modulo): Promise<void> {
    if (await ejecutarAccion(() => this.http.patch<{ message: string }>(`${API_CATALOGOS}/modulos-siga/${modulo.id}/estado`))) {
      this.cambio.emit();
    }
  }

  async eliminar(modulo: Modulo): Promise<void> {
    const confirmado = await this.confirmacion.pedir({
      titulo: 'Eliminar módulo',
      mensaje: `¿Eliminar "${modulo.nombre}"? Esta acción no se puede deshacer.`,
      textoConfirmar: 'Eliminar',
      peligroso: true,
    });

    if (confirmado && (await ejecutarAccion(() => this.http.delete<{ message: string }>(`${API_CATALOGOS}/modulos-siga/${modulo.id}`)))) {
      this.cambio.emit();
    }
  }
}
