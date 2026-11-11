import { DatePipe } from '@angular/common';
import { Component, OnInit, computed, inject, signal } from '@angular/core';
import { RouterLink } from '@angular/router';
import { HlmTableImports } from '@spartan-ng/helm/table';
import { ApiService } from '../../nucleo/api.service';
import { avisos } from '../../nucleo/avisos';
import { CasoGarantia, claseCaso, etiquetaCaso } from './garantias.modelo';

/** Inventario › Garantías en curso: los equipos que siguen con el proveedor, los que llevan más tiempo primero. */
@Component({
  selector: 'nx-garantias-en-curso',
  imports: [DatePipe, RouterLink, HlmTableImports],
  template: `
    <div class="flex flex-col gap-4">
      <div>
        <h1 class="text-2xl font-bold tracking-tight">Garantías en curso</h1>
        <p class="text-sm text-muted-foreground">
          Casos de garantía abiertos: equipos que esperan al técnico del proveedor (siguen en uso) o
          que el proveedor se llevó. Los que pasan de 15 días se marcan en rojo. El caso se gestiona en
          la pestaña Soporte de cada equipo.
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
                  <tr hlmTr>
                    <td hlmTd>
                      <a
                        class="font-mono font-medium text-primary hover:underline"
                        [routerLink]="['/inventario/equipos', c.etiqueta]"
                        [queryParams]="{ pestana: 'soporte' }"
                        >{{ c.etiqueta }}</a
                      >
                      <p class="text-xs text-muted-foreground">{{ c.equipo ?? '' }}</p>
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
  `,
})
export class GarantiasEnCurso implements OnInit {
  private readonly http = inject(ApiService);

  protected readonly clase = claseCaso;
  protected readonly texto = etiquetaCaso;
  readonly casos = signal<CasoGarantia[] | null>(null);
  readonly demorados = computed(() => (this.casos() ?? []).filter((c) => c.demorado).length);

  async ngOnInit(): Promise<void> {
    try {
      this.casos.set(await this.http.get<CasoGarantia[]>('/api/inventario/garantias'));
    } catch (error) {
      this.casos.set([]);
      avisos.error(error);
    }
  }
}
