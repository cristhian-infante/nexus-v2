import { Component, inject, signal } from '@angular/core';
import { Router } from '@angular/router';
import { NgIcon, provideIcons } from '@ng-icons/core';
import { HlmButtonImports } from '@spartan-ng/helm/button';
import { HlmDialogImports } from '@spartan-ng/helm/dialog';
import { SesionService } from '../nucleo/sesion.service';
import { ICONOS_NOVEDADES, PuntoNovedad, VersionNovedades } from './novedades.datos';
import { NovedadesService, debeMostrarAviso, novedadesDe, puntosDelAviso } from './novedades';

/**
 * Aviso "¿Qué hay de nuevo?": la primera vez que el usuario entra con una versión que no vio, lo
 * principal de ella (solo lo que puede usar). Al cerrarlo queda vista en la base, para todos sus dispositivos.
 */
@Component({
  selector: 'nx-que-hay-de-nuevo',
  imports: [NgIcon, HlmDialogImports, HlmButtonImports],
  providers: [provideIcons(ICONOS_NOVEDADES)],
  template: `
    <hlm-dialog [state]="abierto() ? 'open' : 'closed'" (closed)="cerrar()">
      <hlm-dialog-content *hlmDialogPortal="let ctx" class="sm:max-w-lg">
        @if (version(); as v) {
          <hlm-dialog-header>
            <p class="flex items-center gap-1.5 text-xs font-semibold tracking-wider text-primary uppercase">
              <ng-icon name="lucideSparkles" size="14" /> Nexus v{{ v.version }}
            </p>
            <h3 hlmDialogTitle>¿Qué hay de nuevo?</h3>
            @if (v.resumen) {
              <p hlmDialogDescription>{{ v.resumen }}</p>
            }
          </hlm-dialog-header>
          <ul class="flex flex-col gap-3 py-1">
            @for (punto of puntos(); track punto.texto) {
              <li class="flex gap-3">
                <span class="grid size-9 shrink-0 place-items-center rounded-lg bg-primary/10 text-primary">
                  <ng-icon [name]="punto.icono ?? 'lucideSparkles'" size="18" />
                </span>
                <span class="self-center text-sm leading-snug">{{ punto.texto }}</span>
              </li>
            }
          </ul>
          <hlm-dialog-footer>
            <button hlmBtn variant="outline" (click)="verTodas()">Ver todas las novedades</button>
            <button hlmBtn (click)="cerrar()">Entendido</button>
          </hlm-dialog-footer>
        }
      </hlm-dialog-content>
    </hlm-dialog>
  `,
})
export class QueHayDeNuevo {
  private readonly novedades = inject(NovedadesService);
  private readonly sesion = inject(SesionService);
  private readonly router = inject(Router);

  protected readonly abierto = signal(false);
  protected readonly version = signal<VersionNovedades | null>(null);
  protected readonly puntos = signal<PuntoNovedad[]>([]);

  constructor() {
    this.revisar();
  }

  private async revisar(): Promise<void> {
    const estado = await this.novedades.cargar();
    const puede = (permiso?: string | null): boolean => this.sesion.puede(permiso);
    if (!estado || !debeMostrarAviso(estado, puede)) {
      return;
    }
    const version = novedadesDe(estado.version)!;
    this.version.set(version);
    this.puntos.set(puntosDelAviso(version, puede));
    this.abierto.set(true);
  }

  protected cerrar(): void {
    if (!this.abierto()) {
      return;
    }
    this.abierto.set(false);
    this.novedades.marcarVista();
  }

  protected verTodas(): void {
    this.cerrar();
    this.router.navigate(['/novedades']);
  }
}
