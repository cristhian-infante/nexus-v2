import { Component, computed, inject, input, output, signal } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { NgIcon, provideIcons } from '@ng-icons/core';
import { lucideEllipsis, lucidePencil } from '@ng-icons/lucide';
import { HlmBadgeImports } from '@spartan-ng/helm/badge';
import { HlmButtonImports } from '@spartan-ng/helm/button';
import { HlmDialogImports } from '@spartan-ng/helm/dialog';
import { HlmDropdownMenuImports } from '@spartan-ng/helm/dropdown-menu';
import { HlmLabelImports } from '@spartan-ng/helm/label';
import { HlmTableImports } from '@spartan-ng/helm/table';
import { ApiService } from '../../nucleo/api.service';
import { API_CATALOGOS, Categoria, TecnicoCobertura, Zona, ejecutarAccion } from './catalogos-soporte.modelo';

/**
 * Cobertura de los técnicos para el reparto automático: un ticket nuevo va al técnico disponible
 * que cubre la zona de la sede y la categoría, el de menos tickets en atención.
 */
@Component({
  selector: 'nx-tecnicos-soporte',
  imports: [FormsModule, NgIcon, HlmBadgeImports, HlmButtonImports, HlmDialogImports, HlmLabelImports, HlmTableImports, HlmDropdownMenuImports],
  providers: [provideIcons({ lucideEllipsis, lucidePencil })],
  template: `
    <div class="pb-3 md:border-b md:px-4 md:py-3">
      <h2 class="text-sm font-semibold">Técnicos y cobertura</h2>
      <p class="text-xs text-muted-foreground">
        Un ticket nuevo va al técnico disponible que cubre la zona de la sede y la categoría, el de menos tickets en atención. Si nadie
        coincide, queda sin asignar para que lo reparta el jefe.
      </p>
    </div>
    <div hlmTableContainer>
      <table hlmTable>
        <thead hlmTHead>
          <tr hlmTr>
            <th hlmTh>Técnico</th>
            <th hlmTh>Zonas</th>
            <th hlmTh class="hidden lg:table-cell">Categorías</th>
            <th hlmTh class="text-center">En atención</th>
            <th hlmTh class="text-right">Acciones</th>
          </tr>
        </thead>
        <tbody hlmTBody>
          @for (t of tecnicos(); track t.id) {
            <tr hlmTr [class.opacity-60]="!t.disponible">
              <td hlmTd>
                <p class="font-medium">{{ t.nombre }}</p>
                @if (!t.configurado) {
                  <p class="text-xs text-amber-600 dark:text-amber-400"><svg class="inline size-3.5 -translate-y-px" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="m21.73 18-8-14a2 2 0 0 0-3.48 0l-8 14A2 2 0 0 0 4 21h16a2 2 0 0 0 1.73-3"/><path d="M12 9v4"/><path d="M12 17h.01"/></svg> <span>Sin cobertura: no recibe tickets automáticos</span></p>
                } @else if (!t.disponible) {
                  <p class="text-xs text-muted-foreground">No disponible</p>
                } @else {
                  <p class="text-xs text-muted-foreground">{{ t.email }}</p>
                }
              </td>
              <td hlmTd>
                @if (t.configurado) {
                  <div class="flex flex-wrap gap-1">
                    @for (z of nombresZonas(t); track z) {
                      <span hlmBadge [variant]="t.zonas.length === 0 ? 'secondary' : 'outline'">{{ z }}</span>
                    }
                  </div>
                }
              </td>
              <td hlmTd class="hidden lg:table-cell">
                <p class="max-w-xs truncate text-xs text-muted-foreground">{{ nombresCategorias(t) || '—' }}</p>
              </td>
              <td hlmTd class="text-center tabular-nums">{{ t.carga }}</td>
              <td hlmTd class="text-right">
                <button hlmBtn size="icon-sm" variant="ghost" [hlmDropdownMenuTrigger]="acciones" align="end" [attr.aria-label]="'Acciones de ' + t.nombre" title="Acciones">
                  <ng-icon name="lucideEllipsis" />
                </button>
                <ng-template #acciones>
                  <hlm-dropdown-menu class="w-48">
                    <button hlmDropdownMenuItem (click)="abrir(t)"><ng-icon name="lucidePencil" />Editar cobertura</button>
                  </hlm-dropdown-menu>
                </ng-template>
              </td>
            </tr>
          } @empty {
            <tr hlmTr>
              <td hlmTd colspan="5" class="py-8 text-center text-muted-foreground">No hay usuarios activos con el permiso de atender tickets.</td>
            </tr>
          }
        </tbody>
      </table>
    </div>

    <hlm-dialog [state]="editando() ? 'open' : 'closed'" (closed)="editando.set(null)">
      <hlm-dialog-content *hlmDialogPortal="let ctx" class="max-h-[90vh] overflow-y-auto sm:max-w-lg">
        @if (editando(); as tecnico) {
          <form class="space-y-5" (ngSubmit)="guardar()">
            <hlm-dialog-header>
              <h3 hlmDialogTitle>Cobertura de {{ tecnico.nombre }}</h3>
              <p hlmDialogDescription>Qué tickets recibe automáticamente.</p>
            </hlm-dialog-header>

            <label class="flex items-center justify-between gap-3 rounded-lg border p-3">
              <span>
                <span class="block text-sm font-medium">Disponible</span>
                <span class="block text-xs text-muted-foreground">Apágalo en vacaciones o licencia: deja de recibir tickets nuevos.</span>
              </span>
              <input type="checkbox" class="size-4 accent-primary" name="disponible" [(ngModel)]="disponible" />
            </label>

            <div class="space-y-2">
              <span hlmLabel>Zonas que cubre</span>
              <p class="text-xs text-muted-foreground">Sin ninguna marcada, cubre todas (útil para desarrollo, que atiende SIGA en cualquier sede).</p>
              <div class="flex flex-wrap gap-2">
                @for (z of zonas(); track z.id) {
                  <label class="flex cursor-pointer items-center gap-2 rounded-lg border px-3 py-1.5 text-sm" [class.border-primary]="zonasElegidas().has(z.id)">
                    <input type="checkbox" class="size-4 accent-primary" [checked]="zonasElegidas().has(z.id)" (change)="alternar(zonasElegidas, z.id)" />
                    {{ z.nombre }}
                  </label>
                }
              </div>
              @if (errores()['zonas']) {
                <p class="text-sm text-destructive">{{ errores()['zonas'] }}</p>
              }
            </div>

            <div class="space-y-3">
              <span hlmLabel>Categorías que atiende</span>
              @for (g of grupos(); track g.titulo) {
                <div class="space-y-1.5">
                  <p class="text-[11px] font-medium tracking-wider text-muted-foreground uppercase">{{ g.titulo }}</p>
                  <div class="grid gap-1.5 sm:grid-cols-2">
                    @for (c of g.items; track c.id) {
                      <label class="flex cursor-pointer items-center gap-2 rounded-md px-2 py-1 text-sm hover:bg-muted/50">
                        <input type="checkbox" class="size-4 accent-primary" [checked]="categoriasElegidas().has(c.id)" (change)="alternar(categoriasElegidas, c.id)" />
                        <span [class.line-through]="!c.estado" [class.text-muted-foreground]="!c.estado">{{ c.nombre }}</span>
                      </label>
                    }
                  </div>
                </div>
              }
              @if (categoriasElegidas().size === 0) {
                <p class="text-xs text-amber-600 dark:text-amber-400">Sin categorías no recibirá tickets automáticos.</p>
              }
              @if (errores()['categorias'] || errores()['tecnico']) {
                <p class="text-sm text-destructive">{{ errores()['categorias'] ?? errores()['tecnico'] }}</p>
              }
            </div>

            <hlm-dialog-footer>
              <button hlmBtn type="button" variant="outline" (click)="editando.set(null)">Cancelar</button>
              <button hlmBtn type="submit" [disabled]="guardando()">{{ guardando() ? 'Guardando...' : 'Guardar cobertura' }}</button>
            </hlm-dialog-footer>
          </form>
        }
      </hlm-dialog-content>
    </hlm-dialog>
  `,
})
export class TecnicosTab {
  private readonly http = inject(ApiService);

