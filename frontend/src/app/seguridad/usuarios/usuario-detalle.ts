import { DatePipe } from '@angular/common';
import { Component, OnInit, WritableSignal, computed, inject, input, signal } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { RouterLink } from '@angular/router';
import { HlmBadgeImports } from '@spartan-ng/helm/badge';
import { HlmButtonImports } from '@spartan-ng/helm/button';
import { HlmInputImports } from '@spartan-ng/helm/input';
import { ApiService, ErrorApi } from '../../nucleo/api.service';
import { avisos } from '../../nucleo/avisos';
import { SesionService } from '../../nucleo/sesion.service';
import { UsuarioFormulario } from './usuario-formulario';
import { API_USUARIOS, DetalleUsuario, OpcionesUsuario, iniciales } from './usuarios.modelo';

/**
 * Ficha de un usuario (Show de v1): acceso y datos de Microsoft, auditoría, persona, roles y
 * permisos directos. Con ?editar=1 abre el formulario (como la ruta edit de v1).
 */
@Component({
  selector: 'nx-usuario-detalle',
  imports: [RouterLink, DatePipe, FormsModule, HlmBadgeImports, HlmButtonImports, HlmInputImports, UsuarioFormulario],
  template: `
    <a routerLink="/seguridad/usuarios" class="inline-flex w-fit items-center gap-1.5 text-sm text-muted-foreground hover:text-foreground max-md:hidden"><svg class="size-3.5" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="m12 19-7-7 7-7"/><path d="M19 12H5"/></svg> <span>Usuarios</span></a>
    @if (noEncontrado()) {
      <p class="mt-4 rounded-lg border p-6 text-center">El usuario no existe.</p>
    } @else if (usuario(); as u) {
      <div class="mt-2 flex flex-col gap-4">
        <div class="flex flex-wrap items-start justify-between gap-3">
          <div class="flex items-center gap-4">
            <div class="flex size-14 items-center justify-center rounded-full bg-primary text-lg font-semibold text-primary-foreground">{{ iniciales(u.nombre) }}</div>
            <div>
              <h1 class="text-2xl font-bold tracking-tight">{{ u.nombre }}</h1>
              <p class="text-muted-foreground">{{ u.correo ?? 'Sin correo' }}</p>
              <div class="mt-1 flex flex-wrap gap-1">
                <span hlmBadge [variant]="u.activo ? 'default' : 'secondary'">{{ u.activo ? 'Activo' : 'Inactivo' }}</span>
                <span hlmBadge variant="outline">{{ u.microsoft ? 'Vinculado a Microsoft' : 'Aún no entra con Microsoft' }}</span>
                @for (rol of u.roles; track rol.id) {
                  <span hlmBadge variant="outline">{{ rol.nombre }}</span>
                }
              </div>
            </div>
          </div>
          @if (sesion.puede('seguridad.usuarios.editar')) {
            <button hlmBtn variant="outline" (click)="editando.set(u)">Editar</button>
          }
        </div>

        <div class="grid gap-4 md:grid-cols-2">
          <section class="rounded-xl border bg-card p-5 shadow-xs text-sm">
            <h2 class="mb-3 font-semibold">Datos de acceso</h2>
            <dl class="grid grid-cols-[auto_1fr] gap-x-4 gap-y-1.5">
              <dt class="text-muted-foreground">Correo</dt><dd>{{ u.correo ?? '—' }}</dd>
              <dt class="text-muted-foreground">Correo verificado</dt><dd>{{ u.correoVerificadoEn ? (u.correoVerificadoEn | date: 'dd/MM/yyyy HH:mm') : 'No' }}</dd>
              <dt class="text-muted-foreground">Último ingreso</dt><dd>{{ u.ultimoLoginMicrosoft ? (u.ultimoLoginMicrosoft | date: 'dd/MM/yyyy HH:mm') : 'Nunca' }}</dd>
              <dt class="text-muted-foreground">Área (AD)</dt><dd>{{ u.areaAd ?? '—' }}</dd>
              <dt class="text-muted-foreground">Jefe (AD)</dt><dd>{{ u.jefeAdNombre ?? '—' }}{{ u.jefeAdCorreo ? ' · ' + u.jefeAdCorreo : '' }}</dd>
            </dl>
          </section>

          <section class="rounded-xl border bg-card p-5 shadow-xs text-sm">
            <h2 class="mb-3 font-semibold">Auditoría</h2>
            <dl class="grid grid-cols-[auto_1fr] gap-x-4 gap-y-1.5">
              <dt class="text-muted-foreground">Creado</dt>
              <dd>{{ u.creadoEn ? (u.creadoEn | date: 'dd/MM/yyyy HH:mm') : '—' }} · {{ u.creadoPor ?? 'Sistema' }}</dd>
              <dt class="text-muted-foreground">Actualizado</dt>
              <dd>{{ u.actualizadoEn ? (u.actualizadoEn | date: 'dd/MM/yyyy HH:mm') : '—' }} · {{ u.actualizadoPor ?? 'Sistema' }}</dd>
            </dl>
          </section>

          <section class="rounded-xl border bg-card p-5 shadow-xs text-sm">
            <h2 class="mb-3 font-semibold">Persona</h2>
            @if (u.persona; as p) {
              <dl class="grid grid-cols-[auto_1fr] gap-x-4 gap-y-1.5">
                <dt class="text-muted-foreground">Nombre</dt><dd>{{ p.nombres }} {{ p.apellidos ?? '' }}</dd>
                <dt class="text-muted-foreground">Documento</dt><dd>{{ p.tipoDocumento ?? '' }} {{ p.numeroDocumento ?? '—' }}</dd>
                <dt class="text-muted-foreground">Empresa</dt><dd>{{ p.empresa ?? '—' }}</dd>
                <dt class="text-muted-foreground">Sede</dt><dd>{{ p.sede ?? '—' }}</dd>
                <dt class="text-muted-foreground">Cargo</dt><dd>{{ p.cargo ?? '—' }}</dd>
                <dt class="text-muted-foreground">Departamento</dt><dd>{{ p.departamento ?? '—' }}</dd>
                <dt class="text-muted-foreground">Ubicación</dt><dd>{{ ubicacion(p.ciudad, p.pais) }}</dd>
              </dl>
            } @else {
              <p class="text-muted-foreground">No tiene una persona vinculada.</p>
            }
          </section>

          <section class="rounded-xl border bg-card p-5 shadow-xs text-sm">
            <div class="mb-3 flex items-center justify-between gap-2">
              <h2 class="font-semibold">Roles</h2>
              @if (sesion.puede('seguridad.usuarios.editar') && !editandoRoles()) {
                <button hlmBtn size="sm" variant="ghost" (click)="editarRoles()">Cambiar roles</button>
              }
            </div>
            @if (editandoRoles()) {
              <div class="grid max-h-56 gap-2 overflow-y-auto">
                @for (rol of opciones()?.roles ?? []; track rol.id) {
                  <label class="flex items-center gap-2" [class.opacity-50]="!rol.asignable">
                    <input type="checkbox" class="size-4 accent-primary" [checked]="roles().has(rol.id)" [disabled]="!rol.asignable" (change)="alternar(roles, rol.id)" />
                    {{ rol.nombre }}
                  </label>
                }
              </div>
              @if (error()) {
                <p class="mt-2 text-destructive">{{ error() }}</p>
              }
              <div class="mt-3 flex justify-end gap-2">
                <button hlmBtn size="sm" variant="outline" (click)="editandoRoles.set(false)">Cancelar</button>
                <button hlmBtn size="sm" [disabled]="guardando()" (click)="guardarRoles()">Guardar roles</button>
              </div>
            } @else {
              <div class="flex flex-wrap gap-1">
                @for (rol of u.roles; track rol.id) {
                  <span hlmBadge variant="outline">{{ rol.nombre }}</span>
                } @empty {
                  <span class="text-muted-foreground">Sin roles.</span>
                }
              </div>
              <p class="mt-3 text-muted-foreground">{{ u.permisos.length }} {{ u.permisos.length === 1 ? 'permiso' : 'permisos' }} en total (por roles y directos).</p>
            }
          </section>

          <section class="rounded-xl border bg-card p-5 shadow-xs text-sm md:col-span-2">
            <div class="mb-3 flex items-center justify-between gap-2">
              <h2 class="font-semibold">Permisos directos</h2>
              @if (puedeAsignarPermisos() && !editandoPermisos()) {
                <button hlmBtn size="sm" variant="ghost" (click)="editarPermisos()">Cambiar permisos</button>
              }
            </div>
            @if (editandoPermisos()) {
              <input hlmInput class="mb-2 w-full max-w-sm" placeholder="Buscar permisos..." [ngModel]="filtroPermisos()" (ngModelChange)="filtroPermisos.set($event)" />
              <div class="grid max-h-72 gap-1.5 overflow-y-auto sm:grid-cols-2 lg:grid-cols-3">
                @for (permiso of permisosVisibles(); track permiso.id) {
                  <label class="flex items-center gap-2">
                    <input type="checkbox" class="size-4 accent-primary" [checked]="permisos().has(permiso.id)" (change)="alternar(permisos, permiso.id)" />
                    <span class="font-mono text-xs">{{ permiso.nombre }}</span>
                  </label>
                }
              </div>
              @if (error()) {
                <p class="mt-2 text-destructive">{{ error() }}</p>
              }
              <div class="mt-3 flex justify-end gap-2">
                <button hlmBtn size="sm" variant="outline" (click)="editandoPermisos.set(false)">Cancelar</button>
                <button hlmBtn size="sm" [disabled]="guardando()" (click)="guardarPermisos()">Guardar permisos</button>
              </div>
            } @else {
              <div class="flex flex-wrap gap-1">
                @for (permiso of u.permisosDirectos; track permiso.id) {
                  <span hlmBadge variant="outline" class="font-mono">{{ permiso.nombre }}</span>
                } @empty {
                  <span class="text-muted-foreground">Sin permisos directos: todo le llega por sus roles.</span>
                }
              </div>
            }
          </section>
        </div>
      </div>

      <nx-usuario-formulario [usuario]="editando()" (cerrado)="editando.set(null)" (guardado)="alGuardar()" />
    } @else {
      <p class="mt-4 text-muted-foreground">Cargando...</p>
    }
  `,
})
export class UsuarioDetalle implements OnInit {
  private readonly http = inject(ApiService);
  protected readonly sesion = inject(SesionService);
  protected readonly iniciales = iniciales;

