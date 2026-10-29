import { Component, OnInit, computed, inject, output, signal } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { NgIcon, provideIcons } from '@ng-icons/core';
import { lucideBot, lucideEllipsis, lucideKeyRound, lucideLaptop, lucidePencil, lucidePlus, lucidePower, lucideTrash2 } from '@ng-icons/lucide';
import { HlmButtonImports } from '@spartan-ng/helm/button';
import { HlmDialogImports } from '@spartan-ng/helm/dialog';
import { HlmDropdownMenuImports } from '@spartan-ng/helm/dropdown-menu';
import { HlmInputImports } from '@spartan-ng/helm/input';
import { HlmLabelImports } from '@spartan-ng/helm/label';
import { ConfirmacionService } from '../../compartido/confirmacion';
import { ApiService } from '../../nucleo/api.service';
import { avisos } from '../../nucleo/avisos';
import { API_CATALOGOS, ejecutarAccion } from './catalogos-soporte.modelo';

type TipoOpcion = 'licencia' | 'ia' | 'equipo';

interface OpcionSolicitud {
  id: number;
  tipo: TipoOpcion;
  clave: string;
  nombre: string;
  orden: number;
  activo: boolean;
  usos: number;
  /** Viene desde el inicio de Nexus (la usa la v1): se desactiva, no se elimina */
  deSiempre: boolean;
}

const API = `${API_CATALOGOS}/opciones-solicitud`;

const GRUPOS: { tipo: TipoOpcion; titulo: string; descripcion: string; icono: string; ejemplo: string }[] = [
  { tipo: 'licencia', titulo: 'Licencias', descripcion: 'Se piden junto con la cuenta de correo.', icono: 'lucideKeyRound', ejemplo: 'Microsoft Fabric' },
  { tipo: 'ia', titulo: 'Herramientas de IA', descripcion: 'Cuentas de inteligencia artificial.', icono: 'lucideBot', ejemplo: 'Perplexity' },
  { tipo: 'equipo', titulo: 'Equipos', descripcion: 'Equipos que se entregan del inventario.', icono: 'lucideLaptop', ejemplo: 'Monitor adicional' },
];

/**
 * Qué se puede pedir en una solicitud: licencias, herramientas de IA y equipos. Agregar o desactivar
 * una opción aplica al instante en el formulario; las solicitudes ya hechas la siguen mostrando.
 */
