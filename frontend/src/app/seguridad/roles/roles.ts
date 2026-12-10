import { DatePipe } from '@angular/common';
import { Component, OnInit, computed, inject, signal } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { NgIcon, provideIcons } from '@ng-icons/core';
import { lucideCrown, lucideEllipsis, lucideShieldCheck, lucideTrash2, lucideUsers } from '@ng-icons/lucide';
import { HlmBadgeImports } from '@spartan-ng/helm/badge';
import { HlmButtonImports } from '@spartan-ng/helm/button';
import { HlmDialogImports } from '@spartan-ng/helm/dialog';
import { HlmDropdownMenuImports } from '@spartan-ng/helm/dropdown-menu';
import { HlmInputImports } from '@spartan-ng/helm/input';
import { HlmLabelImports } from '@spartan-ng/helm/label';
import { HlmTableImports } from '@spartan-ng/helm/table';
import { ConfirmacionService } from '../../compartido/confirmacion';
import { ListadoServidor } from '../../compartido/listado';
import { OrdenColumna } from '../../compartido/orden-columna';
import { Paginacion } from '../../compartido/paginacion';
import { ApiService, ErrorApi, Pagina } from '../../nucleo/api.service';
import { avisos } from '../../nucleo/avisos';
import { SesionService } from '../../nucleo/sesion.service';
import { GrupoPermisos, Permiso, SubgrupoPermisos, construirArbol, estadoDe, filtrarArbol, idsDe } from './matriz-permisos';
import { nombreApp } from '../../nucleo/marca';
import { conservarEnUrl } from '../../compartido/listado-en-url';

export interface FilaRol {
  id: number;
  nombre: string;
  permisos: number[];
  usuarios: number;
  /** Rol del sistema (Super Administrador): no se elimina, no se renombra ni pierde permisos */
  protegido: boolean;
  creadoEn: string | null;
}

interface Matriz {
  permisos: Permiso[];
  propios: string[];
  sinLimite: boolean;
}

const API = '/api/seguridad/roles';

