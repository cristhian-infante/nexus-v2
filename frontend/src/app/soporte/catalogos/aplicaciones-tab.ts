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
import { API_CATALOGOS, Aplicacion, OpcionesCatalogo, ejecutarAccion } from './catalogos-soporte.modelo';
import { SelectorBuscable } from '../../compartido/selector-buscable';

/** Aplicaciones web y móviles de la empresa: sus tickets van directo al responsable. */
@Component({
  selector: 'nx-aplicaciones-internas',
  imports: [NgIcon, SelectorBuscable, FormsModule, HlmBadgeImports, HlmButtonImports, HlmDialogImports, HlmInputImports, HlmLabelImports, HlmTableImports, HlmDropdownMenuImports],
  providers: [provideIcons({ lucideEllipsis, lucidePencil, lucidePower, lucideTrash2 })],
  template: `
    <div class="flex flex-col gap-3 pb-3 sm:flex-row sm:items-center sm:justify-between md:border-b md:px-4 md:py-3">
      <div>
        <h2 class="text-sm font-semibold">Aplicaciones internas</h2>
        <p class="text-xs text-muted-foreground">Apps web y móviles de la empresa. Sus tickets van directo al responsable.</p>
      </div>
      <button hlmBtn size="sm" (click)="abrir(null)"><svg class="size-4" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M5 12h14"/><path d="M12 5v14"/></svg><span>Nueva aplicación</span></button>
    </div>
    @if (aplicaciones().length === 0) {
      <p class="px-4 py-10 text-center text-sm text-muted-foreground">Aún no hay aplicaciones. Agrega las apps que mantiene el equipo de desarrollo.</p>
    } @else {
      <div hlmTableContainer>
        <table hlmTable>
          <thead hlmTHead>
            <tr hlmTr>
              <th hlmTh>Aplicación</th>
              <th hlmTh class="hidden md:table-cell">Plataforma</th>
              <th hlmTh>Responsable</th>
              <th hlmTh class="text-center">Tickets</th>
              <th hlmTh>Estado</th>
              <th hlmTh class="text-right">Acciones</th>
            </tr>
          </thead>
          <tbody hlmTBody>
            @for (a of aplicaciones(); track a.id) {
              <tr hlmTr [class.opacity-60]="!a.estado">
                <td hlmTd>
                  <p class="font-medium">{{ a.nombre }}</p>
                  @if (a.descripcion) {
                    <p class="max-w-xs truncate text-xs text-muted-foreground">{{ a.descripcion }}</p>
                  }
                </td>
                <td hlmTd class="hidden text-xs md:table-cell">{{ plataforma(a.plataforma) }}</td>
                <td hlmTd>
                  @if (a.responsable) {
                    <span class="text-sm">{{ a.responsable }}</span>
                  } @else {
                    <span class="text-xs text-muted-foreground">Se reparte como los demás</span>
                  }
                </td>
                <td hlmTd class="text-center text-xs tabular-nums" [class.text-muted-foreground]="!a.ticketsCount">{{ a.ticketsCount }}</td>
                <td hlmTd>
                  <span hlmBadge [variant]="a.estado ? 'default' : 'secondary'">{{ a.estado ? 'Activa' : 'Inactiva' }}</span>
                </td>
                <td hlmTd class="text-right">
                  <button hlmBtn size="icon-sm" variant="ghost" [hlmDropdownMenuTrigger]="acciones" align="end" [attr.aria-label]="'Acciones de ' + a.nombre" title="Acciones">
                    <ng-icon name="lucideEllipsis" />
                  </button>
                  <ng-template #acciones>
                    <hlm-dropdown-menu class="w-48">
                      <button hlmDropdownMenuItem (click)="abrir(a)"><ng-icon name="lucidePencil" />Editar</button>
                      <button hlmDropdownMenuItem (click)="cambiarEstado(a)"><ng-icon name="lucidePower" />{{ a.estado ? 'Desactivar' : 'Activar' }}</button>
                      <hlm-dropdown-menu-separator />
                      <button hlmDropdownMenuItem variant="destructive" [disabled]="a.ticketsCount > 0" (click)="eliminar(a)"><ng-icon name="lucideTrash2" /><span class="flex flex-col"><span>Eliminar</span>@if (a.ticketsCount > 0) {<span class="text-xs font-normal text-muted-foreground">{{ 'Tiene tickets: desactívala' }}</span>}</span></button>
                    </hlm-dropdown-menu>
                  </ng-template>
                </td>
              </tr>
            }
          </tbody>
        </table>
      </div>
    }

    <hlm-dialog [state]="editando() ? 'open' : 'closed'" (closed)="editando.set(null)">
      <hlm-dialog-content *hlmDialogPortal="let ctx" class="max-h-[90vh] overflow-y-auto sm:max-w-lg">
        <form class="space-y-4" (ngSubmit)="guardar()">
          <hlm-dialog-header>
            <h3 hlmDialogTitle>{{ editando() === 'nueva' ? 'Nueva aplicación' : 'Editar aplicación' }}</h3>
          </hlm-dialog-header>

          <div class="space-y-1.5">
            <label hlmLabel for="app-nombre">Nombre</label>
            <input hlmInput id="app-nombre" name="nombre" class="w-full" maxlength="100" [(ngModel)]="nombre" />
            @if (errores()['nombre']) {
              <p class="text-sm text-destructive">{{ errores()['nombre'] }}</p>
            }
          </div>
          <div class="space-y-1.5">
            <label hlmLabel for="app-descripcion">Descripción</label>
            <input hlmInput id="app-descripcion" name="descripcion" class="w-full" maxlength="200" [(ngModel)]="descripcion" />
            @if (errores()['descripcion']) {
              <p class="text-sm text-destructive">{{ errores()['descripcion'] }}</p>
            } @else {
              <p class="text-xs text-muted-foreground">Una línea que ayude a reconocerla.</p>
            }
          </div>
          <div class="grid gap-4 sm:grid-cols-2">
            <div class="space-y-1.5">
              <label hlmLabel for="app-plataforma">Plataforma</label>
              <select id="app-plataforma" name="plataforma" class="h-9 w-full rounded-md border bg-background px-2 text-sm" [(ngModel)]="plataformaElegida">
                @for (o of opciones().plataformas; track o.value) {
                  <option [value]="o.value">{{ o.label }}</option>
                }
              </select>
              @if (errores()['plataforma']) {
                <p class="text-sm text-destructive">{{ errores()['plataforma'] }}</p>
              }
            </div>
            <div class="space-y-1.5">
              <label hlmLabel for="app-orden">Orden</label>
              <input hlmInput id="app-orden" name="orden" type="number" min="0" max="999" class="w-full" [(ngModel)]="orden" />
              @if (errores()['orden']) {
                <p class="text-sm text-destructive">{{ errores()['orden'] }}</p>
              }
            </div>
          </div>
          <div class="space-y-1.5">
            <label hlmLabel for="app-responsable">Responsable</label>
            <select id="app-responsable" name="responsable" class="h-9 w-full rounded-md border bg-background px-2 text-sm" [(ngModel)]="responsableId">
              <option value="">Sin responsable</option>
              @for (o of opciones().responsables; track o.value) {
                <option [value]="o.value">{{ o.label }}</option>
              }
            </select>
            @if (errores()['responsableId']) {
              <p class="text-sm text-destructive">{{ errores()['responsableId'] }}</p>
            } @else {
              <p class="text-xs text-muted-foreground">Recibe directo los tickets de esta app. Vacío: se reparte como los demás.</p>
            }
          </div>
          <label class="flex items-center gap-2 text-sm">
            <input type="checkbox" class="size-4 accent-primary" name="estado" [(ngModel)]="estado" /> Activa
          </label>

          <hlm-dialog-footer>
            <button hlmBtn type="button" variant="outline" (click)="editando.set(null)">Cancelar</button>
            <button hlmBtn type="submit" [disabled]="guardando()">
              {{ guardando() ? 'Guardando...' : editando() === 'nueva' ? 'Crear aplicación' : 'Guardar cambios' }}
            </button>
          </hlm-dialog-footer>
        </form>
      </hlm-dialog-content>
    </hlm-dialog>
  `,
})
export class AplicacionesTab {
  private readonly http = inject(ApiService);
  private readonly confirmacion = inject(ConfirmacionService);

