import { DatePipe } from '@angular/common';
import { Component, OnInit, computed, inject, signal } from '@angular/core';
import { RouterLink } from '@angular/router';
import { NgIcon, provideIcons } from '@ng-icons/core';
import { lucideChevronRight, lucideSignature, lucideWrench } from '@ng-icons/lucide';
import { ApiService } from '../../nucleo/api.service';
import { avisos } from '../../nucleo/avisos';
import { API_MANTENIMIENTOS, ESTADOS_INFORME, MiMantenimiento } from './mantenimientos.modelo';

/** Mis mantenimientos: los informes de los equipos del usuario; los que esperan su firma van primero y destacados. */
@Component({
  selector: 'nx-mis-mantenimientos',
  imports: [RouterLink, DatePipe, NgIcon],
  providers: [provideIcons({ lucideChevronRight, lucideSignature, lucideWrench })],
  template: `
    <div class="flex flex-col gap-5">
      <div>
        <h1 class="text-2xl font-bold tracking-tight">Mis mantenimientos</h1>
        <p class="text-sm text-muted-foreground">Los mantenimientos de tus equipos. Cuando el técnico termina, revisa su informe y fírmalo.</p>
      </div>

      @if (porFirmar().length > 0) {
        <p class="flex items-start gap-2 rounded-xl border border-amber-300 bg-amber-50 px-4 py-3 text-sm text-amber-900 dark:border-amber-800 dark:bg-amber-950/40 dark:text-amber-200">
          <ng-icon name="lucideSignature" class="mt-0.5 shrink-0" />
          <span>
            <strong>{{ porFirmar().length === 1 ? 'Tienes un informe de mantenimiento por firmar.' : 'Tienes ' + porFirmar().length + ' informes de mantenimiento por firmar.' }}</strong>
            Revísalos y fírmalos, o recházalos si algo no está bien.
          </span>
        </p>
      }

      @if (mantenimientos(); as lista) {
        <ul class="grid gap-3 md:grid-cols-2">
          @for (m of lista; track m.id) {
            @let esPorFirmar = m.estado === 'POR_FIRMAR';
            <li>
              <a
                class="group flex h-full flex-col gap-3 rounded-xl border bg-card p-4 shadow-xs transition hover:border-primary/30 hover:shadow-sm"
                [class.border-amber-300]="esPorFirmar"
                [routerLink]="['/inventario/mantenimientos/informes', m.id]"
              >
                <div class="flex items-start justify-between gap-2">
                  <div class="flex min-w-0 items-center gap-3">
                    <span class="grid size-10 shrink-0 place-items-center rounded-lg bg-primary/10 text-primary"><ng-icon name="lucideWrench" size="19" /></span>
                    <div class="min-w-0">
                      <p class="font-mono text-sm font-semibold">{{ m.etiqueta }}</p>
                      <p class="truncate text-xs text-muted-foreground">{{ m.descripcion ?? '' }}</p>
                    </div>
                  </div>
                  <span class="shrink-0 rounded-full px-2 py-0.5 text-xs font-semibold" [class]="estados[m.estado].clase">{{ estados[m.estado].nombre }}</span>
                </div>
                <div class="text-sm">
                  <p class="truncate font-medium">{{ m.programacion }}</p>
                  <p class="text-xs text-muted-foreground">
                    {{ m.fechaProgramada | date: "d 'de' MMMM 'de' yyyy" }}{{ m.tecnico ? ' · ' + m.tecnico : '' }}{{ m.codigo ? ' · ' + m.codigo : '' }}
                  </p>
                </div>
                @if (esPorFirmar) {
                  <p class="mt-auto flex items-center gap-1.5 text-sm font-medium text-amber-700 dark:text-amber-400">
                    <ng-icon name="lucideSignature" size="15" />Revisar y firmar
                    <ng-icon name="lucideChevronRight" size="15" class="ml-auto transition group-hover:translate-x-0.5" />
                  </p>
                }
              </a>
            </li>
          } @empty {
            <li class="col-span-full flex flex-col items-center gap-2 rounded-xl border border-dashed bg-card py-12 text-center text-muted-foreground">
              <ng-icon name="lucideWrench" size="28" class="opacity-40" />
              No tienes mantenimientos registrados.
            </li>
          }
        </ul>
      } @else {
        <div class="grid gap-3 md:grid-cols-2">
          <div class="h-36 animate-pulse rounded-xl bg-muted"></div>
          <div class="h-36 animate-pulse rounded-xl bg-muted"></div>
        </div>
      }
    </div>
  `,
})
export class MisMantenimientos implements OnInit {
  private readonly http = inject(ApiService);
  protected readonly estados = ESTADOS_INFORME;
  readonly mantenimientos = signal<MiMantenimiento[] | null>(null);
  readonly porFirmar = computed(() => (this.mantenimientos() ?? []).filter((m) => m.estado === 'POR_FIRMAR'));

  ngOnInit(): void {
    this.cargar();
  }

  /** Al volver de un informe (pantalla conservada) se actualiza la lista */
  alVolver(): void {
    this.cargar();
  }

  private async cargar(): Promise<void> {
    try {
      const mios = await this.http.get<MiMantenimiento[]>(`${API_MANTENIMIENTOS}/mios`);
      // Los por firmar primero (el backend ya los ordena así; se asegura igual)
      this.mantenimientos.set([...mios.filter((m) => m.estado === 'POR_FIRMAR'), ...mios.filter((m) => m.estado !== 'POR_FIRMAR')]);
    } catch (error) {
      this.mantenimientos.update((actual) => actual ?? []);
      avisos.error(error);
    }
  }
}
