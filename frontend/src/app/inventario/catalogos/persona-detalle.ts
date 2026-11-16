import { Component, effect, inject, input, signal, untracked } from '@angular/core';
import { RouterLink } from '@angular/router';
import { NgIcon, provideIcons } from '@ng-icons/core';
import { lucideArrowRight, lucideUserRound } from '@ng-icons/lucide';
import { HlmButtonImports } from '@spartan-ng/helm/button';
import { FichaPersona, FichaPersonaComponente } from '../../compartido/ficha-persona';
import { ApiService, ErrorApi } from '../../nucleo/api.service';
import { avisos } from '../../nucleo/avisos';
import { nombreApp } from '../../nucleo/marca';
import { SesionService } from '../../nucleo/sesion.service';

/**
 * Ficha de una persona (Registro maestro › Personas): la misma que ve cada uno en Mi perfil (portada con el logo de su
 * empresa, trabajo y a quién reporta, de RR.HH.) y su usuario de Nexus, si tiene.
 */
@Component({
  selector: 'nx-persona-detalle',
  imports: [RouterLink, NgIcon, HlmButtonImports, FichaPersonaComponente],
  providers: [provideIcons({ lucideArrowRight, lucideUserRound })],
  template: `
    <a
      routerLink="/inventario/personas"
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
        <path d="M19 12H5" /></svg
      ><span>Personas</span></a
    >
    @if (noEncontrada()) {
      <div class="mt-4 rounded-xl border bg-card p-10 text-center shadow-xs">
        <p class="font-semibold">La persona no existe.</p>
      </div>
    } @else {
      <nx-ficha-persona class="mt-4" [ficha]="ficha()">
        <section class="rounded-xl border bg-card shadow-xs">
          <h2 class="border-b px-5 py-3 font-semibold">Usuario de {{ app }}</h2>
          <div class="flex flex-wrap items-center gap-3 px-5 py-4 text-sm">
            <span
              class="grid size-9 shrink-0 place-items-center rounded-lg bg-muted text-muted-foreground"
              ><ng-icon name="lucideUserRound" size="16"
            /></span>
            <div class="min-w-0 flex-1">
              @if (ficha(); as f) {
                @if (f.usuarioId) {
                  <p class="font-medium">{{ f.correo ?? f.nombre }}</p>
                  <p
                    class="text-xs"
                    [class]="f.usuarioActivo ? 'text-emerald-600' : 'text-muted-foreground'"
                  >
                    {{
                      f.usuarioActivo
                        ? 'Usuario activo: la persona sigue su estado'
                        : 'Usuario inactivo: la persona también queda inactiva'
                    }}
                  </p>
                } @else {
                  <p class="font-medium">Sin usuario</p>
                  <p class="text-xs text-muted-foreground">
                    Recibe equipos y líneas, pero no entra a {{ app }}.
                  </p>
                }
              } @else {
                <p class="text-muted-foreground">…</p>
              }
            </div>
            @if (ficha()?.usuarioId && sesion.puede('seguridad.usuarios.ver')) {
              <a
                hlmBtn
                variant="outline"
                size="sm"
                [routerLink]="['/seguridad/usuarios', ficha()!.usuarioId]"
                >Ver usuario<ng-icon name="lucideArrowRight"
              /></a>
            }
          </div>
        </section>
      </nx-ficha-persona>
    }
  `,
})
export class PersonaDetalle {
  /** El nombre del sistema (APP_NOMBRE) */
  protected readonly app = nombreApp();
  private readonly http = inject(ApiService);
  protected readonly sesion = inject(SesionService);

  /** De la ruta /inventario/personas/:id */
  readonly id = input.required<string>();

  readonly ficha = signal<FichaPersona | null>(null);
  readonly noEncontrada = signal(false);

  constructor() {
    effect(() => {
      const id = this.id();
      untracked(() => void this.cargar(id));
    });
  }

  private async cargar(id: string): Promise<void> {
    this.ficha.set(null);
    this.noEncontrada.set(false);
    try {
      this.ficha.set(await this.http.get<FichaPersona>(`/api/organizacion/personas/${id}/ficha`));
    } catch (error) {
      if (ErrorApi.desde(error).estado === 404) {
        this.noEncontrada.set(true);
      } else {
        avisos.error(error);
      }
    }
  }
}
