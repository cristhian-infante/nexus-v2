import { DatePipe } from '@angular/common';
import { Component, OnInit, computed, inject, signal } from '@angular/core';
import { RouterLink } from '@angular/router';
import { NgIcon, provideIcons } from '@ng-icons/core';
import { lucideExternalLink } from '@ng-icons/lucide';
import { HlmButtonImports } from '@spartan-ng/helm/button';
import { HlmDialogImports } from '@spartan-ng/helm/dialog';
import { HlmTableImports } from '@spartan-ng/helm/table';
import { ApiService } from '../../nucleo/api.service';
import { avisos } from '../../nucleo/avisos';
import { SesionService } from '../../nucleo/sesion.service';
import { GarantiasEquipo } from './garantias-equipo';
import { CasoGarantia, claseCaso, etiquetaCaso, conIntervenciones } from './garantias.modelo';

/** Inventario › Garantías en curso: los equipos que siguen con el proveedor, los que llevan más tiempo primero. */
@Component({
  selector: 'nx-garantias-en-curso',
  imports: [
    DatePipe,
    RouterLink,
    NgIcon,
    HlmButtonImports,
    HlmDialogImports,
    HlmTableImports,
    GarantiasEquipo,
  ],
  providers: [provideIcons({ lucideExternalLink })],
  template: `
    <div class="flex flex-col gap-4">
      <div>
        <h1 class="text-2xl font-bold tracking-tight">Garantías en curso</h1>
        <p class="text-sm text-muted-foreground">
          Casos de garantía abiertos: equipos que esperan al técnico del proveedor (siguen en uso) o
          que el proveedor se llevó. Los que pasan de 15 días se marcan en rojo. Pulsa un caso para ver
          su falla, sus intervenciones y registrar lo que hizo el proveedor.
        </p>
      </div>

      @if (casos(); as lista) {
        @if (demorados() > 0) {
          <p
            class="rounded-lg border border-red-200 bg-red-50 px-3 py-2 text-sm text-red-800 dark:border-red-900 dark:bg-red-950/40 dark:text-red-300"
          >
            {{ demorados() }} {{ demorados() === 1 ? 'equipo lleva' : 'equipos llevan' }} más de 15
            días con el proveedor: conviene llamar al proveedor.
          </p>
        }
        <div class="overflow-hidden rounded-xl border bg-card shadow-xs">
          <div hlmTableContainer>
            <table hlmTable>
              <thead hlmTHead>
                <tr hlmTr>
                  <th hlmTh>Equipo</th>
                  <th hlmTh class="hidden md:table-cell">Asignado a</th>
                  <th hlmTh>Proveedor / caso</th>
                  <th hlmTh>Estado</th>
                  <th hlmTh class="text-right">Días</th>
                </tr>
              </thead>
              <tbody hlmTBody>
                @for (c of lista; track c.id) {
                  <tr hlmTr class="cursor-pointer" (click)="abierto.set(c.id)">
                    <td hlmTd class="max-w-xs">
                      <button
                        type="button"
                        class="font-mono font-medium text-primary hover:underline"
                        (click)="abierto.set(c.id); $event.stopPropagation()"
                      >
                        {{ c.etiqueta }}
                      </button>
                      <p class="text-xs text-muted-foreground">{{ c.equipo ?? '' }}</p>
                      <p class="mt-0.5 line-clamp-2 text-xs" [title]="c.falla">
                        <span class="text-muted-foreground">Falla:</span> {{ c.falla }}
                      </p>
                    </td>
                    <td hlmTd class="hidden text-sm md:table-cell">{{ c.persona ?? '—' }}</td>
                    <td hlmTd>
                      <p class="text-sm">{{ c.proveedor }}</p>
                      <p class="text-xs text-muted-foreground">
                        {{ c.numeroCaso ?? 'Sin N° de caso' }} · desde
                        {{ c.fechaEnvio ?? c.fechaReporte | date: 'dd/MM/yyyy' }}
                      </p>
                    </td>
                    <td hlmTd>
                      <span
                        class="rounded-full px-2 py-0.5 text-[11px] font-semibold"
                        [class]="clase(c)"
                        >{{ texto(c) }}</span
                      >
                      @if (c.intervenciones.length > 0) {
                        <p class="mt-1 text-xs text-muted-foreground">
                          {{ c.intervenciones.length }}
                          {{ c.intervenciones.length === 1 ? 'intervención' : 'intervenciones' }}
                        </p>
                      }
                    </td>
                    <td
                      hlmTd
                      class="text-right tabular-nums"
                      [class.text-destructive]="c.demorado"
                      [class.font-semibold]="c.demorado"
                    >
                      {{ c.diasFuera }}
                    </td>
                  </tr>
                } @empty {
                  <tr hlmTr>
                    <td hlmTd colspan="5" class="py-10 text-center text-muted-foreground">
                      No hay equipos en garantía. Se envían desde la ficha de cada equipo.
                    </td>
                  </tr>
                }
              </tbody>
            </table>
          </div>
        </div>
      } @else {
        <div class="h-40 animate-pulse rounded-xl bg-muted"></div>
      }
    </div>

    <!-- Solo el caso de garantía (no toda la ficha del equipo) -->
    <hlm-dialog [state]="casoAbierto() ? 'open' : 'closed'" (closed)="cerrarPanel()">
      <hlm-dialog-content
        *hlmDialogPortal="let ctx"
        class="max-h-[90vh] overflow-y-auto sm:max-w-2xl"
      >
        @if (casoAbierto(); as c) {
          <hlm-dialog-header>
            <h3 hlmDialogTitle>
              Garantía · <span class="font-mono">{{ c.etiqueta }}</span>
            </h3>
            <p hlmDialogDescription>
              {{ c.equipo ?? 'Equipo' }}{{ c.persona ? ' · ' + c.persona : '' }} · {{ c.diasFuera }}
              {{ c.diasFuera === 1 ? 'día' : 'días' }} abierto
            </p>
          </hlm-dialog-header>
          <nx-garantias-equipo
            [etiqueta]="c.etiqueta"
            [soloCaso]="c.id"
            [puedeGestionar]="puedeGestionar"
            (cambio)="cambiado.set(true)"
          />
          <div class="flex justify-end border-t pt-3">
            <a
              hlmBtn
              variant="ghost"
              size="sm"
              [routerLink]="['/inventario/equipos', c.etiqueta]"
              [queryParams]="{ pestana: 'soporte' }"
              >Ver ficha del equipo <ng-icon name="lucideExternalLink"
            /></a>
          </div>
        }
      </hlm-dialog-content>
    </hlm-dialog>
  `,
})
export class GarantiasEnCurso implements OnInit {
  private readonly http = inject(ApiService);

  protected readonly clase = claseCaso;
  protected readonly texto = etiquetaCaso;
  protected readonly puedeGestionar = inject(SesionService).puede('inventario.equipos.cambiar-estado');
  readonly casos = signal<CasoGarantia[] | null>(null);
  readonly demorados = computed(() => (this.casos() ?? []).filter((c) => c.demorado).length);
  /** El caso que se ve en el panel */
  readonly abierto = signal<number | null>(null);
  readonly casoAbierto = computed(() => (this.casos() ?? []).find((c) => c.id === this.abierto()) ?? null);
  /** Se registró algo en el panel: al cerrarlo se vuelve a cargar la lista */
  readonly cambiado = signal(false);

  async cerrarPanel(): Promise<void> {
    this.abierto.set(null);
    if (this.cambiado()) {
      this.cambiado.set(false);
      await this.ngOnInit();
    }
  }

  async ngOnInit(): Promise<void> {
    try {
      this.casos.set(conIntervenciones(await this.http.get<CasoGarantia[]>('/api/inventario/garantias')));
    } catch (error) {
      this.casos.set([]);
      avisos.error(error);
    }
  }
}
