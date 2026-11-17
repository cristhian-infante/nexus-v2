import { DecimalPipe, NgTemplateOutlet } from '@angular/common';
import { Component, OnInit, computed, inject, signal } from '@angular/core';
import { RouterLink } from '@angular/router';
import { NgIcon, provideIcons } from '@ng-icons/core';
import { lucideChevronRight, lucideHeadset } from '@ng-icons/lucide';
import { ApiService } from '../../nucleo/api.service';
import { avisos } from '../../nucleo/avisos';

/** Una barra de una lista (categoría o área), con su id para abrir el detalle */
interface Barra {
  id: number;
  nombre: string;
  total: number;
}

/** Lo que devuelve GET /api/panel/gerencia */
interface Tablero {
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

/** A dónde lleva un clic: la ruta y sus filtros */
interface Destino {
  ruta: string;
  filtros: Record<string, string>;
}

const MESES = ['ene', 'feb', 'mar', 'abr', 'may', 'jun', 'jul', 'ago', 'sep', 'oct', 'nov', 'dic'];
const MESES_LARGOS = [
  'enero',
  'febrero',
  'marzo',
  'abril',
  'mayo',
  'junio',
  'julio',
  'agosto',
  'septiembre',
  'octubre',
  'noviembre',
  'diciembre',
];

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

/** AAAA-MM-DD de una fecha local */
function dia(fecha: Date): string {
  return `${fecha.getFullYear()}-${String(fecha.getMonth() + 1).padStart(2, '0')}-${String(fecha.getDate()).padStart(2, '0')}`;
}

/** Los tickets de un mes ("2026-11"): recibidos (por creación) o resueltos (por resolución) */
export function ticketsDelMes(mes: string, resueltos: boolean): Destino {
  const [anio, numero] = mes.split('-').map(Number);
  const siguiente =
    numero === 12 ? `${anio + 1}-01` : `${anio}-${String(numero + 1).padStart(2, '0')}`;
  const nombre = `${MESES_LARGOS[numero - 1]} ${anio}`;
  return {
    ruta: '/soporte/tickets',
    filtros: {
      desde: `${mes}-01`,
      hasta: `${siguiente}-01`,
      ...(resueltos ? { resueltos: '1' } : {}),
      etiqueta: resueltos ? `tickets resueltos en ${nombre}` : `tickets recibidos en ${nombre}`,
    },
  };
}

/**
 * Indicadores del dashboard para quien ve el inventario global (TI y gerencia): cómo atiende la mesa de ayuda en los
 * últimos 30 días, su tendencia de 6 meses y lo que más se pide. Cada cifra, barra y mes abre la lista con esos
 * tickets o solicitudes. Los equipos por estado y lo pendiente ya están en el dashboard; aquí no se repiten.
 */
@Component({
  selector: 'nx-indicadores-ti',
  imports: [DecimalPipe, NgTemplateOutlet, NgIcon, RouterLink],
  providers: [provideIcons({ lucideChevronRight, lucideHeadset })],
  template: `
    <div class="flex flex-col gap-5">
      @if (tablero(); as t) {
        <!-- Mesa de ayuda: cada tarjeta abre los tickets que cuenta -->
        <section aria-labelledby="t-mesa" class="space-y-3">
          <h2 id="t-mesa" class="flex items-center gap-2 text-lg font-semibold">
            <ng-icon name="lucideHeadset" class="text-muted-foreground" />Mesa de ayuda
            <span class="text-sm font-normal text-muted-foreground"
              >· últimos {{ t.dias }} días</span
            >
          </h2>
          <div class="grid grid-cols-2 gap-3 lg:grid-cols-4">
            <a
              class="group rounded-xl border bg-card p-4 shadow-xs transition hover:border-primary/40"
              routerLink="/soporte/tickets"
              [queryParams]="recibidos()"
            >
              <p class="flex items-center justify-between text-sm text-muted-foreground">
                Tickets recibidos
                <ng-icon
                  name="lucideChevronRight"
                  size="14"
                  class="opacity-0 transition group-hover:opacity-100"
                />
              </p>
              <p class="mt-1 text-3xl font-bold tabular-nums">
                {{ t.mesaDeAyuda.creados | number }}
              </p>
              <p class="text-xs text-muted-foreground">
                {{ t.mesaDeAyuda.resueltos | number }} resueltos ·
                {{ t.mesaDeAyuda.abiertos | number }} abiertos hoy
              </p>
            </a>
            <a
              class="group rounded-xl border bg-card p-4 shadow-xs transition hover:border-primary/40"
              routerLink="/soporte/tickets"
              [queryParams]="recibidos()"
            >
              <p class="flex items-center justify-between text-sm text-muted-foreground">
                Primera respuesta
                <ng-icon
                  name="lucideChevronRight"
                  size="14"
                  class="opacity-0 transition group-hover:opacity-100"
                />
              </p>
              <p class="mt-1 text-3xl font-bold tabular-nums">
                {{ duracion(t.mesaDeAyuda.horasPrimeraRespuesta) }}
              </p>
              <p class="text-xs text-muted-foreground">en promedio</p>
            </a>
            <a
              class="group rounded-xl border bg-card p-4 shadow-xs transition hover:border-primary/40"
              routerLink="/soporte/tickets"
              [queryParams]="resueltos()"
            >
              <p class="flex items-center justify-between text-sm text-muted-foreground">
                Tiempo para resolver
                <ng-icon
                  name="lucideChevronRight"
                  size="14"
                  class="opacity-0 transition group-hover:opacity-100"
                />
              </p>
              <p class="mt-1 text-3xl font-bold tabular-nums">
                {{ duracion(t.mesaDeAyuda.horasResolucion) }}
              </p>
              <p class="text-xs text-muted-foreground">en promedio</p>
            </a>
            <a
              class="group rounded-xl border bg-card p-4 shadow-xs transition hover:border-primary/40"
              routerLink="/soporte/tickets"
              [queryParams]="resueltos()"
            >
              <p class="flex items-center justify-between text-sm text-muted-foreground">
                Resueltos a tiempo
                <ng-icon
                  name="lucideChevronRight"
                  size="14"
                  class="opacity-0 transition group-hover:opacity-100"
                />
              </p>
              <p class="mt-1 text-3xl font-bold tabular-nums">
                {{
                  t.mesaDeAyuda.porcentajeATiempo === null
                    ? '—'
                    : (t.mesaDeAyuda.porcentajeATiempo | number: '1.0-0') + ' %'
                }}
              </p>
              <p class="text-xs text-muted-foreground">dentro del plazo de su prioridad</p>
            </a>
          </div>
        </section>

        <div class="grid gap-6 lg:grid-cols-3">
          <!-- Tendencia: cada barra abre los tickets de ese mes -->
          <section
            aria-labelledby="t-tendencia"
            class="rounded-xl border bg-card p-5 shadow-xs lg:col-span-2"
          >
            <div class="flex flex-wrap items-center justify-between gap-2">
              <h2 id="t-tendencia" class="font-semibold">Tickets por mes</h2>
              <div class="flex items-center gap-4 text-xs text-muted-foreground">
                <span class="flex items-center gap-1.5"
                  ><span class="size-2.5 rounded-sm bg-sky-500"></span>Recibidos</span
                >
                <span class="flex items-center gap-1.5"
                  ><span class="size-2.5 rounded-sm bg-emerald-500"></span>Resueltos</span
                >
              </div>
            </div>
            <div class="mt-4 flex h-52 items-end gap-3" [attr.aria-label]="descripcionTendencia()">
              @for (m of t.tendencia; track m.mes) {
                <div class="flex h-full min-w-0 flex-1 flex-col justify-end gap-1">
                  <div class="flex flex-1 items-end justify-center gap-0.5">
                    <a
                      class="group/barra flex h-full w-1/2 max-w-7 flex-col justify-end"
                      [routerLink]="delMes(m.mes, false).ruta"
                      [queryParams]="delMes(m.mes, false).filtros"
                      [attr.aria-label]="m.creados + ' tickets recibidos en ' + mesCorto(m.mes)"
                      [title]="
                        m.creados + ' recibidos en ' + mesCorto(m.mes) + ' · clic para verlos'
                      "
                    >
                      <span
                        class="text-center text-[10px] font-medium text-muted-foreground tabular-nums opacity-0 transition group-hover/barra:opacity-100"
                        >{{ m.creados }}</span
                      >
                      <span
                        class="block rounded-t bg-sky-500 transition group-hover/barra:bg-sky-600"
                        [style.height.%]="alto(m.creados)"
                      ></span>
                    </a>
                    <a
                      class="group/barra flex h-full w-1/2 max-w-7 flex-col justify-end"
                      [routerLink]="delMes(m.mes, true).ruta"
                      [queryParams]="delMes(m.mes, true).filtros"
                      [attr.aria-label]="m.resueltos + ' tickets resueltos en ' + mesCorto(m.mes)"
                      [title]="
                        m.resueltos + ' resueltos en ' + mesCorto(m.mes) + ' · clic para verlos'
                      "
                    >
                      <span
                        class="text-center text-[10px] font-medium text-muted-foreground tabular-nums opacity-0 transition group-hover/barra:opacity-100"
                        >{{ m.resueltos }}</span
                      >
                      <span
                        class="block rounded-t bg-emerald-500 transition group-hover/barra:bg-emerald-600"
                        [style.height.%]="alto(m.resueltos)"
                      ></span>
                    </a>
                  </div>
                  <p class="text-center text-xs text-muted-foreground">{{ mesCorto(m.mes) }}</p>
                </div>
              }
            </div>
          </section>

          <!-- Lo que más se reporta: cada categoría abre sus tickets del periodo -->
          <section aria-labelledby="t-categorias" class="rounded-xl border bg-card p-5 shadow-xs">
            <h2 id="t-categorias" class="font-semibold">Lo que más se reporta</h2>
            <p class="text-xs text-muted-foreground">
              Tickets por categoría, últimos {{ t.dias }} días
            </p>
            <ng-container
              *ngTemplateOutlet="barras; context: { $implicit: t.categorias, tipo: 'categoria' }"
            />
          </section>
        </div>

        <section aria-labelledby="t-areas" class="rounded-xl border bg-card p-5 shadow-xs">
          <h2 id="t-areas" class="font-semibold">Áreas que más solicitan</h2>
          <p class="text-xs text-muted-foreground">
            Solicitudes de equipos, accesos y servicios, últimos 90 días
          </p>
          <ng-container *ngTemplateOutlet="barras; context: { $implicit: t.areas, tipo: 'area' }" />
        </section>
      } @else {
        <div class="grid grid-cols-2 gap-3 lg:grid-cols-4">
          @for (i of [1, 2, 3, 4]; track i) {
            <div class="h-24 animate-pulse rounded-xl bg-muted"></div>
          }
        </div>
      }
    </div>

    <ng-template #barras let-lista let-tipo="tipo">
      @if (lista.length > 0) {
        <ul class="mt-3 space-y-1">
          @for (b of lista; track b.id) {
            <li>
              <a
                class="group block rounded-md px-2 py-1.5 text-sm transition hover:bg-muted/60"
                [routerLink]="barra(tipo, b).ruta"
                [queryParams]="barra(tipo, b).filtros"
              >
                <span class="flex items-baseline justify-between gap-2">
                  <span class="truncate group-hover:text-primary">{{ b.nombre }}</span>
                  <span class="flex items-center gap-1 font-semibold tabular-nums"
                    >{{ b.total
                    }}<ng-icon
                      name="lucideChevronRight"
                      size="14"
                      class="text-muted-foreground opacity-0 transition group-hover:opacity-100"
                  /></span>
                </span>
                <span class="mt-1 block h-1.5 rounded-full bg-muted">
                  <span
                    class="block h-full rounded-full bg-sky-500"
                    [style.width.%]="(b.total / lista[0].total) * 100"
                  ></span>
                </span>
              </a>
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
  protected readonly delMes = ticketsDelMes;

  /** El mes con más tickets da el alto máximo de las barras */
  private readonly maximo = computed(() =>
    Math.max(1, ...(this.tablero()?.tendencia ?? []).flatMap((m) => [m.creados, m.resueltos])),
  );

  /** Para lectores de pantalla: la tendencia en texto */
  readonly descripcionTendencia = computed(() =>
    (this.tablero()?.tendencia ?? [])
      .map((m) => `${mesCorto(m.mes)}: ${m.creados} recibidos y ${m.resueltos} resueltos`)
      .join('; '),
  );

  /** El inicio del periodo de la foto (hace 30 días) */
  private readonly inicio = computed(() => {
    const fecha = new Date();
    fecha.setDate(fecha.getDate() - (this.tablero()?.dias ?? 30));
    return dia(fecha);
  });

  /** Los tickets recibidos en el periodo */
  readonly recibidos = computed(() => ({
    desde: this.inicio(),
    etiqueta: `tickets recibidos en los últimos ${this.tablero()?.dias ?? 30} días`,
  }));

  /** Los tickets resueltos en el periodo */
  readonly resueltos = computed(() => ({
    desde: this.inicio(),
    resueltos: '1',
    etiqueta: `tickets resueltos en los últimos ${this.tablero()?.dias ?? 30} días`,
  }));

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

  /** A dónde lleva una categoría (sus tickets del periodo) o un área (sus solicitudes de los últimos 90 días) */
  barra(tipo: 'categoria' | 'area', b: Barra): Destino {
    return tipo === 'categoria'
      ? {
          ruta: '/soporte/tickets',
          filtros: {
            categoria: String(b.id),
            desde: this.inicio(),
            etiqueta: `tickets de ${b.nombre}, últimos ${this.tablero()?.dias ?? 30} días`,
          },
        }
      : {
          ruta: '/soporte/solicitudes',
          filtros: {
            vista: 'todas',
            area: String(b.id),
            dias: '90',
            etiqueta: `solicitudes de ${b.nombre}, últimos 90 días`,
          },
        };
  }
}
