import { Component, input } from '@angular/core';
import { HlmButtonImports } from '@spartan-ng/helm/button';
import { INICIAR_SESION } from '../../nucleo/guardias';
import { nombreApp } from '../../nucleo/marca';

/** Cuando Microsoft no deja entrar (usuario inexistente o inactivo en Nexus): el motivo y reintentar. */
@Component({
  selector: 'nx-sin-acceso',
  imports: [HlmButtonImports],
  template: `
    <div class="flex min-h-svh items-center justify-center bg-background p-4">
      <div class="w-full max-w-md text-center">
        <img src="/images/logos/oceanocorp.png" alt="Oceano Corp" class="mx-auto mb-10 h-10 w-auto object-contain dark:brightness-0 dark:invert" />
        <div class="rounded-2xl border bg-card p-8 shadow-sm">
          <span class="mx-auto grid size-14 place-items-center rounded-full bg-amber-100 text-amber-700 dark:bg-amber-950 dark:text-amber-300">
            <svg class="size-7" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><rect width="18" height="11" x="3" y="11" rx="2" ry="2"/><path d="M7 11V7a5 5 0 0 1 10 0v4"/></svg>
          </span>
          <h1 class="mt-5 text-xl font-bold tracking-tight">No pudiste ingresar a {{ app }}</h1>
          <p class="mt-2 text-sm text-muted-foreground">{{ motivo() || 'Ocurrió un problema al iniciar sesión con Microsoft.' }}</p>
          <a hlmBtn class="mt-6 w-full" [href]="iniciarSesion">Intentar de nuevo</a>
          <p class="mt-4 text-xs text-muted-foreground">Si crees que deberías tener acceso, pídelo a TI.</p>
        </div>
      </div>
    </div>
  `,
})
export class SinAcceso {
  /** El nombre del sistema (APP_NOMBRE) */
  protected readonly app = nombreApp();
  /** ?motivo= */
  readonly motivo = input<string>();
  protected readonly iniciarSesion = INICIAR_SESION;
}