  /** De la ruta /seguridad/usuarios/:id */
  readonly id = input.required<string>();
  /** ?editar=1 abre el formulario al cargar */
  readonly editar = input<string>();

  readonly usuario = signal<DetalleUsuario | null>(null);
  readonly noEncontrado = signal(false);
  readonly editando = signal<DetalleUsuario | null>(null);
  readonly opciones = signal<OpcionesUsuario | null>(null);

  readonly editandoRoles = signal(false);
  readonly editandoPermisos = signal(false);
  readonly roles = signal<Set<number>>(new Set());
  readonly permisos = signal<Set<number>>(new Set());
  readonly filtroPermisos = signal('');
  readonly error = signal<string | null>(null);
  readonly guardando = signal(false);

  readonly puedeAsignarPermisos = computed(
    () => this.sesion.puede('seguridad.usuarios.editar') && this.sesion.puede('seguridad.permisos.asignar'),
  );
  readonly permisosVisibles = computed(() => {
    const texto = this.filtroPermisos().trim().toLowerCase();

    return (this.opciones()?.permisos ?? []).filter((permiso) => !texto || permiso.nombre.toLowerCase().includes(texto));
  });

  async ngOnInit(): Promise<void> {
    await this.cargar();
    if (this.editar() === '1' && this.usuario() && this.sesion.puede('seguridad.usuarios.editar')) {
      this.editando.set(this.usuario());
    }
  }

