import { Component, inject } from '@angular/core';
import { ActivatedRoute } from '@angular/router';
import { SesionService } from '../../nucleo/sesion.service';

/** Dashboard (Fase 0: saludo y roles; los indicadores llegan con cada módulo). */
@Component({
  selector: 'nx-inicio',
  template: `
    @if (sinPermiso) {
      <p class="mb-4 rounded-lg border border-amber-200 bg-amber-50 p-3 text-sm text-amber-900">
        No tienes permiso para entrar a esa pantalla.
      </p>
    }
    <h1 class="text-2xl font-bold">Hola, {{ sesion.usuario()?.nombre }}</h1>
    <p class="text-muted-foreground">Nexus v2 · {{ sesion.usuario()?.roles?.join(', ') || 'sin rol' }}</p>
  `,
})
export class Inicio {
  protected readonly sesion = inject(SesionService);
  protected readonly sinPermiso = inject(ActivatedRoute).snapshot.queryParamMap.has('sinPermiso');
}