  readonly aplicaciones = input.required<Aplicacion[]>();
  readonly opciones = input.required<OpcionesCatalogo>();
  readonly cambio = output<void>();

  readonly editando = signal<Aplicacion | 'nueva' | null>(null);
  readonly errores = signal<Record<string, string>>({});
  readonly guardando = signal(false);

  readonly nombre = signal('');
  readonly descripcion = signal('');
  readonly plataformaElegida = signal('web');
  readonly responsableId = signal('');
  readonly orden = signal(0);
  readonly estado = signal(true);

  plataforma(valor: string): string {
    return this.opciones().plataformas.find((p) => p.value === valor)?.label ?? valor;
  }

  abrir(aplicacion: Aplicacion | null): void {
    this.errores.set({});
    this.nombre.set(aplicacion?.nombre ?? '');
    this.descripcion.set(aplicacion?.descripcion ?? '');
    this.plataformaElegida.set(aplicacion?.plataforma ?? 'web');
    this.responsableId.set(aplicacion?.responsableId ? String(aplicacion.responsableId) : '');
    this.orden.set(aplicacion?.orden ?? 0);
    this.estado.set(aplicacion?.estado ?? true);
    this.editando.set(aplicacion ?? 'nueva');
  }

  async guardar(): Promise<void> {
    const editando = this.editando();
    if (!editando) {
      return;
    }

    const datos = {
      nombre: this.nombre(),
      descripcion: this.descripcion() || null,
      plataforma: this.plataformaElegida(),
      responsableId: this.responsableId() ? Number(this.responsableId()) : null,
      orden: Number(this.orden()),
      estado: this.estado(),
    };

    this.guardando.set(true);
    const ok = await ejecutarAccion(
      () =>
        editando === 'nueva'
          ? this.http.post<{ message: string }>(`${API_CATALOGOS}/aplicaciones`, datos)
          : this.http.put<{ message: string }>(`${API_CATALOGOS}/aplicaciones/${editando.id}`, datos),
      this.errores,
    );
    this.guardando.set(false);

    if (ok) {
      this.editando.set(null);
      this.cambio.emit();
    }
  }

  async cambiarEstado(aplicacion: Aplicacion): Promise<void> {
    if (await ejecutarAccion(() => this.http.patch<{ message: string }>(`${API_CATALOGOS}/aplicaciones/${aplicacion.id}/estado`))) {
      this.cambio.emit();
    }
  }

  async eliminar(aplicacion: Aplicacion): Promise<void> {
    const confirmado = await this.confirmacion.pedir({
      titulo: 'Eliminar aplicación',
      mensaje: `¿Eliminar "${aplicacion.nombre}"? Esta acción no se puede deshacer.`,
      textoConfirmar: 'Eliminar',
      peligroso: true,
    });

    if (confirmado && (await ejecutarAccion(() => this.http.delete<{ message: string }>(`${API_CATALOGOS}/aplicaciones/${aplicacion.id}`)))) {
      this.cambio.emit();
    }
  }
}