  async cargar(): Promise<void> {
    try {
      this.usuario.set(await this.http.get<DetalleUsuario>(`${API_USUARIOS}/${this.id()}`));
    } catch (error) {
      if (ErrorApi.desde(error).estado === 404) {
        this.noEncontrado.set(true);
      } else {
        avisos.error(error);
      }
    }
  }

  async alGuardar(): Promise<void> {
    this.editando.set(null);
    await this.cargar();
  }

  async editarRoles(): Promise<void> {
    if (await this.cargarOpciones()) {
      this.roles.set(new Set(this.usuario()?.roles.map((rol) => rol.id)));
      this.error.set(null);
      this.editandoRoles.set(true);
    }
  }

  async editarPermisos(): Promise<void> {
    if (await this.cargarOpciones()) {
      this.permisos.set(new Set(this.usuario()?.permisosDirectos.map((permiso) => permiso.id)));
      this.filtroPermisos.set('');
      this.error.set(null);
      this.editandoPermisos.set(true);
    }
  }

  alternar(conjunto: WritableSignal<Set<number>>, id: number): void {
    conjunto.update((actual) => {
      const nuevo = new Set(actual);
      nuevo.has(id) ? nuevo.delete(id) : nuevo.add(id);

      return nuevo;
    });
  }

  ubicacion(ciudad: string | null, pais: string | null): string {
    return [ciudad, pais].filter((parte) => !!parte).join(', ') || '—';
  }

  async guardarRoles(): Promise<void> {
    if (await this.enviar(`${API_USUARIOS}/${this.id()}/roles`, { roles: [...this.roles()] }, 'Roles actualizados.')) {
      this.editandoRoles.set(false);
    }
  }

  async guardarPermisos(): Promise<void> {
    if (await this.enviar(`${API_USUARIOS}/${this.id()}/permisos`, { permisos: [...this.permisos()] }, 'Permisos actualizados.')) {
      this.editandoPermisos.set(false);
    }
  }

  private async enviar(ruta: string, cuerpo: unknown, mensaje: string): Promise<boolean> {
    this.guardando.set(true);
    this.error.set(null);
    try {
      await this.http.put(ruta, cuerpo);
      avisos.exito(mensaje);
      await this.cargar();

      return true;
    } catch (error) {
      const errorApi = ErrorApi.desde(error);
      if (errorApi.estado === 422) {
        this.error.set(errorApi.message);
      } else {
        avisos.error(errorApi);
      }

      return false;
    } finally {
      this.guardando.set(false);
    }
  }

  private async cargarOpciones(): Promise<boolean> {
    if (this.opciones()) {
      return true;
    }
    try {
      this.opciones.set(await this.http.get<OpcionesUsuario>(`${API_USUARIOS}/opciones`));

      return true;
    } catch (error) {
      avisos.error(error);

      return false;
    }
  }
}
