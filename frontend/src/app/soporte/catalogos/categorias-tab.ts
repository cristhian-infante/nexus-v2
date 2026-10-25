import { Component, inject, input, output, signal } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { NgIcon, provideIcons } from '@ng-icons/core';
import { HlmBadgeImports } from '@spartan-ng/helm/badge';
import { HlmButtonImports } from '@spartan-ng/helm/button';
import { HlmDialogImports } from '@spartan-ng/helm/dialog';
import { HlmInputImports } from '@spartan-ng/helm/input';
import { HlmLabelImports } from '@spartan-ng/helm/label';
import { HlmTableImports } from '@spartan-ng/helm/table';
import { ConfirmacionService } from '../../compartido/confirmacion';
import { ApiService } from '../../nucleo/api.service';
import { API_CATALOGOS, Categoria, ICONOS_CATEGORIA, ICONOS_LUCIDE, OpcionesCatalogo, ejecutarAccion } from './catalogos-soporte.modelo';
import { SelectorBuscable } from '../../compartido/selector-buscable';

/** Lo que el usuario elige al reportar. El tipo decide el prefijo (TK- o SA-) y quién lo atiende. */
@Component({
  selector: 'nx-categorias-soporte',
  imports: [SelectorBuscable, FormsModule, NgIcon, HlmBadgeImports, HlmButtonImports, HlmDialogImports, HlmInputImports, HlmLabelImports, HlmTableImports],
  providers: [provideIcons(ICONOS_LUCIDE)],
  template: `
    <div class="flex flex-col gap-3 pb-3 sm:flex-row sm:items-center sm:justify-between md:border-b md:px-4 md:py-3">
      <div>
        <h2 class="text-sm font-semibold">Categorías</h2>
        <p class="text-xs text-muted-foreground">Lo que el usuario elige al reportar. El tipo decide el prefijo (TK- o SA-) y quién lo atiende.</p>
      </div>
      <button hlmBtn size="sm" (click)="abrir(null)"><svg class="size-4" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M5 12h14"/><path d="M12 5v14"/></svg><span>Nueva categoría</span></button>
    </div>
    <div hlmTableContainer>
      <table hlmTable>
        <thead hlmTHead>
          <tr hlmTr>
            <th hlmTh>Categoría</th>
            <th hlmTh>Tipo</th>
            <th hlmTh class="hidden md:table-cell">Pregunta adicional</th>
            <th hlmTh class="hidden md:table-cell">Prioridad</th>
            <th hlmTh class="text-center">Tickets</th>
            <th hlmTh>Estado</th>
            <th hlmTh class="text-right">Acciones</th>
          </tr>
        </thead>
        <tbody hlmTBody>
          @for (c of categorias(); track c.id) {
            <tr hlmTr [class.opacity-60]="!c.estado">
              <td hlmTd>
                <div class="flex items-center gap-3">
                  <span class="flex size-8 shrink-0 items-center justify-center rounded-lg bg-primary/10 text-primary">
                    <ng-icon [name]="icono(c.icono)" size="16" />
                  </span>
                  <div class="min-w-0">
                    <p class="font-medium">{{ c.nombre }}</p>
                    @if (c.descripcion) {
                      <p class="max-w-xs truncate text-xs text-muted-foreground">{{ c.descripcion }}</p>
                    }
                  </div>
                </div>
              </td>
              <td hlmTd>
                <span hlmBadge variant="outline" class="font-mono text-[11px]">{{ c.grupo === 'apps' ? 'SA' : 'TK' }}</span>
                <span class="ml-1 text-xs text-muted-foreground">{{ c.grupoEtiqueta }}</span>
              </td>
              <td hlmTd class="hidden text-xs md:table-cell">{{ c.preguntaEtiqueta ?? '—' }}</td>
              <td hlmTd class="hidden text-xs md:table-cell">{{ c.prioridadEtiqueta }}</td>
              <td hlmTd class="text-center text-xs tabular-nums" [class.text-muted-foreground]="!c.ticketsCount">{{ c.ticketsCount }}</td>
              <td hlmTd>
                <span hlmBadge [variant]="c.estado ? 'default' : 'secondary'">{{ c.estado ? 'Activa' : 'Inactiva' }}</span>
              </td>
              <td hlmTd class="space-x-1 text-right whitespace-nowrap">
                <button hlmBtn size="icon-sm" variant="ghost" title="Editar" (click)="abrir(c)"><svg class="size-4" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M21.17 6.81a1 1 0 0 0-3.99-3.99L3.84 16.17a2 2 0 0 0-.5.83l-1.32 4.35a.5.5 0 0 0 .62.62l4.35-1.32a2 2 0 0 0 .83-.5z"/><path d="m15 5 4 4"/></svg><span class="sr-only">Editar</span></button>
                <button hlmBtn (click)="cambiarEstado(c)" size="icon-sm" variant="ghost" [title]="c.estado ? 'Desactivar' : 'Activar'"><span class="contents" [class]="c.estado ? 'text-emerald-600 dark:text-emerald-400' : 'text-muted-foreground'"><svg class="size-4" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M12 2v10"/><path d="M18.4 6.6a9 9 0 1 1-12.77.04"/></svg></span><span class="sr-only">{{ c.estado ? 'Desactivar' : 'Activar' }}</span></button>
                <button
                  hlmBtn
                  size="icon-sm"
                  variant="ghost"
                  class="text-destructive hover:text-destructive"
                  [disabled]="c.ticketsCount > 0"
                  [title]="c.ticketsCount > 0 ? 'Tiene ' + c.ticketsCount + ' tickets: desactívala en lugar de eliminarla' : 'Eliminar'"
                  (click)="eliminar(c)"
                ><svg class="size-4" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M10 11v6"/><path d="M14 11v6"/><path d="M19 6v14a2 2 0 0 1-2 2H7a2 2 0 0 1-2-2V6"/><path d="M3 6h18"/><path d="M8 6V4a2 2 0 0 1 2-2h4a2 2 0 0 1 2 2v2"/></svg><span class="sr-only">Eliminar</span></button>
              </td>
            </tr>
          } @empty {
            <tr hlmTr>
              <td hlmTd colspan="7" class="py-8 text-center text-muted-foreground">Aún no hay categorías.</td>
            </tr>
          }
        </tbody>
      </table>
    </div>

    <hlm-dialog [state]="editando() ? 'open' : 'closed'" (closed)="editando.set(null)">
      <hlm-dialog-content *hlmDialogPortal="let ctx" class="max-h-[90vh] overflow-y-auto sm:max-w-lg">
        <form class="space-y-4" (ngSubmit)="guardar()">
          <hlm-dialog-header>
            <h3 hlmDialogTitle>{{ editando() === 'nueva' ? 'Nueva categoría' : 'Editar categoría' }}</h3>
            <p hlmDialogDescription>Así la verá el usuario al reportar un problema.</p>
          </hlm-dialog-header>

          <div class="space-y-1.5">
            <label hlmLabel for="cat-nombre">Nombre</label>
            <input hlmInput id="cat-nombre" name="nombre" class="w-full" maxlength="100" [(ngModel)]="nombre" />
            @if (errores()['nombre']) {
              <p class="text-sm text-destructive">{{ errores()['nombre'] }}</p>
            }
          </div>
          <div class="space-y-1.5">
            <label hlmLabel for="cat-descripcion">Descripción</label>
            <input hlmInput id="cat-descripcion" name="descripcion" class="w-full" maxlength="255" [(ngModel)]="descripcion" />
            @if (errores()['descripcion']) {
              <p class="text-sm text-destructive">{{ errores()['descripcion'] }}</p>
            } @else {
              <p class="text-xs text-muted-foreground">Una línea con ejemplos, para que el usuario la reconozca.</p>
            }
          </div>

          <div class="grid gap-4 sm:grid-cols-2">
            <div class="space-y-1.5">
              <label hlmLabel for="cat-grupo">Tipo</label>
              <select id="cat-grupo" name="grupo" class="h-9 w-full rounded-md border bg-background px-2 text-sm" [(ngModel)]="grupo">
                @for (o of opciones().grupos; track o.value) {
                  <option [value]="o.value">{{ o.label }}</option>
                }
              </select>
              @if (errores()['grupo']) {
                <p class="text-sm text-destructive">{{ errores()['grupo'] }}</p>
              }
            </div>
            <div class="space-y-1.5">
              <label hlmLabel for="cat-prioridad">Prioridad por defecto</label>
              <select id="cat-prioridad" name="prioridadDefecto" class="h-9 w-full rounded-md border bg-background px-2 text-sm" [(ngModel)]="prioridadDefecto">
                @for (o of opciones().prioridades; track o.value) {
                  <option [value]="o.value">{{ o.label }}</option>
                }
              </select>
              @if (errores()['prioridadDefecto']) {
                <p class="text-sm text-destructive">{{ errores()['prioridadDefecto'] }}</p>
              }
            </div>
            <div class="space-y-1.5">
              <label hlmLabel for="cat-pregunta">Pregunta adicional</label>
              <select id="cat-pregunta" name="pregunta" class="h-9 w-full rounded-md border bg-background px-2 text-sm" [(ngModel)]="pregunta">
                <option value="">Ninguna</option>
                @for (o of opciones().preguntas; track o.value) {
                  <option [value]="o.value">{{ o.label }}</option>
                }
              </select>
              <p class="text-xs text-muted-foreground">Qué se pregunta de más al elegirla.</p>
            </div>
            <div class="space-y-1.5">
              <label hlmLabel for="cat-orden">Orden</label>
              <input hlmInput id="cat-orden" name="orden" type="number" min="0" max="999" class="w-full" [(ngModel)]="orden" />
              @if (errores()['orden']) {
                <p class="text-sm text-destructive">{{ errores()['orden'] }}</p>
              } @else {
                <p class="text-xs text-muted-foreground">Menor primero. «Otros» conviene al final (99).</p>
              }
            </div>
          </div>

          <div class="space-y-1.5">
            <span hlmLabel>Ícono</span>
            <div class="grid grid-cols-8 gap-1.5">
              @for (nombreIcono of opciones().iconos; track nombreIcono) {
                <button
                  type="button"
                  class="flex aspect-square items-center justify-center rounded-lg border transition"
                  [class]="iconoElegido() === nombreIcono ? 'border-primary bg-primary text-primary-foreground' : 'hover:border-primary/40 hover:bg-muted'"
                  [title]="nombreIcono"
                  [attr.aria-pressed]="iconoElegido() === nombreIcono"
                  (click)="iconoElegido.set(nombreIcono)"
                >
                  <ng-icon [name]="icono(nombreIcono)" size="16" />
                </button>
              }
            </div>
            @if (errores()['icono']) {
              <p class="text-sm text-destructive">{{ errores()['icono'] }}</p>
            }
          </div>

          <label class="flex items-center justify-between gap-3 rounded-lg border p-3">
            <span>
              <span class="block text-sm font-medium">Activa</span>
              <span class="block text-xs text-muted-foreground">Inactiva deja de ofrecerse, sin tocar sus tickets.</span>
            </span>
            <input type="checkbox" class="size-4 accent-primary" name="estado" [(ngModel)]="estado" />
          </label>

          <hlm-dialog-footer>
            <button hlmBtn type="button" variant="outline" (click)="editando.set(null)">Cancelar</button>
            <button hlmBtn type="submit" [disabled]="guardando()">
              {{ guardando() ? 'Guardando...' : editando() === 'nueva' ? 'Crear categoría' : 'Guardar cambios' }}
            </button>
          </hlm-dialog-footer>
        </form>
      </hlm-dialog-content>
    </hlm-dialog>
  `,
})
export class CategoriasTab {
  private readonly http = inject(ApiService);
  private readonly confirmacion = inject(ConfirmacionService);