/** Roles y permisos (como v1): tabla con búsqueda y diálogo con la matriz de permisos. */
@Component({
  selector: 'nx-roles',
  imports: [FormsModule, DatePipe, NgIcon, HlmTableImports, HlmButtonImports, HlmBadgeImports, HlmDialogImports, HlmInputImports, HlmLabelImports, Paginacion, OrdenColumna, HlmDropdownMenuImports],
  providers: [provideIcons({ lucideCrown, lucideEllipsis, lucideShieldCheck, lucideTrash2, lucideUsers })],
  template: `
    <div class="flex flex-col gap-4">
      <div class="flex flex-col gap-2 md:flex-row md:items-center md:justify-between">
        <div>
          <h1 class="text-2xl font-bold tracking-tight">Roles y permisos</h1>
          <p class="text-sm text-muted-foreground">Qué puede hacer cada rol en {{ app }}. Los cambios se aplican en el siguiente pedido de cada usuario.</p>
        </div>
        @if (puede('crear')) {
          <button hlmBtn class="nx-fab" (click)="abrir(null)"><svg class="size-4" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M5 12h14"/><path d="M12 5v14"/></svg><span>Nuevo rol</span></button>
        }
      </div>

      <input hlmInput class="w-full max-w-sm" placeholder="Buscar roles..." [value]="listado.busqueda()" (input)="listado.buscar($any($event.target).value)" />

      <div hlmTableContainer class="rounded-xl border">
        <table hlmTable>
          <thead hlmTHead>
            <tr hlmTr>
              <th hlmTh nxOrden="nombre" [listado]="listado">Rol</th>
              <th hlmTh nxOrden="permisos" [listado]="listado">Permisos</th>
              <th hlmTh class="text-right" nxOrden="usuarios" [listado]="listado">Usuarios</th>
              <th hlmTh nxOrden="creado" [listado]="listado">Creado</th>
              <th hlmTh class="text-right">Acciones</th>
            </tr>
          </thead>
          <tbody hlmTBody>
            @for (rol of listado.filas(); track rol.id) {
              <tr hlmTr>
                <td hlmTd>
                  <div class="flex items-center gap-3">
                    <span class="grid size-9 shrink-0 place-items-center rounded-lg" [class]="rol.protegido ? 'bg-amber-100 text-amber-700 dark:bg-amber-950 dark:text-amber-300' : 'bg-primary/10 text-primary'">
                      <ng-icon [name]="rol.protegido ? 'lucideCrown' : 'lucideShieldCheck'" />
                    </span>
                    <div>
                      <p class="font-medium">{{ rol.nombre }}</p>
                      @if (rol.protegido) {
                        <p class="text-xs text-muted-foreground" title="Rol del sistema: no se elimina ni se renombra">Rol del sistema</p>
                      }
                    </div>
                  </div>
                </td>
                <td hlmTd><span hlmBadge variant="outline">{{ rol.permisos.length }} {{ rol.permisos.length === 1 ? 'permiso' : 'permisos' }}</span></td>
                <td hlmTd class="text-right">
                  <span class="inline-flex items-center gap-1.5 tabular-nums"><ng-icon name="lucideUsers" size="14" class="text-muted-foreground" />{{ rol.usuarios }}</span>
                </td>
                <td hlmTd class="text-muted-foreground">{{ rol.creadoEn ? (rol.creadoEn | date: 'dd/MM/yyyy') : '—' }}</td>
                <td hlmTd class="text-right">
                  @if (puede('editar') || (puede('eliminar') && !rol.protegido)) {
                    <button hlmBtn size="icon-sm" variant="ghost" [hlmDropdownMenuTrigger]="acciones" align="end" [attr.aria-label]="'Acciones de ' + rol.nombre" title="Acciones">
                      <ng-icon name="lucideEllipsis" />
                    </button>
                    <ng-template #acciones>
                      <hlm-dropdown-menu class="w-48">
                        @if (puede('editar')) {
                          <button hlmDropdownMenuItem (click)="abrir(rol)"><ng-icon name="lucideShieldCheck" />Editar permisos</button>
                        }
                        @if (puede('eliminar') && !rol.protegido) {
                          <hlm-dropdown-menu-separator />
                          <button hlmDropdownMenuItem variant="destructive" (click)="eliminar(rol)"><ng-icon name="lucideTrash2" />Eliminar</button>
                        }
                      </hlm-dropdown-menu>
                    </ng-template>
                  }
                </td>
              </tr>
            } @empty {
              <tr hlmTr>
                <td hlmTd colspan="5" class="py-8 text-center text-muted-foreground" [attr.aria-busy]="listado.cargando()">{{ listado.cargando() ? 'Cargando...' : 'No se encontraron roles.' }}</td>
              </tr>
            }
          </tbody>
        </table>
      </div>
      <nx-paginacion [pagina]="listado.pagina()" [ultimaPagina]="listado.ultimaPagina()" [total]="listado.total()" (cambiar)="listado.irA($event)" />
    </div>

    <hlm-dialog [state]="editando() ? 'open' : 'closed'" (closed)="cerrar()">
      <hlm-dialog-content *hlmDialogPortal="let ctx" class="flex max-h-[90vh] flex-col sm:max-w-3xl">
        <form class="flex min-h-0 flex-col gap-4" (ngSubmit)="guardar()">
          <hlm-dialog-header>
            <h3 hlmDialogTitle>{{ editando() === 'nuevo' ? 'Nuevo rol' : 'Editar rol' }}</h3>
            <p hlmDialogDescription>Marca los permisos del rol. Solo puedes dar o quitar los que tú tienes{{ matriz()?.sinLimite ? ' (tú puedes todos)' : '' }}.</p>
          </hlm-dialog-header>

          <div class="space-y-1.5">
            <label hlmLabel for="nombre">Nombre</label>
            <input hlmInput id="nombre" name="nombre" class="w-full" [(ngModel)]="nombre" [disabled]="esProtegido()" placeholder="Técnico de soporte" />
            @if (errores()['nombre']) {
              <p class="text-sm text-destructive">{{ errores()['nombre'] }}</p>
            }
          </div>

          <div class="flex flex-wrap items-center gap-2">
            <input hlmInput class="w-full max-w-xs" placeholder="Buscar permisos..." [ngModel]="filtro()" (ngModelChange)="filtro.set($event)" name="filtro" />
            <button hlmBtn type="button" variant="outline" size="sm" (click)="marcarVisibles(true)">Marcar todos</button>
            <button hlmBtn type="button" variant="outline" size="sm" (click)="marcarVisibles(false)">Limpiar</button>
            <span class="ml-auto text-sm text-muted-foreground tabular-nums">{{ marcados().size }} de {{ matriz()?.permisos?.length ?? 0 }} permisos</span>
          </div>
          @if (errores()['permisos']) {
            <p class="text-sm text-destructive">{{ errores()['permisos'] }}</p>
          }

          <div class="min-h-0 flex-1 space-y-3 overflow-y-auto pr-1">
            @for (grupo of arbol(); track grupo.clave) {
              <section class="rounded-xl border">
                <label class="flex cursor-pointer items-center gap-2 rounded-t-xl border-b bg-muted/40 px-3 py-2.5 font-semibold">
                  <input
                    type="checkbox"
                    class="size-4 accent-primary"
                    [checked]="estado(grupo) === 'todos'"
                    [indeterminate]="estado(grupo) === 'algunos'"
                    (change)="marcar(idsDe(grupo), $any($event.target).checked)"
                  />
                  {{ grupo.etiqueta }}
                  <span class="ml-auto rounded-full bg-background px-2 py-0.5 text-xs font-medium text-muted-foreground tabular-nums">{{ cuenta(grupo) }}</span>
                </label>
                <div class="space-y-3 p-3">
                  @for (subgrupo of grupo.subgrupos; track subgrupo.clave) {
                    <div>
                      <label class="flex items-center gap-2 text-sm font-medium">
                        <input
                          type="checkbox"
                          class="size-4 accent-primary"
                          [checked]="estado(subgrupo) === 'todos'"
                          [indeterminate]="estado(subgrupo) === 'algunos'"
                          (change)="marcar(idsDe(subgrupo), $any($event.target).checked)"
                        />
                        {{ subgrupo.etiqueta }}
                      </label>
                      <div class="mt-1.5 flex flex-wrap gap-1.5 pl-6">
                        @for (accion of subgrupo.acciones; track accion.permiso.id) {
                          <label
                            class="flex cursor-pointer items-center gap-1.5 rounded-full border px-3 py-2 text-sm transition-colors sm:px-2.5 sm:py-1 sm:text-xs has-[:focus-visible]:ring-2 has-[:focus-visible]:ring-ring/50"
                            [class]="marcados().has(accion.permiso.id) ? 'border-primary/50 bg-primary/10 text-foreground' : 'text-muted-foreground hover:bg-muted'"
                            [class.opacity-50]="!editable(accion.permiso)"
                            [title]="accion.permiso.nombre"
                          >
                            <input
                              type="checkbox"
                              class="size-3.5 accent-primary"
                              [checked]="marcados().has(accion.permiso.id)"
                              [disabled]="!editable(accion.permiso)"
                              (change)="marcar([accion.permiso.id], $any($event.target).checked)"
                            />
                            {{ accion.etiqueta }}
                          </label>
                        }
                      </div>
                    </div>
                  }
                </div>
              </section>
            } @empty {
              <p class="py-4 text-center text-sm text-muted-foreground">No hay permisos que coincidan.</p>
            }
          </div>

          <hlm-dialog-footer>
            <button hlmBtn type="button" variant="outline" (click)="cerrar()">Cancelar</button>
            <button hlmBtn type="submit" [disabled]="guardando()">{{ guardando() ? 'Guardando...' : 'Guardar' }}</button>
          </hlm-dialog-footer>
        </form>
      </hlm-dialog-content>
    </hlm-dialog>
  `,
})
export class Roles implements OnInit {
  /** El nombre del sistema (APP_NOMBRE) */
  protected readonly app = nombreApp();
  private readonly http = inject(ApiService);
  private readonly sesion = inject(SesionService);
  private readonly confirmacion = inject(ConfirmacionService);

