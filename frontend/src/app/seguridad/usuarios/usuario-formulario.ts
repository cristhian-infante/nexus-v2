import { Component, computed, effect, inject, input, output, signal } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { HlmButtonImports } from '@spartan-ng/helm/button';
import { HlmDialogImports } from '@spartan-ng/helm/dialog';
import { HlmInputImports } from '@spartan-ng/helm/input';
import { HlmLabelImports } from '@spartan-ng/helm/label';
import { ApiService, ErrorApi } from '../../nucleo/api.service';
import { avisos } from '../../nucleo/avisos';
import {
  API_USUARIOS,
  DatosUsuario,
  DetalleUsuario,
  OpcionesUsuario,
  datosDesde,
} from './usuarios.modelo';
import { SelectorBuscable } from '../../compartido/selector-buscable';
import { nombreApp } from '../../nucleo/marca';
import { NOMBRES_TIPO_DOCUMENTO, TIPOS_DOCUMENTO } from '../../inventario/catalogos/personas';

/**
 * Diálogo Nuevo/Editar usuario (como v1), en tres secciones: acceso, persona y roles. No pide
 * contraseña: se entra solo con Microsoft. Los roles que quien edita no puede dar o quitar se
 * muestran deshabilitados.
 */
@Component({
  selector: 'nx-usuario-formulario',
  imports: [
    SelectorBuscable,
    FormsModule,
    HlmDialogImports,
    HlmButtonImports,
    HlmInputImports,
    HlmLabelImports,
  ],
  template: `
    <hlm-dialog [state]="usuario() ? 'open' : 'closed'" (closed)="cerrado.emit()">
      <hlm-dialog-content
        *hlmDialogPortal="let ctx"
        class="flex max-h-[94vh] w-[calc(100vw-1.5rem)] flex-col sm:max-w-[min(80rem,calc(100vw-4rem))]"
      >
        <form class="flex min-h-0 flex-col gap-4" (ngSubmit)="guardar()">
          <hlm-dialog-header>
            <h3 hlmDialogTitle>Editar usuario</h3>
            <p hlmDialogDescription>
              El usuario entra con su cuenta de Microsoft (el mismo correo); no tiene contraseña en
              {{ app }}.
            </p>
          </hlm-dialog-header>

          <!-- A lo ancho: a la izquierda el acceso y la persona, a la derecha los roles (todo a la vista, sin bajar) -->
          <div class="grid min-h-0 flex-1 gap-6 overflow-y-auto pr-1 lg:grid-cols-2 lg:items-start">
            <div class="space-y-6">
              <section class="space-y-3">
                <h4 class="text-sm font-semibold">Acceso</h4>
                <div class="grid gap-3 sm:grid-cols-2">
                  <div class="space-y-1.5">
                    <label hlmLabel for="nombre">Nombre</label>
                    <input
                      hlmInput
                      id="nombre"
                      name="nombre"
                      class="w-full"
                      [(ngModel)]="datos.nombre"
                    />
                    @if (errores()['nombre']) {
                      <p class="text-sm text-destructive">{{ errores()['nombre'] }}</p>
                    }
                  </div>
                  <div class="space-y-1.5">
                    <label hlmLabel for="correo">Correo de Microsoft</label>
                    <input
                      hlmInput
                      id="correo"
                      name="correo"
                      type="email"
                      class="w-full"
                      [(ngModel)]="datos.correo"
                      placeholder="nombre@osf.pe"
                    />
                    @if (errores()['correo']) {
                      <p class="text-sm text-destructive">{{ errores()['correo'] }}</p>
                    }
                  </div>
                </div>
                <label class="flex items-center gap-2 text-sm">
                  <input
                    type="checkbox"
                    class="size-4 accent-primary"
                    name="activo"
                    [(ngModel)]="datos.activo"
                  />
                  Usuario activo
                </label>
                @if (errores()['activo']) {
                  <p class="text-sm text-destructive">{{ errores()['activo'] }}</p>
                }
              </section>

              <section class="space-y-3">
                <h4 class="text-sm font-semibold">Persona</h4>
                <div class="grid gap-3 sm:grid-cols-2">
                  <div class="space-y-1.5">
                    <label hlmLabel for="tipoDocumento">Tipo de documento</label>
                    <select
                      id="tipoDocumento"
                      name="tipoDocumento"
                      class="h-9 w-full rounded-md border bg-transparent px-3 text-sm"
                      [(ngModel)]="datos.tipoDocumento"
                    >
                      <option [ngValue]="null">Sin tipo</option>
                      @for (tipo of tiposDocumento; track tipo) {
                        <option [ngValue]="tipo">{{ nombresTipoDocumento[tipo] }}</option>
                      }
                      @if (datos.tipoDocumento && !tiposDocumento.includes(datos.tipoDocumento)) {
                        <!-- Lo que se escribió a mano antes: se ve tal cual hasta que se elija uno de la lista -->
                        <option [ngValue]="datos.tipoDocumento">{{ datos.tipoDocumento }}</option>
                      }
                    </select>
                    @if (errores()['tipoDocumento']) {
                      <p class="text-sm text-destructive">{{ errores()['tipoDocumento'] }}</p>
                    }
                  </div>
                  <div class="space-y-1.5">
                    <label hlmLabel for="numeroDocumento">Número de documento</label>
                    <input
                      hlmInput
                      id="numeroDocumento"
                      name="numeroDocumento"
                      class="w-full"
                      [(ngModel)]="datos.numeroDocumento"
                    />
                    @if (errores()['numeroDocumento']) {
                      <p class="text-sm text-destructive">{{ errores()['numeroDocumento'] }}</p>
                    }
                  </div>
                  <div class="space-y-1.5">
                    <label hlmLabel for="nombres">Nombres</label>
                    <input
                      hlmInput
                      id="nombres"
                      name="nombres"
                      class="w-full"
                      [(ngModel)]="datos.nombres"
                    />
                    @if (errores()['nombres']) {
                      <p class="text-sm text-destructive">{{ errores()['nombres'] }}</p>
                    }
                  </div>
                  <div class="space-y-1.5">
                    <label hlmLabel for="apellidos">Apellidos</label>
                    <input
                      hlmInput
                      id="apellidos"
                      name="apellidos"
                      class="w-full"
                      [(ngModel)]="datos.apellidos"
                    />
                    @if (errores()['apellidos']) {
                      <p class="text-sm text-destructive">{{ errores()['apellidos'] }}</p>
                    }
                  </div>
                  <div class="space-y-1.5">
                    <label hlmLabel for="empresa">Empresa</label>
                    <select
                      id="empresa"
                      name="empresa"
                      class="h-9 w-full rounded-md border bg-background px-2 text-sm"
                      [(ngModel)]="datos.empresaId"
                    >
                      <option [ngValue]="null">Sin empresa</option>
                      @for (empresa of opciones()?.empresas ?? []; track empresa.id) {
                        <option [ngValue]="empresa.id">{{ empresa.nombre }}</option>
                      }
                    </select>
                    @if (errores()['empresaId']) {
                      <p class="text-sm text-destructive">{{ errores()['empresaId'] }}</p>
                    }
                  </div>
                  <div class="space-y-1.5">
                    <label hlmLabel for="sede">Sede</label>
                    <select
                      id="sede"
                      name="sede"
                      class="h-9 w-full rounded-md border bg-background px-2 text-sm"
                      [(ngModel)]="datos.sedeId"
                    >
                      <option [ngValue]="null">Sin sede</option>
                      @for (sede of opciones()?.sedes ?? []; track sede.id) {
                        <option [ngValue]="sede.id">{{ sede.nombre }}</option>
                      }
                    </select>
                    @if (errores()['sedeId']) {
                      <p class="text-sm text-destructive">{{ errores()['sedeId'] }}</p>
                    }
                    <p class="text-xs text-muted-foreground">
                      La que elijas se queda aunque RR.HH. diga otra; "Sin sede" vuelve a tomar la
                      de RR.HH.
                    </p>
                  </div>
                  <div class="space-y-1.5">
                    <label hlmLabel for="cargo">Cargo</label>
                    <select
                      id="cargo"
                      name="cargo"
                      class="h-9 w-full rounded-md border bg-background px-2 text-sm"
                      [(ngModel)]="datos.cargoId"
                    >
                      <option [ngValue]="null">Sin cargo</option>
                      @for (cargo of opciones()?.cargos ?? []; track cargo.id) {
                        <option [ngValue]="cargo.id">{{ cargo.nombre }}</option>
                      }
                    </select>
                    @if (errores()['cargoId']) {
                      <p class="text-sm text-destructive">{{ errores()['cargoId'] }}</p>
                    }
                  </div>
                  <div class="space-y-1.5">
                    <label hlmLabel for="departamento">Departamento</label>
                    <input
                      hlmInput
                      id="departamento"
                      name="departamento"
                      class="w-full"
                      [(ngModel)]="datos.departamento"
                    />
                  </div>
                  <div class="space-y-1.5">
                    <label hlmLabel for="ciudad">Ciudad</label>
                    <input
                      hlmInput
                      id="ciudad"
                      name="ciudad"
                      class="w-full"
                      [(ngModel)]="datos.ciudad"
                    />
                  </div>
                  <div class="space-y-1.5">
                    <label hlmLabel for="pais">País</label>
                    <input hlmInput id="pais" name="pais" class="w-full" [(ngModel)]="datos.pais" />
                  </div>
                </div>
              </section>
            </div>

            <section class="space-y-3">
              <div class="flex items-center justify-between gap-2">
                <h4 class="text-sm font-semibold">Roles</h4>
                <input
                  hlmInput
                  class="h-8 w-full max-w-48"
                  name="buscarRol"
                  placeholder="Buscar rol..."
                  [ngModel]="buscarRol()"
                  (ngModelChange)="buscarRol.set($event)"
                />
              </div>
              <div
                class="grid max-h-56 grid-cols-1 gap-2 overflow-y-auto rounded-md border p-3 sm:grid-cols-2 lg:max-h-[60vh]"
              >
                @for (rol of rolesVisibles(); track rol.id) {
                  <label
                    class="flex items-center gap-2 text-sm"
                    [class.opacity-50]="!rol.asignable"
                    [title]="rol.asignable ? '' : 'Tiene permisos que tú no tienes'"
                  >
                    <input
                      type="checkbox"
                      class="size-4 accent-primary"
                      [checked]="tieneRol(rol.id)"
                      [disabled]="!rol.asignable"
                      (change)="alternarRol(rol.id)"
                    />
                    {{ rol.nombre }}
                  </label>
                } @empty {
                  <p class="col-span-2 text-sm text-muted-foreground">
                    {{ opciones() ? 'No hay roles que coincidan.' : 'Cargando roles...' }}
                  </p>
                }
              </div>
              @if (errores()['roles']) {
                <p class="text-sm text-destructive">{{ errores()['roles'] }}</p>
              }
            </section>
          </div>

          <hlm-dialog-footer>
            <button hlmBtn type="button" variant="outline" (click)="cerrado.emit()">
              Cancelar
            </button>
            <button hlmBtn type="submit" [disabled]="guardando()">
              {{ guardando() ? 'Guardando...' : 'Guardar' }}
            </button>
          </hlm-dialog-footer>
        </form>
      </hlm-dialog-content>
    </hlm-dialog>
  `,
})
export class UsuarioFormulario {
  /** El nombre del sistema (APP_NOMBRE) */
  protected readonly app = nombreApp();
  protected readonly tiposDocumento = TIPOS_DOCUMENTO;
  protected readonly nombresTipoDocumento = NOMBRES_TIPO_DOCUMENTO;
  private readonly http = inject(ApiService);