  readonly categorias = input.required<Categoria[]>();
  readonly opciones = input.required<OpcionesCatalogo>();
  /** Pide recargar los catálogos después de un cambio */
  readonly cambio = output<void>();

  readonly editando = signal<Categoria | 'nueva' | null>(null);
  readonly errores = signal<Record<string, string>>({});
  readonly guardando = signal(false);

  readonly nombre = signal('');
  readonly descripcion = signal('');
  readonly grupo = signal('soporte');
  readonly pregunta = signal('');
  readonly prioridadDefecto = signal('media');
  readonly iconoElegido = signal('tag');
  readonly orden = signal(50);
  readonly estado = signal(true);

  icono(nombre: string): string {
    return ICONOS_CATEGORIA[nombre] ?? 'lucideTag';
  }

  abrir(categoria: Categoria | null): void {
    this.errores.set({});
    this.nombre.set(categoria?.nombre ?? '');
    this.descripcion.set(categoria?.descripcion ?? '');
    this.grupo.set(categoria?.grupo ?? 'soporte');
    this.pregunta.set(categoria?.pregunta ?? '');
    this.prioridadDefecto.set(categoria?.prioridadDefecto ?? 'media');
    this.iconoElegido.set(categoria?.icono ?? 'tag');
    this.orden.set(categoria?.orden ?? 50);
    this.estado.set(categoria?.estado ?? true);
    this.editando.set(categoria ?? 'nueva');
  }

