import { Component, inject, input, output, signal } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { NgIcon, provideIcons } from '@ng-icons/core';
import { lucideEllipsis, lucideImage, lucideImagePlus, lucidePencil, lucidePower, lucideTrash2 } from '@ng-icons/lucide';
import { HlmBadgeImports } from '@spartan-ng/helm/badge';
import { HlmButtonImports } from '@spartan-ng/helm/button';
import { HlmDialogImports } from '@spartan-ng/helm/dialog';
import { HlmDropdownMenuImports } from '@spartan-ng/helm/dropdown-menu';
import { HlmInputImports } from '@spartan-ng/helm/input';
import { HlmLabelImports } from '@spartan-ng/helm/label';
import { HlmTableImports } from '@spartan-ng/helm/table';
import { ConfirmacionService } from '../../compartido/confirmacion';
import { ApiService, ErrorApi } from '../../nucleo/api.service';
import { avisos } from '../../nucleo/avisos';
import { CONFIGURACION } from '../../nucleo/configuracion';
import { API_CATALOGOS, Herramienta, ejecutarAccion } from './catalogos-soporte.modelo';

/**
 * Programas de acceso remoto (AnyDesk, RustDesk…): se ofrecen al reportar un ticket desde una computadora y en la ficha
 * del equipo. Desactivar uno deja de ofrecerlo, pero los equipos que ya lo tienen lo conservan.
 */