  protected readonly idsDe = idsDe;

  /** "5 de 12": cuántos permisos del módulo están marcados */
  cuenta(grupo: GrupoPermisos): string {
    const ids = idsDe(grupo);
    const marcados = this.marcados();

    return `${ids.filter((id) => marcados.has(id)).length} de ${ids.length}`;
  }

  readonly listado = new ListadoServidor<FilaRol>((busqueda, pagina, orden) => this.http.get<Pagina<FilaRol>>(API, { busqueda, pagina, orden }));

  constructor() {
    // Búsqueda, página, orden y filtros en la dirección: al recargar o compartir el enlace se ve lo mismo
    conservarEnUrl(this.listado);
  }

  readonly editando = signal<FilaRol | 'nuevo' | null>(null);
  readonly nombre = signal('');
  readonly marcados = signal<Set<number>>(new Set());
  /** Los que tenía el rol al abrir (el rol del sistema no los pierde) */
  private readonly originales = signal<Set<number>>(new Set());
  readonly filtro = signal('');
  readonly errores = signal<Record<string, string>>({});
  readonly guardando = signal(false);
  readonly matriz = signal<Matriz | null>(null);

  private readonly propios = computed(() => new Set(this.matriz()?.propios ?? []));
  private readonly arbolCompleto = computed(() => construirArbol(this.matriz()?.permisos ?? []));
  readonly arbol = computed(() => filtrarArbol(this.arbolCompleto(), this.filtro()));
  readonly esProtegido = computed(() => {
    const editando = this.editando();

    return editando !== null && editando !== 'nuevo' && editando.protegido;
  });

