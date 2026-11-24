import { DatePipe } from '@angular/common';
import { Component, OnInit, WritableSignal, computed, inject, input, signal } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { RouterLink } from '@angular/router';
import { NgIcon, provideIcons } from '@ng-icons/core';
import {
  lucideBriefcase,
  lucideClock,
  lucideIdCard,
  lucideKey,
  lucideMail,
  lucideNetwork,
  lucidePencil,
  lucideShieldCheck,
  lucideUserRound,
} from '@ng-icons/lucide';
import { HlmBadgeImports } from '@spartan-ng/helm/badge';
import { HlmButtonImports } from '@spartan-ng/helm/button';
import { HlmInputImports } from '@spartan-ng/helm/input';
import { ApiService, ErrorApi } from '../../nucleo/api.service';
import { avisos } from '../../nucleo/avisos';
import { SesionService } from '../../nucleo/sesion.service';
import { FichaPersona, FichaPersonaComponente } from '../../compartido/ficha-persona';
import { FirmaDePersona } from '../../operaciones/firmas-correo/firma-de-persona';
import { Ver } from '../../compartido/vista-rapida/ver.directive';
import { UsuarioFormulario } from './usuario-formulario';
import { API_USUARIOS, DetalleUsuario, OpcionesUsuario, iniciales } from './usuarios.modelo';

/**
 * Ficha de un usuario: arriba su ficha como en Mi perfil (portada con el logo de su empresa, trabajo y a quién
 * reporta, de RR.HH.); debajo sus roles y sus permisos directos. Con ?editar=1 abre el
 * formulario.
 */
