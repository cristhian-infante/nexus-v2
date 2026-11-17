import { DecimalPipe, NgTemplateOutlet } from '@angular/common';
import { Component, OnInit, computed, inject, signal } from '@angular/core';

import { NgIcon, provideIcons } from '@ng-icons/core';
import { lucideHeadset } from '@ng-icons/lucide';
import { ApiService } from '../../nucleo/api.service';
import { avisos } from '../../nucleo/avisos';

interface Barra {
  nombre: string;
  total: number;
}

/** Lo que devuelve GET /api/panel/gerencia */
interface Tablero {
  inventario: {
    total: number;
    asignados: number;
    disponibles: number;
    inoperativos: number;
    enReparacion: number;
    cesadosConEquipos: number;
    equiposDeCesados: number;
  };
  mesaDeAyuda: {
    creados: number;
    resueltos: number;
    abiertos: number;
    horasPrimeraRespuesta: number | null;
    horasResolucion: number | null;
    porcentajeATiempo: number | null;
  };
  tendencia: { mes: string; creados: number; resueltos: number }[];
  categorias: Barra[];
  areas: Barra[];
  dias: number;
}

const MESES = ['ene', 'feb', 'mar', 'abr', 'may', 'jun', 'jul', 'ago', 'sep', 'oct', 'nov', 'dic'];

/** "2026-11" → "nov" */
export function mesCorto(mes: string): string {
  return MESES[Number(mes.slice(5, 7)) - 1] ?? mes;
}

/** Horas legibles: "45 min", "6 h", "2,5 días" */
export function duracion(horas: number | null): string {
  if (horas === null) {
    return '—';
  }
  if (horas < 1) {
    return `${Math.round(horas * 60)} min`;
  }
  if (horas < 48) {
    return `${Math.round(horas * 10) / 10} h`.replace('.', ',');
  }
  return `${Math.round((horas / 24) * 10) / 10} días`.replace('.', ',');
}

/**
 * Indicadores del dashboard para quien ve el inventario global (TI y gerencia): cómo atiende la mesa de ayuda en los
 * últimos 30 días, su tendencia de 6 meses y lo que más se pide. Los equipos por estado y lo pendiente (cesados con
 * equipos, ingresos sin equipo) ya están en el dashboard; aquí no se repiten.
 */
