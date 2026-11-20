import { DatePipe } from '@angular/common';
import { Component, OnInit, inject, signal } from '@angular/core';
import { RouterLink } from '@angular/router';
import { NgIcon, provideIcons } from '@ng-icons/core';
import { lucideChevronRight, lucideMail, lucidePencil } from '@ng-icons/lucide';
import { HlmButtonImports } from '@spartan-ng/helm/button';
import { ApiService } from '../../nucleo/api.service';
import { avisos } from '../../nucleo/avisos';

interface EmpresaConPlantilla {
  empresaId: number;
  empresa: string;
  tieneFondo: boolean;
  campos: number;
  actualizadoEn: string | null;
}

/**
 * Firmas de correo: cada empresa con su plantilla. TI sube el fondo (hecho en Illustrator) y acomoda los datos; cada
 * persona de esa empresa ve y descarga su firma en su dashboard.
 */
@Component({
  selector: 'nx-firmas-correo',
  imports: [RouterLink, DatePipe, NgIcon, HlmButtonImports],
  providers: [provideIcons({ lucideChevronRight, lucideMail, lucidePencil })],
  template: `
    <div class="flex flex-col gap-6">
      <div class="flex flex-wrap items-start justify-between gap-3">
        <div class="min-w-0">
          <h1 class="text-2xl font-bold tracking-tight">Firmas de correo</h1>
          <p class="text-sm text-muted-foreground">
            Arma la plantilla de cada empresa: sube su fondo y acomoda los datos. Cada persona
            descarga su firma desde su dashboard, siempre con su cargo y la dirección de su sede al
            día.
          </p>
        </div>
        <a hlmBtn variant="outline" routerLink="/operaciones/firmas-correo/manual"
          ><ng-icon name="lucidePencil" />Crear firma manual</a
        >
      </div>

      <div class="divide-y overflow-hidden rounded-xl border bg-card shadow-xs">
        @for (e of empresas(); track e.empresaId) {
          <a
            [routerLink]="['/operaciones/firmas-correo', e.empresaId]"
            class="flex items-center gap-3 px-4 py-3 hover:bg-muted/40"
          >
            <span
              class="grid size-9 shrink-0 place-items-center rounded-lg bg-muted text-muted-foreground"
              ><ng-icon name="lucideMail" size="18"
            /></span>
            <span class="min-w-0 flex-1">
              <span class="block truncate font-medium">{{ e.empresa }}</span>
              <span class="block text-xs text-muted-foreground">
                @if (e.tieneFondo && e.campos > 0) {
                  Lista · {{ e.campos }} {{ e.campos === 1 ? 'campo' : 'campos' }}
                  @if (e.actualizadoEn) {
                    · actualizada el {{ e.actualizadoEn | date: 'dd/MM/yyyy' }}
                  }
                } @else if (e.tieneFondo) {
                  Falta acomodar los datos
                } @else {
                  Sin plantilla
                }
              </span>
            </span>
            <span
              class="shrink-0 rounded-full px-2 py-0.5 text-xs font-semibold"
              [class]="
                e.tieneFondo && e.campos > 0
                  ? 'bg-emerald-500/15 text-emerald-700 dark:text-emerald-400'
                  : 'bg-muted text-muted-foreground'
              "
              >{{ e.tieneFondo && e.campos > 0 ? 'Lista' : 'Pendiente' }}</span
            >
            <ng-icon name="lucideChevronRight" size="16" class="shrink-0 text-muted-foreground" />
          </a>
        } @empty {
          <p class="px-4 py-8 text-center text-sm text-muted-foreground">
            {{ cargando() ? 'Cargando...' : 'No hay empresas activas.' }}
          </p>
        }
      </div>
    </div>
  `,
})
export class FirmasCorreo implements OnInit {
  private readonly http = inject(ApiService);

  readonly empresas = signal<EmpresaConPlantilla[]>([]);
  readonly cargando = signal(true);

  async ngOnInit(): Promise<void> {
    try {
      this.empresas.set(
        await this.http.get<EmpresaConPlantilla[]>('/api/operaciones/firmas-correo/plantillas'),
      );
    } catch (error) {
      avisos.error(error);
    } finally {
      this.cargando.set(false);
    }
  }
}