@Component({
  selector: 'nx-herramientas-remotas',
  imports: [NgIcon, FormsModule, HlmBadgeImports, HlmButtonImports, HlmDialogImports, HlmInputImports, HlmLabelImports, HlmTableImports, HlmDropdownMenuImports],
  providers: [provideIcons({ lucideEllipsis, lucideImage, lucideImagePlus, lucidePencil, lucidePower, lucideTrash2 })],
  template: `
    <div class="flex flex-col gap-3 pb-3 sm:flex-row sm:items-center sm:justify-between md:border-b md:px-4 md:py-3">
      <div>
        <h2 class="text-sm font-semibold">Programas de acceso remoto</h2>
        <p class="text-xs text-muted-foreground">Se ofrecen al reportar un ticket desde una computadora y en la ficha del equipo, para que TI pueda conectarse.</p>
      </div>
      <button hlmBtn size="sm" (click)="abrir(null)"><svg class="size-4" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M5 12h14"/><path d="M12 5v14"/></svg><span>Nuevo programa</span></button>
    </div>
    <div hlmTableContainer>
      <table hlmTable>
        <thead hlmTHead>
          <tr hlmTr>
            <th hlmTh>Programa</th>
            <th hlmTh class="text-center">Orden</th>
            <th hlmTh class="text-center">Equipos</th>
            <th hlmTh>Estado</th>
            <th hlmTh class="text-right">Acciones</th>
          </tr>
        </thead>
        <tbody hlmTBody>
          @for (h of herramientas(); track h.id) {
            <tr hlmTr [class.opacity-60]="!h.estado">
              <td hlmTd class="font-medium">
                <span class="flex items-center gap-2">
                  @if (h.icono) {
                    <img [src]="urlIcono(h.icono)" alt="" class="size-6 shrink-0 rounded border bg-white object-contain" loading="lazy" />
                  } @else {
                    <span class="grid size-6 shrink-0 place-items-center rounded border bg-muted text-muted-foreground" title="Sin ícono"><ng-icon name="lucideImage" size="12" /></span>
                  }
                  {{ h.nombre }}
                </span>
              </td>
              <td hlmTd class="text-center text-xs tabular-nums">{{ h.orden }}</td>
              <td hlmTd class="text-center text-xs tabular-nums" [class.text-muted-foreground]="!h.equiposCount" title="Equipos que tienen guardado su ID">{{ h.equiposCount }}</td>
              <td hlmTd>
                <span hlmBadge [variant]="h.estado ? 'default' : 'secondary'">{{ h.estado ? 'Activo' : 'Inactivo' }}</span>
              </td>
              <td hlmTd class="text-right">
                <button hlmBtn size="icon-sm" variant="ghost" [hlmDropdownMenuTrigger]="acciones" align="end" [attr.aria-label]="'Acciones de ' + h.nombre" title="Acciones">
                  <ng-icon name="lucideEllipsis" />
                </button>
                <ng-template #acciones>
                  <hlm-dropdown-menu class="w-52">
                    <button hlmDropdownMenuItem (click)="abrir(h)"><ng-icon name="lucidePencil" />Editar</button>
                    <button hlmDropdownMenuItem (click)="cambiarEstado(h)"><ng-icon name="lucidePower" />{{ h.estado ? 'Desactivar' : 'Activar' }}</button>
                    <hlm-dropdown-menu-separator />
                    <button hlmDropdownMenuItem variant="destructive" [disabled]="h.equiposCount > 0" (click)="eliminar(h)"><ng-icon name="lucideTrash2" /><span class="flex flex-col"><span>Eliminar</span>@if (h.equiposCount > 0) {<span class="text-xs font-normal text-muted-foreground">Lo usan equipos: desactívalo</span>}</span></button>
                  </hlm-dropdown-menu>
                </ng-template>
              </td>
            </tr>
          } @empty {
            <tr hlmTr>
              <td hlmTd colspan="5" class="py-8 text-center text-muted-foreground">Aún no hay programas.</td>
            </tr>
          }
        </tbody>
      </table>
    </div>

    <hlm-dialog [state]="editando() ? 'open' : 'closed'" (closed)="editando.set(null)">
      <hlm-dialog-content *hlmDialogPortal="let ctx" class="sm:max-w-sm">
        <form class="space-y-4" (ngSubmit)="guardar()">
          <hlm-dialog-header>
            <h3 hlmDialogTitle>{{ editando() === 'nuevo' ? 'Nuevo programa' : 'Editar programa' }}</h3>
          </hlm-dialog-header>
          <div class="space-y-1.5">
            <label hlmLabel for="herramienta-nombre">Nombre</label>
            <input hlmInput id="herramienta-nombre" name="nombre" class="w-full" maxlength="50" placeholder="Ej.: Chrome Remote Desktop" [(ngModel)]="nombre" />
            @if (errores()['nombre']) {
              <p class="text-sm text-destructive">{{ errores()['nombre'] }}</p>
            }
          </div>
          <div class="space-y-1.5">
            <label hlmLabel for="herramienta-orden">Orden</label>
            <input hlmInput id="herramienta-orden" name="orden" type="number" min="0" max="999" class="w-28" [(ngModel)]="orden" />
            <p class="text-xs text-muted-foreground">El primero es el que se propone al reportar un ticket.</p>
            @if (errores()['orden']) {
              <p class="text-sm text-destructive">{{ errores()['orden'] }}</p>
            }
          </div>
          <label class="flex items-center gap-2 text-sm">
            <input type="checkbox" class="size-4 accent-primary" name="estado" [(ngModel)]="estado" /> Activo (se ofrece al elegir)
          </label>
          @if (errores()['estado']) {
            <p class="text-sm text-destructive">{{ errores()['estado'] }}</p>
          }
          <!-- Ícono: al editar se guarda al momento; al crear se elige ahora y se sube al guardar el programa -->
          <div class="space-y-1.5 border-t pt-4">
            <span hlmLabel>Ícono</span>
            <div class="flex items-center gap-4">
              @if (iconoVisible(); as url) {
                <img [src]="url" alt="Ícono del programa" class="size-14 rounded-lg border bg-white object-contain" />
              } @else {
                <span class="grid size-14 place-items-center rounded-lg border border-dashed text-muted-foreground"><ng-icon name="lucideImage" size="22" /></span>
              }
              <div class="flex flex-col gap-2">
                <button hlmBtn type="button" variant="outline" size="sm" [disabled]="subiendoIcono() || guardando()" (click)="selectorIcono.click()">
                  <ng-icon name="lucideImagePlus" />{{ subiendoIcono() ? 'Subiendo...' : iconoVisible() ? 'Cambiar ícono' : herramientaEditada() ? 'Subir ícono' : 'Elegir ícono' }}
                </button>
                <input #selectorIcono type="file" accept="image/jpeg,image/png,image/webp" class="hidden" (change)="elegirIcono($event)" />
                @if (iconoVisible()) {
                  <button hlmBtn type="button" variant="ghost" size="sm" class="text-destructive hover:text-destructive" [disabled]="subiendoIcono()" (click)="quitarIcono()">
                    <ng-icon name="lucideTrash2" />Quitar ícono
                  </button>
                }
                <p class="text-xs text-muted-foreground">JPG, PNG o WEBP de hasta 2 MB. {{ herramientaEditada() ? 'Se guarda al momento.' : 'Se guarda con el programa.' }}</p>
              </div>
            </div>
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
export class HerramientasTab {
  private readonly http = inject(ApiService);
  private readonly confirmacion = inject(ConfirmacionService);
  private readonly apiUrl = inject(CONFIGURACION).apiUrl;

  readonly herramientas = input.required<Herramienta[]>();
  readonly cambio = output<void>();

  readonly editando = signal<Herramienta | 'nuevo' | null>(null);
  readonly errores = signal<Record<string, string>>({});
  readonly guardando = signal(false);
  readonly nombre = signal('');
  readonly orden = signal(0);
  readonly estado = signal(true);
  /** El programa que se edita, con su ícono al día (el ícono se sube o se quita al momento, no al guardar) */
  readonly herramientaEditada = signal<Herramienta | null>(null);
  readonly subiendoIcono = signal(false);
  /** El ícono elegido al crear el programa: se sube apenas se guarda */
  readonly iconoPendiente = signal<File | null>(null);
  readonly vistaPrevia = signal<string | null>(null);

  /** Lo que se ve en el diálogo: el ícono guardado (al editar) o el elegido (al crear) */
  iconoVisible(): string | null {
    const editada = this.herramientaEditada();
    if (editada) {
      return editada.icono ? this.urlIcono(editada.icono) : null;
    }

    return this.vistaPrevia();
  }

  urlIcono(ruta: string): string {
    return `${this.apiUrl}${ruta}`;
  }

  abrir(herramienta: Herramienta | null): void {
    this.errores.set({});
    this.herramientaEditada.set(herramienta);
    this.elegirIconoPendiente(null);
    this.nombre.set(herramienta?.nombre ?? '');
    this.orden.set(herramienta?.orden ?? Math.max(0, ...this.herramientas().filter((h) => h.orden < 99).map((h) => h.orden)) + 1);
    this.estado.set(herramienta?.estado ?? true);
    this.editando.set(herramienta ?? 'nuevo');
  }

  async guardar(): Promise<void> {
    const editando = this.editando();
    if (!editando) {
      return;
    }

    const datos = { nombre: this.nombre(), orden: this.orden(), estado: this.estado() };
    this.guardando.set(true);
    const ok = await ejecutarAccion(async () => {
      if (editando !== 'nuevo') {
        return this.http.put<{ message: string }>(`${API_CATALOGOS}/herramientas-remotas/${editando.id}`, datos);
      }
      const creado = await this.http.post<{ id: number; message: string }>(`${API_CATALOGOS}/herramientas-remotas`, datos);
      const icono = this.iconoPendiente();
      if (icono) {
        await this.subirIconoCreado(creado.id, icono);
      }

      return creado;
    }, this.errores);
    this.guardando.set(false);

    if (ok) {
      this.editando.set(null);
      this.elegirIconoPendiente(null);
      this.cambio.emit();
    }
  }

  /** Al crear: el ícono se guarda con el programa */
  elegirIconoPendiente(archivo: File | null): void {
    const anterior = this.vistaPrevia();
    if (anterior) {
      URL.revokeObjectURL(anterior);
    }
    this.iconoPendiente.set(archivo);
    this.vistaPrevia.set(archivo ? URL.createObjectURL(archivo) : null);
  }

  async elegirIcono(evento: Event): Promise<void> {
    const entrada = evento.target as HTMLInputElement;
    const archivo = entrada.files?.[0];
    entrada.value = '';
    const editada = this.herramientaEditada();
    if (archivo && !editada) {
      this.elegirIconoPendiente(archivo);
    } else if (archivo && editada) {
      await this.cambiarIcono(async () => {
        const icono = await this.subirIcono(editada.id, archivo);
        this.herramientaEditada.set({ ...editada, icono });
      });
    }
  }

  async quitarIcono(): Promise<void> {
    const editada = this.herramientaEditada();
    if (!editada) {
      this.elegirIconoPendiente(null);
      return;
    }
    await this.cambiarIcono(async () => {
      await this.http.delete<{ message: string }>(`${API_CATALOGOS}/herramientas-remotas/${editada.id}/icono`);
      this.herramientaEditada.set({ ...editada, icono: null });
    });
  }

  private async subirIcono(id: number, archivo: File): Promise<string> {
    const envio = new FormData();
    envio.append('icono', archivo);

    return (await this.http.post<{ icono: string }>(`${API_CATALOGOS}/herramientas-remotas/${id}/icono`, envio)).icono;
  }

  /**
   * El programa ya quedó creado: si el ícono falla (formato, tamaño) se avisa, pero no se deshace la creación; se puede
   * subir otro al editarlo.
   */
  private async subirIconoCreado(id: number, archivo: File): Promise<void> {
    try {
      await this.subirIcono(id, archivo);
    } catch (error) {
      this.avisarErrorIcono(error);
    }
  }

  /** Sin aviso de éxito: el ícono se ve cambiar en la misma ventana; los errores sí */
  private async cambiarIcono(pedido: () => Promise<void>): Promise<void> {
    this.subiendoIcono.set(true);
    try {
      await pedido();
      this.cambio.emit();
    } catch (error) {
      this.avisarErrorIcono(error);
    } finally {
      this.subiendoIcono.set(false);
    }
  }

  /** El motivo exacto (formato, tamaño) viene en el campo "icono" */
  private avisarErrorIcono(error: unknown): void {
    const errorApi = ErrorApi.desde(error);
    avisos.error(errorApi.errores['icono'] ? new ErrorApi(errorApi.estado, errorApi.errores['icono']) : errorApi);
  }

  async cambiarEstado(herramienta: Herramienta): Promise<void> {
    if (await ejecutarAccion(() => this.http.patch<{ message: string }>(`${API_CATALOGOS}/herramientas-remotas/${herramienta.id}/estado`))) {
      this.cambio.emit();
    }
  }

  async eliminar(herramienta: Herramienta): Promise<void> {
    const confirmado = await this.confirmacion.pedir({
      titulo: 'Eliminar programa',
      mensaje: `¿Eliminar "${herramienta.nombre}"? Esta acción no se puede deshacer.`,
      textoConfirmar: 'Eliminar',
      peligroso: true,
    });

    if (confirmado && (await ejecutarAccion(() => this.http.delete<{ message: string }>(`${API_CATALOGOS}/herramientas-remotas/${herramienta.id}`)))) {
      this.cambio.emit();
    }
  }
}