  /** null cerrado o el usuario que se edita (no hay alta manual: se crean al entrar con Microsoft) */
  readonly usuario = input<DetalleUsuario | null>(null);
  readonly cerrado = output<void>();
  /** Se guardó: el id del usuario */
  readonly guardado = output<number>();

  datos: DatosUsuario = datosDesde(null);
  readonly rolesElegidos = signal<Set<number>>(new Set());
  readonly opciones = signal<OpcionesUsuario | null>(null);
  readonly buscarRol = signal('');
  readonly errores = signal<Record<string, string>>({});
  readonly guardando = signal(false);

  readonly rolesVisibles = computed(() => {
    const texto = this.buscarRol().trim().toLowerCase();

    return (this.opciones()?.roles ?? []).filter(
      (rol) => !texto || rol.nombre.toLowerCase().includes(texto),
    );
  });

  constructor() {
    effect(() => {
      const usuario = this.usuario();
      if (!usuario) {
        return;
      }
      this.datos = datosDesde(usuario);
      this.rolesElegidos.set(new Set(this.datos.roles));
      this.buscarRol.set('');
      this.errores.set({});
      if (!this.opciones()) {
        this.http.get<OpcionesUsuario>(`${API_USUARIOS}/opciones`).then(
          (opciones) => this.opciones.set(opciones),
          (error) => avisos.error(error),
        );
      }
    });
  }

  tieneRol(id: number): boolean {
    return this.rolesElegidos().has(id);
  }

  alternarRol(id: number): void {
    this.rolesElegidos.update((elegidos) => {
      const nuevos = new Set(elegidos);
      nuevos.has(id) ? nuevos.delete(id) : nuevos.add(id);

      return nuevos;
    });
  }

  async guardar(): Promise<void> {
    const usuario = this.usuario();
    if (!usuario) {
      return;
    }
    this.guardando.set(true);
    this.errores.set({});
    const datos: DatosUsuario = { ...this.datos, roles: [...this.rolesElegidos()] };

    try {
      await this.http.put(`${API_USUARIOS}/${usuario.id}`, datos);
      avisos.exito('Usuario actualizado correctamente.');
      this.guardado.emit(usuario.id);
    } catch (error) {
      const errorApi = ErrorApi.desde(error);
      if (errorApi.estado === 422) {
        this.errores.set(errorApi.errores);
        if (errorApi.errores['general']) {
          avisos.error(errorApi);
        }
      } else {
        avisos.error(errorApi);
      }
    } finally {
      this.guardando.set(false);
    }
  }
}