  async guardar(): Promise<void> {
    const editando = this.editando();
    if (!editando) {
      return;
    }

    const datos = {
      nombre: this.nombre(),
      descripcion: this.descripcion() || null,
      grupo: this.grupo(),
      pregunta: this.pregunta() || null,
      prioridadDefecto: this.prioridadDefecto(),
      icono: this.iconoElegido(),
      orden: Number(this.orden()),
      estado: this.estado(),
    };

    this.guardando.set(true);
    const ok = await ejecutarAccion(
      () =>
        editando === 'nueva'
          ? this.http.post<{ message: string }>(`${API_CATALOGOS}/categorias`, datos)
          : this.http.put<{ message: string }>(`${API_CATALOGOS}/categorias/${editando.id}`, datos),
      this.errores,
    );
    this.guardando.set(false);

    if (ok) {
      this.editando.set(null);
      this.cambio.emit();
    }
  }

  async cambiarEstado(categoria: Categoria): Promise<void> {
    if (await ejecutarAccion(() => this.http.patch<{ message: string }>(`${API_CATALOGOS}/categorias/${categoria.id}/estado`))) {
      this.cambio.emit();
    }
  }

  async eliminar(categoria: Categoria): Promise<void> {
    const confirmado = await this.confirmacion.pedir({
      titulo: 'Eliminar categoría',
      mensaje: `¿Eliminar "${categoria.nombre}"? Esta acción no se puede deshacer.`,
      textoConfirmar: 'Eliminar',
      peligroso: true,
    });

    if (confirmado && (await ejecutarAccion(() => this.http.delete<{ message: string }>(`${API_CATALOGOS}/categorias/${categoria.id}`)))) {
      this.cambio.emit();
    }
  }
}
