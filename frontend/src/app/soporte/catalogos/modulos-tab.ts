import { Component, inject, input, output, signal } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { HlmBadgeImports } from '@spartan-ng/helm/badge';
import { HlmButtonImports } from '@spartan-ng/helm/button';
import { HlmDialogImports } from '@spartan-ng/helm/dialog';
import { HlmInputImports } from '@spartan-ng/helm/input';
import { HlmLabelImports } from '@spartan-ng/helm/label';
import { HlmTableImports } from '@spartan-ng/helm/table';
import { ConfirmacionService } from '../../compartido/confirmacion';
import { ApiService } from '../../nucleo/api.service';
import { API_CATALOGOS, Modulo, ejecutarAccion } from './catalogos-soporte.modelo';

/** Módulos de SIGA: se ofrecen al reportar un problema de SIGA y en las solicitudes de acceso. */
@Component({
  selector: 'nx-modulos-siga',
  imports: [FormsModule, HlmBadgeImports, HlmButtonImports, HlmDialogImports, HlmInputImports, HlmLabelImports, HlmTableImports],
  template: `
    <div class="flex flex-col gap-3 pb-3 sm:flex-row sm:items-center sm:justify-between md:border-b md:px-4 md:py-3">
      <div>
        <h2 class="text-sm font-semibold">Módulos de SIGA</h2>
        <p class="text-xs text-muted-foreground">Se ofrecen al reportar un problema de SIGA. La misma lista usan las solicitudes de accesos.</p>
      </div>
      <button hlmBtn size="sm" (click)="abrir(null)"><svg class="size-4" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M5 12h14"/><path d="M12 5v14"/></svg><span>Nuevo módulo</span></button>
    </div>
    <div hlmTableContainer>
      <table hlmTable>
        <thead hlmTHead>
          <tr hlmTr>
            <th hlmTh>Módulo</th>
            <th hlmTh class="text-center">Tickets</th>
            <th hlmTh>Estado</th>
            <th hlmTh class="text-right">Acciones</th>
          </tr>
        </thead>
        <tbody hlmTBody>
          @for (m of modulos(); track m.id) {
            <tr hlmTr [class.opacity-60]="!m.estado">
              <td hlmTd class="font-medium">{{ m.nombre }}</td>
              <td hlmTd class="text-center text-xs tabular-nums" [class.text-muted-foreground]="!m.ticketsCount">{{ m.ticketsCount }}</td>
              <td hlmTd>
                <span hlmBadge [variant]="m.estado ? 'default' : 'secondary'">{{ m.estado ? 'Activo' : 'Inactivo' }}</span>
              </td>
              <td hlmTd class="space-x-1 text-right whitespace-nowrap">
                <button hlmBtn size="icon-sm" variant="ghost" title="Editar" (click)="abrir(m)"><svg class="size-4" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M21.17 6.81a1 1 0 0 0-3.99-3.99L3.84 16.17a2 2 0 0 0-.5.83l-1.32 4.35a.5.5 0 0 0 .62.62l4.35-1.32a2 2 0 0 0 .83-.5z"/><path d="m15 5 4 4"/></svg><span class="sr-only">Editar</span></button>
                <button hlmBtn (click)="cambiarEstado(m)" size="icon-sm" variant="ghost" [title]="m.estado ? 'Desactivar' : 'Activar'"><span class="contents" [class]="m.estado ? 'text-emerald-600 dark:text-emerald-400' : 'text-muted-foreground'"><svg class="size-4" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M12 2v10"/><path d="M18.4 6.6a9 9 0 1 1-12.77.04"/></svg></span><span class="sr-only">{{ m.estado ? 'Desactivar' : 'Activar' }}</span></button>
                <button
                  hlmBtn
                  size="icon-sm"
                  variant="ghost"
                  class="text-destructive hover:text-destructive"
                  [disabled]="m.ticketsCount > 0"
                  [title]="m.ticketsCount > 0 ? 'Tiene ' + m.ticketsCount + ' tickets: desactívalo en lugar de eliminarlo' : 'Eliminar'"
                  (click)="eliminar(m)"
                ><svg class="size-4" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M10 11v6"/><path d="M14 11v6"/><path d="M19 6v14a2 2 0 0 1-2 2H7a2 2 0 0 1-2-2V6"/><path d="M3 6h18"/><path d="M8 6V4a2 2 0 0 1 2-2h4a2 2 0 0 1 2 2v2"/></svg><span class="sr-only">Eliminar</span></button>
              </td>
            </tr>
          } @empty {
            <tr hlmTr>
              <td hlmTd colspan="4" class="py-8 text-center text-muted-foreground">Aún no hay módulos.</td>
            </tr>
          }
        </tbody>
      </table>
    </div>

    <hlm-dialog [state]="editando() ? 'open' : 'closed'" (closed)="editando.set(null)">
      <hlm-dialog-content *hlmDialogPortal="let ctx" class="sm:max-w-sm">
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
  readonly cambio = output<void>();

  readonly editando = signal<Modulo | 'nuevo' | null>(null);
  readonly errores = signal<Record<string, string>>({});
  readonly guardando = signal(false);
  readonly nombre = signal('');
  readonly estado = signal(true);

  abrir(modulo: Modulo | null): void {
    this.errores.set({});
    this.nombre.set(modulo?.nombre ?? '');
    this.estado.set(modulo?.estado ?? true);
    this.editando.set(modulo ?? 'nuevo');
  }

  async guardar(): Promise<void> {
    const editando = this.editando();
    if (!editando) {
      return;
    }

    const datos = { nombre: this.nombre(), estado: this.estado() };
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
