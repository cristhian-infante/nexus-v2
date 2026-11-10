import { DatePipe } from '@angular/common';
import { Component, OnInit, computed, inject, signal } from '@angular/core';
import { RouterLink } from '@angular/router';
import { NgIcon, provideIcons } from '@ng-icons/core';
import { lucideChevronRight, lucidePalmtree, lucideUpload } from '@ng-icons/lucide';
import { ApiService } from '../../nucleo/api.service';
import { avisos } from '../../nucleo/avisos';
import { API_VACACIONES, CLASES_ESTADO, FilaVacacion } from './vacaciones.modelo';

/** Mis vacaciones: todas las del usuario (primero las que esperan su formato, como v1), para subirlo y ver su estado. */
@Component({
  selector: 'nx-mis-vacaciones',
  imports: [RouterLink, DatePipe, NgIcon],
  providers: [provideIcons({ lucideChevronRight, lucidePalmtree, lucideUpload })],
  template: `
    <div class="flex flex-col gap-5">
      <div>
        <h1 class="text-2xl font-bold tracking-tight">Mis vacaciones</h1>
        <p class="text-sm text-muted-foreground">Cuando TI registra tus vacaciones, entra aquí para subir tu formato en Excel.</p>
      </div>

      @if (porSubir() > 0) {
        <p class="flex items-start gap-2 rounded-xl border border-amber-300 bg-amber-50 px-4 py-3 text-sm text-amber-900 dark:border-amber-800 dark:bg-amber-950/40 dark:text-amber-200">
          <ng-icon name="lucideUpload" class="mt-0.5 shrink-0" />
          <span>
            <strong>{{ porSubir() === 1 ? 'Tienes unas vacaciones esperando tu formato.' : 'Tienes ' + porSubir() + ' vacaciones esperando tu formato.' }}</strong>
            Ábrelas y sube tu formato de vacaciones en Excel.
          </span>
        </p>
      }

      @if (vacaciones(); as lista) {
        <ul class="grid gap-3 md:grid-cols-2">
          @for (v of lista; track v.id) {
            <li>
              <a
                class="group flex h-full flex-col gap-3 rounded-xl border bg-card p-4 shadow-xs transition hover:border-primary/30 hover:shadow-sm"
                [class.border-amber-300]="v.estado === 'creado'"
                [routerLink]="['/operaciones/vacaciones', v.id]"
              >
                <div class="flex items-start justify-between gap-2">
                  <div class="flex items-center gap-3">
                    <span class="grid size-10 shrink-0 place-items-center rounded-lg bg-primary/10 text-primary"><ng-icon name="lucidePalmtree" size="19" /></span>
                    <div>
                      <p class="font-mono text-sm font-semibold">{{ v.codigo }}</p>
                      <p class="text-xs text-muted-foreground">{{ v.dias }} {{ v.dias === 1 ? 'día' : 'días' }}</p>
                    </div>
                  </div>
                  <span class="shrink-0 rounded-full px-2 py-0.5 text-xs font-semibold" [class]="clases[v.estado]">{{ v.estadoEtiqueta }}</span>
                </div>
                <p class="text-sm">
                  Del <strong>{{ v.fechaInicio | date: "d 'de' MMMM" }}</strong> al <strong>{{ v.fechaFin | date: "d 'de' MMMM 'de' yyyy" }}</strong>
                </p>
                @if (v.observaciones) {
                  <p class="line-clamp-2 text-xs text-muted-foreground">{{ v.observaciones }}</p>
                }
                @if (v.estado === 'creado') {
                  <p class="mt-auto flex items-center gap-1.5 text-sm font-medium text-amber-700 dark:text-amber-400">
                    <ng-icon name="lucideUpload" size="15" />Sube tu formato
                    <ng-icon name="lucideChevronRight" size="15" class="ml-auto transition group-hover:translate-x-0.5" />
                  </p>
                }
              </a>
            </li>
          } @empty {
            <li class="col-span-full flex flex-col items-center gap-2 rounded-xl border border-dashed bg-card py-12 text-center text-muted-foreground">
              <ng-icon name="lucidePalmtree" size="28" class="opacity-40" />
              No tienes vacaciones registradas.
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
export class MisVacaciones implements OnInit {
  private readonly http = inject(ApiService);
  protected readonly clases = CLASES_ESTADO;
  readonly vacaciones = signal<FilaVacacion[] | null>(null);
  readonly porSubir = computed(() => (this.vacaciones() ?? []).filter((v) => v.estado === 'creado').length);

  async ngOnInit(): Promise<void> {
    try {
      const mias = await this.http.get<FilaVacacion[]>(`${API_VACACIONES}/mias`);
      // Las que esperan el formato van primero; el resto, como llegan (de la más reciente a la más antigua)
      this.vacaciones.set([...mias.filter((v) => v.estado === 'creado'), ...mias.filter((v) => v.estado !== 'creado')]);
    } catch (error) {
      this.vacaciones.set([]);
      avisos.error(error);
    }
  }
}