@Component({
  selector: 'nx-opciones-solicitud',
  imports: [FormsModule, NgIcon, HlmButtonImports, HlmDialogImports, HlmInputImports, HlmLabelImports, HlmDropdownMenuImports],
  providers: [provideIcons({ lucideBot, lucideEllipsis, lucideKeyRound, lucideLaptop, lucidePencil, lucidePlus, lucidePower, lucideTrash2 })],
  template: `
    <div class="pb-3 md:border-b md:px-4 md:py-3">
      <h2 class="text-sm font-semibold">Opciones de solicitudes</h2>
      <p class="text-xs text-muted-foreground">
        Lo que se puede marcar al pedir una solicitud. Una opción desactivada ya no se ofrece, pero las solicitudes que la pidieron la siguen mostrando.
      </p>
    </div>

    @if (opciones(); as lista) {
      <div class="grid divide-y lg:grid-cols-3 lg:divide-x lg:divide-y-0">
        @for (g of grupos; track g.tipo) {
          <section class="flex flex-col">
            <div class="flex items-start justify-between gap-2 px-4 pt-4 pb-2">
              <div class="flex items-start gap-2.5">
                <span class="grid size-8 shrink-0 place-items-center rounded-lg bg-primary/10 text-primary"><ng-icon [name]="g.icono" size="16" /></span>
                <div>
                  <h3 class="text-sm font-semibold">{{ g.titulo }}</h3>
                  <p class="text-xs text-muted-foreground">{{ g.descripcion }}</p>
                </div>
              </div>
              <button hlmBtn size="sm" variant="outline" (click)="abrir(null, g.tipo)"><ng-icon name="lucidePlus" />Agregar</button>
            </div>
            <ul class="flex-1 px-2 pb-3">
              @for (o of porTipo()[g.tipo]; track o.id) {
                <li class="flex items-center gap-2 rounded-lg px-2 py-2 hover:bg-muted/50" [class.opacity-55]="!o.activo">
                  <div class="min-w-0 flex-1">
                    <p class="truncate text-sm font-medium">{{ o.nombre }}</p>
                    <p class="text-xs text-muted-foreground">
                      {{ o.usos === 0 ? 'Sin solicitudes' : o.usos === 1 ? '1 solicitud' : o.usos + ' solicitudes' }}{{ o.activo ? '' : ' · desactivada' }}
                    </p>
                  </div>
                  <button hlmBtn size="icon-sm" variant="ghost" [hlmDropdownMenuTrigger]="acciones" align="end" [attr.aria-label]="'Acciones de ' + o.nombre" title="Acciones">
                    <ng-icon name="lucideEllipsis" />
                  </button>
                  <ng-template #acciones>
                    <hlm-dropdown-menu class="w-48">
                      <button hlmDropdownMenuItem (click)="abrir(o, o.tipo)"><ng-icon name="lucidePencil" />Editar</button>
                      <button hlmDropdownMenuItem (click)="cambiarEstado(o)"><ng-icon name="lucidePower" />{{ o.activo ? 'Desactivar' : 'Activar' }}</button>
                      <hlm-dropdown-menu-separator />
                      <button hlmDropdownMenuItem variant="destructive" [disabled]="o.deSiempre || o.usos > 0" (click)="eliminar(o)"><ng-icon name="lucideTrash2" /><span class="flex flex-col"><span>Eliminar</span>@if (o.deSiempre || o.usos > 0) {<span class="text-xs font-normal text-muted-foreground">{{ (o.deSiempre ? 'Viene desde el inicio: desactívala' : 'Ya se pidió: desactívala') }}</span>}</span></button>
                    </hlm-dropdown-menu>
                  </ng-template>
                </li>
              } @empty {
                <li class="px-2 py-6 text-center text-sm text-muted-foreground">Aún no hay opciones.</li>
              }
            </ul>
          </section>
        }
      </div>
    } @else {
      <div class="h-48 animate-pulse bg-muted/40"></div>
    }

    <hlm-dialog [state]="editando() ? 'open' : 'closed'" (closed)="editando.set(null)">
      <hlm-dialog-content *hlmDialogPortal="let ctx" class="sm:max-w-sm">
        <form class="space-y-4" (ngSubmit)="guardar()">
          <hlm-dialog-header>
            <h3 hlmDialogTitle>{{ editando() === 'nueva' ? 'Agregar a ' + grupoActual().titulo.toLowerCase() : 'Editar opción' }}</h3>
          </hlm-dialog-header>
          <div class="space-y-1.5">
            <label hlmLabel for="opcion-nombre">Nombre</label>
            <input hlmInput id="opcion-nombre" name="nombre" class="w-full" maxlength="100" [placeholder]="'Ej.: ' + grupoActual().ejemplo" [(ngModel)]="nombre" />
            @if (errores()['nombre']) {
              <p class="text-sm text-destructive">{{ errores()['nombre'] }}</p>
            }
          </div>
          <div class="space-y-1.5">
            <label hlmLabel for="opcion-orden">Orden</label>
            <input hlmInput id="opcion-orden" name="orden" type="number" min="0" class="w-28" [(ngModel)]="orden" />
            <p class="text-xs text-muted-foreground">Las de menor número salen primero en el formulario.</p>
          </div>
          <label class="flex items-center gap-2 text-sm">
            <input type="checkbox" class="size-4 accent-primary" name="activo" [(ngModel)]="activo" /> Se ofrece en las solicitudes nuevas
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
export class OpcionesSolicitudTab implements OnInit {
  private readonly http = inject(ApiService);
  private readonly confirmacion = inject(ConfirmacionService);

  /** Avisa al contenedor (para el contador de la pestaña) */
  readonly cambio = output<number>();

  protected readonly grupos = GRUPOS;
  readonly opciones = signal<OpcionSolicitud[] | null>(null);
  readonly porTipo = computed(() => {
    const grupos: Record<TipoOpcion, OpcionSolicitud[]> = { licencia: [], ia: [], equipo: [] };
    for (const o of this.opciones() ?? []) {
      grupos[o.tipo].push(o);
    }

    return grupos;
  });

  readonly editando = signal<OpcionSolicitud | 'nueva' | null>(null);
  readonly tipo = signal<TipoOpcion>('licencia');
  readonly grupoActual = computed(() => GRUPOS.find((g) => g.tipo === this.tipo())!);
  readonly errores = signal<Record<string, string>>({});
  readonly guardando = signal(false);
  nombre = '';
  orden: number | null = null;
  activo = true;

  ngOnInit(): void {
    this.cargar();
  }

  async cargar(): Promise<void> {
    try {
      const opciones = await this.http.get<OpcionSolicitud[]>(API);
      this.opciones.set(opciones);
      this.cambio.emit(opciones.length);
    } catch (error) {
      avisos.error(error);
    }
  }

  abrir(opcion: OpcionSolicitud | null, tipo: TipoOpcion): void {
    this.errores.set({});
    this.tipo.set(tipo);
    this.nombre = opcion?.nombre ?? '';
    this.orden = opcion?.orden ?? null;
    this.activo = opcion?.activo ?? true;
    this.editando.set(opcion ?? 'nueva');
  }

  async guardar(): Promise<void> {
    const editando = this.editando();
    if (!editando) {
      return;
    }
    const datos = { tipo: this.tipo(), nombre: this.nombre, orden: this.orden, activo: this.activo };
    this.guardando.set(true);
    const ok = await ejecutarAccion(
      () => (editando === 'nueva' ? this.http.post(API, datos) : this.http.put(`${API}/${editando.id}`, datos)),
      this.errores,
    );
    this.guardando.set(false);
    if (ok) {
      this.editando.set(null);
      this.cargar();
    }
  }

  async cambiarEstado(opcion: OpcionSolicitud): Promise<void> {
    if (await ejecutarAccion(() => this.http.patch(`${API}/${opcion.id}/estado`))) {
      this.cargar();
    }
  }

  async eliminar(opcion: OpcionSolicitud): Promise<void> {
    const confirmado = await this.confirmacion.pedir({
      titulo: `Eliminar ${opcion.nombre}`,
      mensaje: 'Nadie la pidió todavía, así que se elimina del todo.',
      textoConfirmar: 'Eliminar',
      peligroso: true,
    });
    if (confirmado && (await ejecutarAccion(() => this.http.delete(`${API}/${opcion.id}`)))) {
      this.cargar();
    }
  }
}