@Component({
  selector: 'nx-indicadores-ti',
  imports: [DecimalPipe, NgTemplateOutlet, NgIcon],
  providers: [provideIcons({ lucideHeadset })],
  template: `
    <div class="flex flex-col gap-5">
      @if (tablero(); as t) {
        <!-- Mesa de ayuda -->
        <section aria-labelledby="t-mesa" class="space-y-3">
          <h2 id="t-mesa" class="flex items-center gap-2 text-lg font-semibold">
            <ng-icon name="lucideHeadset" class="text-muted-foreground" />Mesa de ayuda
            <span class="text-sm font-normal text-muted-foreground">· últimos {{ t.dias }} días</span>
          </h2>
          <div class="grid grid-cols-2 gap-3 lg:grid-cols-4">
            <div class="rounded-xl border bg-card p-4 shadow-xs">
              <p class="text-sm text-muted-foreground">Tickets recibidos</p>
              <p class="mt-1 text-3xl font-bold tabular-nums">{{ t.mesaDeAyuda.creados | number }}</p>
              <p class="text-xs text-muted-foreground">{{ t.mesaDeAyuda.resueltos | number }} resueltos · {{ t.mesaDeAyuda.abiertos | number }} abiertos hoy</p>
            </div>
            <div class="rounded-xl border bg-card p-4 shadow-xs">
              <p class="text-sm text-muted-foreground">Primera respuesta</p>
              <p class="mt-1 text-3xl font-bold tabular-nums">{{ duracion(t.mesaDeAyuda.horasPrimeraRespuesta) }}</p>
              <p class="text-xs text-muted-foreground">en promedio</p>
            </div>
            <div class="rounded-xl border bg-card p-4 shadow-xs">
              <p class="text-sm text-muted-foreground">Tiempo para resolver</p>
              <p class="mt-1 text-3xl font-bold tabular-nums">{{ duracion(t.mesaDeAyuda.horasResolucion) }}</p>
              <p class="text-xs text-muted-foreground">en promedio</p>
            </div>
            <div class="rounded-xl border bg-card p-4 shadow-xs">
              <p class="text-sm text-muted-foreground">Resueltos a tiempo</p>
              <p class="mt-1 text-3xl font-bold tabular-nums">
                {{ t.mesaDeAyuda.porcentajeATiempo === null ? '—' : (t.mesaDeAyuda.porcentajeATiempo | number: '1.0-0') + ' %' }}
              </p>
              <p class="text-xs text-muted-foreground">dentro del plazo de su prioridad</p>
            </div>
          </div>
        </section>

        <div class="grid gap-6 lg:grid-cols-3">
          <!-- Tendencia: tickets recibidos y resueltos por mes -->
          <section aria-labelledby="t-tendencia" class="rounded-xl border bg-card p-5 shadow-xs lg:col-span-2">
            <div class="flex flex-wrap items-center justify-between gap-2">
              <h2 id="t-tendencia" class="font-semibold">Tickets por mes</h2>
              <div class="flex items-center gap-4 text-xs text-muted-foreground">
                <span class="flex items-center gap-1.5"><span class="size-2.5 rounded-sm bg-sky-500"></span>Recibidos</span>
                <span class="flex items-center gap-1.5"><span class="size-2.5 rounded-sm bg-emerald-500"></span>Resueltos</span>
              </div>
            </div>
            <div class="mt-4 flex h-48 items-end gap-3" role="img" [attr.aria-label]="descripcionTendencia()">
              @for (m of t.tendencia; track m.mes) {
                <div class="flex h-full min-w-0 flex-1 flex-col justify-end gap-1">
                  <div class="flex flex-1 items-end justify-center gap-0.5">
                    <div class="w-1/2 max-w-6 rounded-t bg-sky-500" [style.height.%]="alto(m.creados)" [title]="mesCorto(m.mes) + ': ' + m.creados + ' recibidos'"></div>
                    <div class="w-1/2 max-w-6 rounded-t bg-emerald-500" [style.height.%]="alto(m.resueltos)" [title]="mesCorto(m.mes) + ': ' + m.resueltos + ' resueltos'"></div>
                  </div>
                  <p class="text-center text-xs text-muted-foreground">{{ mesCorto(m.mes) }}</p>
                </div>
              }
            </div>
          </section>

          <!-- Qué se reporta más -->
          <section aria-labelledby="t-categorias" class="rounded-xl border bg-card p-5 shadow-xs">
            <h2 id="t-categorias" class="font-semibold">Lo que más se reporta</h2>
            <p class="text-xs text-muted-foreground">Tickets por categoría, últimos {{ t.dias }} días</p>
            <ng-container *ngTemplateOutlet="barras; context: { $implicit: t.categorias }" />
          </section>
        </div>

        <section aria-labelledby="t-areas" class="rounded-xl border bg-card p-5 shadow-xs">
          <h2 id="t-areas" class="font-semibold">Áreas que más solicitan</h2>
          <p class="text-xs text-muted-foreground">Solicitudes de equipos, accesos y servicios, últimos 90 días</p>
          <ng-container *ngTemplateOutlet="barras; context: { $implicit: t.areas }" />
        </section>
      } @else {
        <div class="grid grid-cols-2 gap-3 lg:grid-cols-4">
          @for (i of [1, 2, 3, 4, 5, 6, 7, 8]; track i) {
            <div class="h-24 animate-pulse rounded-xl bg-muted"></div>
          }
        </div>
      }
    </div>

    <ng-template #barras let-lista>
      @if (lista.length > 0) {
        <ul class="mt-4 space-y-2.5">
          @for (b of lista; track b.nombre) {
            <li class="text-sm">
              <div class="flex items-baseline justify-between gap-2">
                <span class="truncate">{{ b.nombre }}</span>
                <span class="font-semibold tabular-nums">{{ b.total }}</span>
              </div>
              <div class="mt-1 h-1.5 rounded-full bg-muted">
                <div class="h-full rounded-full bg-sky-500" [style.width.%]="(b.total / lista[0].total) * 100"></div>
              </div>
            </li>
          }
        </ul>
      } @else {
        <p class="mt-4 text-sm text-muted-foreground">Sin datos en este periodo.</p>
      }
    </ng-template>
  `,
})
export class IndicadoresTi implements OnInit {
  private readonly http = inject(ApiService);

  readonly tablero = signal<Tablero | null>(null);
  protected readonly mesCorto = mesCorto;
  protected readonly duracion = duracion;

  /** El mes con más tickets da el alto máximo de las barras */
  private readonly maximo = computed(() => Math.max(1, ...(this.tablero()?.tendencia ?? []).flatMap((m) => [m.creados, m.resueltos])));

  /** Para lectores de pantalla: la tendencia en texto */
  readonly descripcionTendencia = computed(() =>
    (this.tablero()?.tendencia ?? []).map((m) => `${mesCorto(m.mes)}: ${m.creados} recibidos y ${m.resueltos} resueltos`).join('; '),
  );

  async ngOnInit(): Promise<void> {
    try {
      this.tablero.set(await this.http.get<Tablero>('/api/panel/gerencia'));
    } catch (error) {
      avisos.error(error);
    }
  }

  alto(valor: number): number {
    return valor === 0 ? 0 : Math.max(2, (valor / this.maximo()) * 100);
  }

  porcentaje(parte: number, total: number): string {
    return total === 0 ? '0 %' : `${Math.round((parte / total) * 100)} %`;
  }
}