  ngOnInit(): void {
    this.listado.cargar(1);
  }

  puede(accion: string): boolean {
    return this.sesion.puede(`seguridad.roles.${accion}`);
  }

  async abrir(rol: FilaRol | null): Promise<void> {
    if (!this.matriz()) {
      try {
        this.matriz.set(await this.http.get<Matriz>(`${API}/permisos`));
      } catch (error) {
        avisos.error(error);
        return;
      }
    }
    this.nombre.set(rol?.nombre ?? '');
    this.marcados.set(new Set(rol?.permisos ?? []));
    this.originales.set(new Set(rol?.permisos ?? []));
    this.filtro.set('');
    this.errores.set({});
    this.editando.set(rol ?? 'nuevo');
  }

  cerrar(): void {
    this.editando.set(null);
  }

  /** Solo se tocan los permisos propios (o todos, con el permiso para ello); el rol del sistema no pierde los suyos. */
  editable(permiso: Permiso): boolean {
    if (this.esProtegido() && this.originales().has(permiso.id)) {
      return false;
    }

    return !!this.matriz()?.sinLimite || this.propios().has(permiso.nombre);
  }

  estado(nodo: GrupoPermisos | SubgrupoPermisos) {
    return estadoDe(idsDe(nodo), this.marcados());
  }

  marcar(ids: number[], marcar: boolean): void {
    const editables = new Set((this.matriz()?.permisos ?? []).filter((permiso) => this.editable(permiso)).map((permiso) => permiso.id));
    this.marcados.update((actuales) => {
      const nuevos = new Set(actuales);
      for (const id of ids.filter((id) => editables.has(id))) {
        marcar ? nuevos.add(id) : nuevos.delete(id);
      }

      return nuevos;
    });
  }

  marcarVisibles(marcar: boolean): void {
    this.marcar(this.arbol().flatMap(idsDe), marcar);
  }

  async guardar(): Promise<void> {
    const editando = this.editando();
    if (!editando) {
      return;
    }
    this.guardando.set(true);
    this.errores.set({});
    const datos = { nombre: this.nombre(), permisos: [...this.marcados()] };

    try {
      if (editando === 'nuevo') {
        await this.http.post(API, datos);
        avisos.exito('Rol creado exitosamente.');
      } else {
        await this.http.put(`${API}/${editando.id}`, datos);
        avisos.exito('Rol actualizado exitosamente.');
      }
      this.cerrar();
      await this.listado.cargar();
    } catch (error) {
      const errorApi = ErrorApi.desde(error);
      if (errorApi.estado === 422) {
        this.errores.set(errorApi.errores);
      } else {
        avisos.error(errorApi);
      }
    } finally {
      this.guardando.set(false);
    }
  }

  async eliminar(rol: FilaRol): Promise<void> {
    const confirmado = await this.confirmacion.pedir({
      titulo: 'Eliminar rol',
      mensaje:
        rol.usuarios > 0
          ? `"${rol.nombre}" está asignado a ${rol.usuarios} usuario(s) y dejarán de tener esos permisos. Esta acción no se puede deshacer.`
          : `¿Eliminar el rol "${rol.nombre}"? Esta acción no se puede deshacer.`,
      textoConfirmar: 'Eliminar',
      peligroso: true,
    });
    if (!confirmado) {
      return;
    }

    try {
      await this.http.delete(`${API}/${rol.id}`);
      avisos.exito('Rol eliminado exitosamente.');
      await this.listado.cargar();
    } catch (error) {
      avisos.error(error);
    }
  }
}
