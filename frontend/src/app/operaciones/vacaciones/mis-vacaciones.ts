import { DatePipe } from '@angular/common';
import { Component, OnInit, inject, signal } from '@angular/core';
import { RouterLink } from '@angular/router';
import { ApiService } from '../../nucleo/api.service';
import { avisos } from '../../nucleo/avisos';
import { API_VACACIONES, CLASES_ESTADO, FilaVacacion } from './vacaciones.modelo';

/** Mis vacaciones: todas las del usuario, para subir el formato y ver su estado. */
@Component({
  selector: 'nx-mis-vacaciones',
  imports: [RouterLink, DatePipe],
  template: `
    <div class="flex flex-col gap-4">
      <div>
        <h1 class="text-2xl font-bold tracking-tight">Mis vacaciones</h1>
        <p class="text-muted-foreground">Cuando TI registra tus vacaciones, entra aquí para subir tu formato en Excel.</p>
      </div>
      <ul class="divide-y rounded-lg border">
        @for (v of vacaciones(); track v.id) {
          <li>
            <a class="flex flex-wrap items-center justify-between gap-2 px-4 py-3 hover:bg-muted/50" [routerLink]="['/operaciones/vacaciones', v.id]">
              <span>
                <span class="font-mono font-semibold">{{ v.codigo }}</span>
                <span class="text-muted-foreground"> · {{ v.fechaInicio | date: 'dd/MM/yyyy' }} al {{ v.fechaFin | date: 'dd/MM/yyyy' }} ({{ v.dias }} días)</span>
              </span>
              <span class="rounded-full px-2 py-0.5 text-xs font-semibold" [class]="clases[v.estado]">{{ v.estadoEtiqueta }}</span>
            </a>
          </li>
        } @empty {
          <li class="px-4 py-8 text-center text-muted-foreground">No tienes vacaciones registradas.</li>
        }
      </ul>
    </div>
  `,
})
export class MisVacaciones implements OnInit {
  private readonly http = inject(ApiService);
  protected readonly clases = CLASES_ESTADO;
  readonly vacaciones = signal<FilaVacacion[]>([]);

  async ngOnInit(): Promise<void> {
    try {
      this.vacaciones.set(await this.http.get<FilaVacacion[]>(`${API_VACACIONES}/mias`));
    } catch (error) {
      avisos.error(error);
    }
  }
}