  readonly tecnicos = input.required<TecnicoCobertura[]>();
  readonly zonas = input.required<Zona[]>();
  readonly categorias = input.required<Categoria[]>();
  readonly cambio = output<void>();

  readonly editando = signal<TecnicoCobertura | null>(null);
  readonly errores = signal<Record<string, string>>({});
  readonly guardando = signal(false);
  readonly disponible = signal(true);
  readonly zonasElegidas = signal(new Set<number>());
  readonly categoriasElegidas = signal(new Set<number>());

  readonly grupos = computed(() => [
    { titulo: 'Soporte técnico (TK)', items: this.categorias().filter((c) => c.grupo === 'soporte') },
    { titulo: 'SIGA y Apps (SA)', items: this.categorias().filter((c) => c.grupo === 'apps') },
  ]);

  nombresZonas(tecnico: TecnicoCobertura): string[] {
    if (tecnico.zonas.length === 0) {
      return ['Todas'];
    }

    return tecnico.zonas.map((id) => this.zonas().find((z) => z.id === id)?.nombre ?? '—');
  }

  nombresCategorias(tecnico: TecnicoCobertura): string {
    return tecnico.categorias
      .map((id) => this.categorias().find((c) => c.id === id)?.nombre)
      .filter(Boolean)
      .join(', ');
  }

  abrir(tecnico: TecnicoCobertura): void {
    this.errores.set({});
    this.disponible.set(tecnico.disponible);
    this.zonasElegidas.set(new Set(tecnico.zonas));
    this.categoriasElegidas.set(new Set(tecnico.configurado ? tecnico.categorias : []));
    this.editando.set(tecnico);
  }

  alternar(conjunto: typeof this.zonasElegidas, id: number): void {
    conjunto.update((actual) => {
      const nuevo = new Set(actual);
      if (nuevo.has(id)) {
        nuevo.delete(id);
      } else {
        nuevo.add(id);
      }

      return nuevo;
    });
  }

  async guardar(): Promise<void> {
    const tecnico = this.editando();
    if (!tecnico) {
      return;
    }

    this.guardando.set(true);
    const ok = await ejecutarAccion(
      () =>
        this.http.put<{ message: string }>(`${API_CATALOGOS}/tecnicos/${tecnico.id}`, {
          disponible: this.disponible(),
          zonas: [...this.zonasElegidas()],
          categorias: [...this.categoriasElegidas()],
        }),
      this.errores,
    );
    this.guardando.set(false);

    if (ok) {
      this.editando.set(null);
      this.cambio.emit();
    }
  }
}
