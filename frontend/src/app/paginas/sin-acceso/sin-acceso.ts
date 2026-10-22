import { Component, input } from '@angular/core';
import { HlmButtonImports } from '@spartan-ng/helm/button';
import { INICIAR_SESION } from '../../nucleo/guardias';

/** Cuando Microsoft no deja entrar (usuario inexistente o inactivo en Nexus): el motivo y reintentar. */
@Component({
  selector: 'nx-sin-acceso',
  imports: [HlmButtonImports],
  template: `
    <div class="flex min-h-screen items-center justify-center p-4">
      <div class="w-full max-w-md rounded-lg border p-8 text-center">
        <h1 class="text-xl font-bold">No pudiste ingresar a Nexus</h1>
        <p class="mt-2 text-muted-foreground">{{ motivo() || 'Ocurrió un problema al iniciar sesión con Microsoft.' }}</p>
        <a hlmBtn class="mt-6" [href]="iniciarSesion">Intentar de nuevo</a>
      </div>
    </div>
  `,
})
export class SinAcceso {
  /** ?motivo= */
  readonly motivo = input<string>();
  protected readonly iniciarSesion = INICIAR_SESION;
}
