import { DatePipe } from '@angular/common';
import { Component, OnInit, inject, input, signal } from '@angular/core';
import { RouterLink } from '@angular/router';
import { NgIcon, provideIcons } from '@ng-icons/core';
import { lucideWrench } from '@ng-icons/lucide';
import { ApiService } from '../../nucleo/api.service';
import { avisos } from '../../nucleo/avisos';

/** Una atención de soporte del equipo: el problema que tuvo y la solución aplicada (ticket resuelto) */
export interface AtencionEquipo {
  ticketId: number;
  codigo: string;
  titulo: string;
  estado: string;
  estadoEtiqueta: string;
  problema: string;
  solucion: string | null;
  tecnico: string | null;
  fecha: string | null;
}

/** Color del estado del ticket en el historial: cerrado (confirmado) en verde, resuelto en azul, reabierto en ámbar */
const CLASES_ESTADO: Record<string, string> = {
  cerrado: 'bg-emerald-100 text-emerald-800 dark:bg-emerald-950 dark:text-emerald-300',
  resuelto: 'bg-sky-100 text-sky-800 dark:bg-sky-950 dark:text-sky-300',
};

/**
 * Historial de soporte del equipo: cada vez que un ticket suyo se resolvió, cuál fue el problema y
 * qué solución se aplicó, con el técnico y el ticket. Es la constancia de las atenciones.
 */
@Component({
  selector: 'nx-soporte-equipo',
  imports: [DatePipe, RouterLink, NgIcon],
  providers: [provideIcons({ lucideWrench })],
  template: `
    <section class="rounded-xl border bg-card p-5 shadow-xs">
      <h2 class="mb-4 flex items-center gap-2 font-semibold"><ng-icon name="lucideWrench" class="text-muted-foreground" /><span>Atenciones de soporte</span></h2>
      @if (atenciones(); as lista) {
        <ol class="relative ml-2 border-l">
          @for (a of lista; track $index) {
            <li class="mb-6 ml-5 last:mb-0">
              <span class="absolute -left-[5px] mt-1.5 size-2.5 rounded-full bg-primary ring-4 ring-card"></span>
              <div class="flex flex-wrap items-center gap-x-2 gap-y-1">
                <a class="font-mono text-sm font-semibold text-primary hover:underline" [routerLink]="['/soporte/tickets', a.ticketId]">{{ a.codigo }}</a>
                <span class="rounded-full px-2 py-0.5 text-[11px] font-semibold" [class]="clase(a.estado)">{{ a.estadoEtiqueta }}</span>
                <span class="text-xs text-muted-foreground">
                  {{ a.fecha ? (a.fecha | date: "d MMM yyyy, HH:mm") : 'Sin fecha' }}{{ a.tecnico ? ' · ' + a.tecnico : '' }}
                </span>
              </div>
              <p class="mt-0.5 text-xs text-muted-foreground">{{ a.titulo }}</p>
              <dl class="mt-2 grid gap-2 text-sm sm:grid-cols-2">
                <div class="rounded-lg bg-muted/40 p-3">
                  <dt class="text-[11px] font-medium tracking-wider text-muted-foreground uppercase">Problema</dt>
                  <dd class="mt-0.5 whitespace-pre-line">{{ a.problema }}</dd>
                </div>
                <div class="rounded-lg bg-muted/40 p-3">
                  <dt class="text-[11px] font-medium tracking-wider text-muted-foreground uppercase">Solución</dt>
                  <dd class="mt-0.5 whitespace-pre-line">{{ a.solucion ?? '—' }}</dd>
                </div>
              </dl>
            </li>
          } @empty {
            <li class="ml-5 text-sm text-muted-foreground">Este equipo aún no tiene atenciones de soporte registradas.</li>
          }
        </ol>
      } @else {
        <div class="space-y-3">
          <div class="h-20 animate-pulse rounded-lg bg-muted"></div>
          <div class="h-20 animate-pulse rounded-lg bg-muted"></div>
        </div>
      }
    </section>
  `,
})
export class SoporteEquipo implements OnInit {
  readonly etiqueta = input.required<string>();

  private readonly http = inject(ApiService);
  readonly atenciones = signal<AtencionEquipo[] | null>(null);

  async ngOnInit(): Promise<void> {
    try {
      this.atenciones.set(await this.http.get<AtencionEquipo[]>(`/api/inventario/equipos/${encodeURIComponent(this.etiqueta())}/atenciones`));
    } catch (error) {
      this.atenciones.set([]);
      avisos.error(error);
    }
  }

  clase(estado: string): string {
    return CLASES_ESTADO[estado] ?? 'bg-amber-100 text-amber-800 dark:bg-amber-950 dark:text-amber-300';
  }
}