@Component({
  selector: 'nx-usuario-detalle',
  imports: [
    RouterLink,
    Ver,
    DatePipe,
    FormsModule,
    NgIcon,
    HlmBadgeImports,
    HlmButtonImports,
    HlmInputImports,
    UsuarioFormulario,
    FichaPersonaComponente,
    FirmaDePersona,
  ],
  providers: [
    provideIcons({
      lucideBriefcase,
      lucideClock,
      lucideIdCard,
      lucideKey,
      lucideMail,
      lucideNetwork,
      lucidePencil,
      lucideShieldCheck,
      lucideUserRound,
    }),
  ],
  template: `
    <a
      routerLink="/seguridad/usuarios"
      class="inline-flex w-fit items-center gap-1.5 text-sm text-muted-foreground hover:text-foreground max-md:hidden"
      ><svg
        class="size-3.5"
        viewBox="0 0 24 24"
        fill="none"
        stroke="currentColor"
        stroke-width="2"
        stroke-linecap="round"
        stroke-linejoin="round"
        aria-hidden="true"
      >
        <path d="m12 19-7-7 7-7" />
        <path d="M19 12H5" />
      </svg>
      <span>Usuarios</span></a
    >
    @if (noEncontrado()) {
      <div class="mt-4 rounded-xl border bg-card p-10 text-center shadow-xs">
        <p class="font-semibold">El usuario no existe.</p>
      </div>
    } @else if (usuario(); as u) {
      <div class="mt-4 flex flex-col gap-6">
        <!-- Su ficha (como Mi perfil): portada con su empresa, trabajo y a quién reporta -->
        <nx-ficha-persona [ficha]="ficha()">
          <div acciones class="flex flex-col items-center gap-2 md:items-end">
            <div class="flex flex-wrap justify-center gap-1.5 md:justify-end">
              <span
                class="rounded-full px-2.5 py-0.5 text-xs font-semibold"
                [class]="
                  u.activo
                    ? 'bg-emerald-100 text-emerald-800 dark:bg-emerald-950 dark:text-emerald-300'
                    : 'bg-zinc-200 text-zinc-700 dark:bg-zinc-800 dark:text-zinc-300'
                "
              >
                {{ u.activo ? 'Activo' : 'Inactivo' }}
              </span>
              <span
                class="inline-flex items-center gap-1 rounded-full border px-2.5 py-0.5 text-xs font-medium"
              >
                <svg viewBox="0 0 21 21" class="size-3" aria-hidden="true">
                  <rect x="1" y="1" width="9" height="9" fill="#f25022" />
                  <rect x="11" y="1" width="9" height="9" fill="#7fba00" />
                  <rect x="1" y="11" width="9" height="9" fill="#00a4ef" />
                  <rect x="11" y="11" width="9" height="9" fill="#ffb900" />
                </svg>
                <span>{{
                  u.microsoft ? 'Vinculado a Microsoft' : 'Aún no entra con Microsoft'
                }}</span>
              </span>
            </div>
            <span class="inline-flex items-center gap-1 text-xs text-muted-foreground"
              ><ng-icon name="lucideClock" size="12" />Último ingreso:
              {{
                u.ultimoLoginMicrosoft
                  ? (u.ultimoLoginMicrosoft | date: 'd MMM yyyy, HH:mm')
                  : 'nunca'
              }}</span
            >
            <div class="flex flex-wrap justify-center gap-2 md:justify-end">
              @if (sesion.puede('seguridad.usuarios.editar')) {
                <button hlmBtn variant="outline" size="sm" (click)="editando.set(u)">
                  <ng-icon name="lucidePencil" />Editar
                </button>
              }
              <!-- La misma persona: sus equipos y líneas están en su ficha de Personas -->
              @if (ficha()?.personaId && sesion.puede('organizacion.personas.ver')) {
                <a hlmBtn variant="outline" size="sm" nxVer="persona" [nxVerId]="ficha()!.personaId"
                  ><ng-icon name="lucideBriefcase" />Equipos y líneas</a
                >
              }
              <!-- Su firma de correo: TI la ve y, si algo sale mal, la corrige solo para esta persona -->
              @if (ficha()?.personaId && sesion.puede('operaciones.firmas-correo.gestionar')) {
                <button hlmBtn variant="outline" size="sm" (click)="viendoFirma.set(true)">
                  <ng-icon name="lucideMail" />Firma de correo
                </button>
                <nx-firma-de-persona [personaId]="ficha()!.personaId!" [(abierto)]="viendoFirma" />
              }
            </div>
          </div>
        </nx-ficha-persona>

        <div class="grid gap-6 lg:grid-cols-2">
          <section class="rounded-xl border bg-card p-5 shadow-xs text-sm">
            <div class="mb-3 flex items-center justify-between gap-2">
              <h2 class="flex items-center gap-2 font-semibold">
                <ng-icon name="lucideShieldCheck" class="text-muted-foreground" />Roles
              </h2>
              @if (sesion.puede('seguridad.usuarios.editar') && !editandoRoles()) {
                <button hlmBtn size="sm" variant="ghost" (click)="editarRoles()">
                  Cambiar roles
                </button>
              }
            </div>
            @if (editandoRoles()) {
              <div class="grid max-h-56 gap-2 overflow-y-auto">
                @for (rol of opciones()?.roles ?? []; track rol.id) {
                  <label class="flex items-center gap-2" [class.opacity-50]="!rol.asignable">
                    <input
                      type="checkbox"
                      class="size-4 accent-primary"
                      [checked]="roles().has(rol.id)"
                      [disabled]="!rol.asignable"
                      (change)="alternar(roles, rol.id)"
                    />
                    {{ rol.nombre }}
                  </label>
                }
              </div>
              @if (error()) {
                <p class="mt-2 text-destructive">{{ error() }}</p>
              }
              <div class="mt-3 flex justify-end gap-2">
                <button hlmBtn size="sm" variant="outline" (click)="editandoRoles.set(false)">
                  Cancelar
                </button>
                <button hlmBtn size="sm" [disabled]="guardando()" (click)="guardarRoles()">
                  Guardar roles
                </button>
              </div>
            } @else {
              <div class="flex flex-wrap gap-1">
                @for (rol of u.roles; track rol.id) {
                  <span hlmBadge variant="outline">{{ rol.nombre }}</span>
                } @empty {
                  <span class="text-muted-foreground">Sin roles.</span>
                }
              </div>
              <p class="mt-3 text-muted-foreground">
                {{ u.permisos.length }} {{ u.permisos.length === 1 ? 'permiso' : 'permisos' }} en
                total (por roles y directos).
              </p>
            }
          </section>

          <section class="rounded-xl border bg-card p-5 shadow-xs text-sm">
            <div class="mb-3 flex items-center justify-between gap-2">
              <h2 class="flex items-center gap-2 font-semibold">
                <ng-icon name="lucideKey" class="text-muted-foreground" />Permisos directos
              </h2>
              @if (puedeAsignarPermisos() && !editandoPermisos()) {
                <button hlmBtn size="sm" variant="ghost" (click)="editarPermisos()">
                  Cambiar permisos
                </button>
              }
            </div>
            @if (editandoPermisos()) {
              <input
                hlmInput
                class="mb-2 w-full max-w-sm"
                placeholder="Buscar permisos..."
                [ngModel]="filtroPermisos()"
                (ngModelChange)="filtroPermisos.set($event)"
              />
              <div class="grid max-h-72 gap-1.5 overflow-y-auto sm:grid-cols-2">
                @for (permiso of permisosVisibles(); track permiso.id) {
                  <label class="flex items-center gap-2">
                    <input
                      type="checkbox"
                      class="size-4 accent-primary"
                      [checked]="permisos().has(permiso.id)"
                      (change)="alternar(permisos, permiso.id)"
                    />
                    <span class="font-mono text-xs">{{ permiso.nombre }}</span>
                  </label>
                }
              </div>
              @if (error()) {
                <p class="mt-2 text-destructive">{{ error() }}</p>
              }
              <div class="mt-3 flex justify-end gap-2">
                <button hlmBtn size="sm" variant="outline" (click)="editandoPermisos.set(false)">
                  Cancelar
                </button>
                <button hlmBtn size="sm" [disabled]="guardando()" (click)="guardarPermisos()">
                  Guardar permisos
                </button>
              </div>
            } @else {
              <div class="flex flex-wrap gap-1">
                @for (permiso of u.permisosDirectos; track permiso.id) {
                  <span hlmBadge variant="outline" class="font-mono">{{ permiso.nombre }}</span>
                } @empty {
                  <span class="text-muted-foreground"
                    >Sin permisos directos: todo le llega por sus roles.</span
                  >
                }
              </div>
            }
          </section>
        </div>
      </div>

      <nx-usuario-formulario
        [usuario]="editando()"
        (cerrado)="editando.set(null)"
        (guardado)="alGuardar()"
      />
    } @else {
      <div class="mt-4 flex flex-col gap-6">
        <div class="h-48 animate-pulse rounded-2xl bg-muted"></div>
        <div class="grid gap-6 lg:grid-cols-2">
          <div class="h-48 animate-pulse rounded-xl bg-muted"></div>
          <div class="h-48 animate-pulse rounded-xl bg-muted"></div>
        </div>
      </div>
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
  /** Su ficha (portada con su empresa, trabajo y a quién reporta), con lo de hoy en RR.HH. */
  readonly ficha = signal<FichaPersona | null>(null);
  readonly noEncontrado = signal(false);
  readonly editando = signal<DetalleUsuario | null>(null);
  /** El modal con su firma de correo */
  readonly viendoFirma = signal(false);
  readonly opciones = signal<OpcionesUsuario | null>(null);

  readonly editandoRoles = signal(false);
  readonly editandoPermisos = signal(false);
  readonly roles = signal<Set<number>>(new Set());
  readonly permisos = signal<Set<number>>(new Set());
  readonly filtroPermisos = signal('');
  readonly error = signal<string | null>(null);
  readonly guardando = signal(false);

  readonly puedeAsignarPermisos = computed(
    () =>
      this.sesion.puede('seguridad.usuarios.editar') &&
      this.sesion.puede('seguridad.permisos.asignar'),
  );
  readonly permisosVisibles = computed(() => {
    const texto = this.filtroPermisos().trim().toLowerCase();

    return (this.opciones()?.permisos ?? []).filter(
      (permiso) => !texto || permiso.nombre.toLowerCase().includes(texto),
    );
  });

  async ngOnInit(): Promise<void> {
    await this.cargar();
    if (this.editar() === '1' && this.usuario() && this.sesion.puede('seguridad.usuarios.editar')) {
      this.editando.set(this.usuario());
    }
  }

  async cargar(): Promise<void> {
    try {
      const [usuario, ficha] = await Promise.all([
        this.http.get<DetalleUsuario>(`${API_USUARIOS}/${this.id()}`),
        this.http.get<FichaPersona>(`${API_USUARIOS}/${this.id()}/ficha`).catch(() => null),
      ]);
      this.usuario.set(usuario);
      this.ficha.set(ficha);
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

  async guardarRoles(): Promise<void> {
    if (
      await this.enviar(
        `${API_USUARIOS}/${this.id()}/roles`,
        { roles: [...this.roles()] },
        'Roles actualizados.',
      )
    ) {
      this.editandoRoles.set(false);
    }
  }

  async guardarPermisos(): Promise<void> {
    if (
      await this.enviar(
        `${API_USUARIOS}/${this.id()}/permisos`,
        { permisos: [...this.permisos()] },
        'Permisos actualizados.',
      )
    ) {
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
