import { Component, DestroyRef, ElementRef, afterNextRender, computed, inject, input, signal } from '@angular/core';

/*
 * Gráficos en SVG/HTML sin librerías (como v1). Colores por rol: --serie-1 azul y --serie-2
 * naranja, un paso por modo claro/oscuro. El texto siempre en tinta, nunca del color de la serie.
 */
const RAIZ_VIZ = '[--serie-1:#2a78d6] [--serie-2:#eb6834] dark:[--serie-1:#3987e5] dark:[--serie-2:#d95926]';

const formatoDia = new Intl.DateTimeFormat('es-PE', { day: 'numeric', month: 'short', timeZone: 'UTC' });

/** "2026-10-05" → "5 oct" */
export function dia(iso: string): string {
  return formatoDia.format(new Date(`${iso}T00:00:00Z`));
}

/** Minutos → "2 días 3 h", "4 h 10 min" o "15 min" (duracion() de v1); null → "—". */
export function duracion(minutos: number | null): string {
  if (minutos === null) {
    return '—';
  }
  const s = Math.abs(minutos * 60);
  const dias = Math.floor(s / 86400);
  const horas = Math.floor((s % 86400) / 3600);
  const min = Math.floor((s % 3600) / 60);

  if (dias >= 1) {
    return `${dias} ${dias === 1 ? 'día' : 'días'}${horas ? ` ${horas} h` : ''}`;
  }
  if (horas >= 1) {
    return `${horas} h${min ? ` ${min} min` : ''}`;
  }

  return `${Math.max(1, min)} min`;
}

export interface PuntoSerie {
  fecha: string;
  creados: number;
  resueltos: number;
}

/** Ancho de partida; el gráfico se dibuja al ancho real de su contenedor para que el texto no se encoja */
const ANCHO = 800;
const ALTO = 240;
const MARGEN = { arriba: 12, derecha: 48, abajo: 28, izquierda: 32 };
const AREA_ALTO = ALTO - MARGEN.arriba - MARGEN.abajo;

/**
 * Creados vs. resueltos en el tiempo: dos líneas, cruz con detalle al pasar el mouse, la última
 * cifra rotulada al final de cada línea y la opción de verlo como tabla.
 */
@Component({
  selector: 'nx-serie-tickets',
  host: { class: 'block' },
  template: `
    <div [class]="raiz">
      <div class="mb-2 flex flex-wrap items-center justify-between gap-2">
        <div class="flex items-center gap-4 text-xs text-muted-foreground">
          <span class="inline-flex items-center gap-1.5"><span class="h-0.5 w-4 rounded bg-[var(--serie-1)]"></span> Creados</span>
          <span class="inline-flex items-center gap-1.5"><span class="h-0.5 w-4 rounded bg-[var(--serie-2)]"></span> Resueltos</span>
          <span>· por {{ agrupacion() === 'semana' ? 'semana' : 'día' }}</span>
        </div>
        <button type="button" class="text-xs text-primary hover:underline" (click)="verTabla.set(!verTabla())">
          {{ verTabla() ? 'Ver gráfico' : 'Ver como tabla' }}
        </button>
      </div>

      @if (verTabla()) {
        <div class="max-h-64 overflow-y-auto rounded-lg border">
          <table class="w-full text-sm">
            <thead class="sticky top-0 bg-muted text-xs text-muted-foreground">
              <tr>
                <th class="px-3 py-1.5 text-left font-medium">{{ agrupacion() === 'semana' ? 'Semana del' : 'Día' }}</th>
                <th class="px-3 py-1.5 text-right font-medium">Creados</th>
                <th class="px-3 py-1.5 text-right font-medium">Resueltos</th>
              </tr>
            </thead>
            <tbody class="divide-y">
              @for (p of puntos(); track p.fecha) {
                <tr>
                  <td class="px-3 py-1">{{ dia(p.fecha) }}</td>
                  <td class="px-3 py-1 text-right tabular-nums">{{ p.creados }}</td>
                  <td class="px-3 py-1 text-right tabular-nums">{{ p.resueltos }}</td>
                </tr>
              }
            </tbody>
          </table>
        </div>
      } @else {
        <div class="relative">
          <svg
            [attr.viewBox]="'0 0 ' + ancho() + ' ' + alto"
            class="h-auto w-full"
            role="img"
            aria-label="Tickets creados y resueltos en el período"
            (mouseleave)="activo.set(null)"
          >
            @for (n of guias; track n) {
              <line
                [attr.x1]="margen.izquierda"
                [attr.x2]="ancho() - margen.derecha"
                [attr.y1]="y(n * paso())"
                [attr.y2]="y(n * paso())"
                class="stroke-border"
                stroke-width="1"
                [attr.stroke-dasharray]="n === 0 ? null : '3 4'"
              />
              <text [attr.x]="margen.izquierda - 8" [attr.y]="y(n * paso())" dy="0.32em" text-anchor="end" class="fill-muted-foreground text-[11px]">
                {{ n * paso() }}
              </text>
            }
            @for (p of puntos(); track p.fecha; let i = $index) {
              @if (i % cadaCuanto() === 0) {
                <text [attr.x]="x(i)" [attr.y]="alto - 8" text-anchor="middle" class="fill-muted-foreground text-[11px]">{{ dia(p.fecha) }}</text>
              }
            }

            <path [attr.d]="linea('creados')" fill="none" stroke="var(--serie-1)" stroke-width="2" stroke-linejoin="round" stroke-linecap="round" />
            <path [attr.d]="linea('resueltos')" fill="none" stroke="var(--serie-2)" stroke-width="2" stroke-linejoin="round" stroke-linecap="round" />

            @if (ultimo(); as u) {
              <text [attr.x]="x(puntos().length - 1) + 8" [attr.y]="y(u.creados)" dy="0.32em" class="fill-foreground text-[11px] font-medium">
                {{ u.creados }}
              </text>
              <text
                [attr.x]="x(puntos().length - 1) + 8"
                [attr.y]="y(u.resueltos) + (u.resueltos === u.creados ? 13 : 0)"
                dy="0.32em"
                class="fill-muted-foreground text-[11px] font-medium"
              >
                {{ u.resueltos }}
              </text>
            }

            @if (puntoActivo(); as p) {
              <line [attr.x1]="x(activo()!)" [attr.x2]="x(activo()!)" [attr.y1]="margen.arriba" [attr.y2]="margen.arriba + areaAlto" class="stroke-muted-foreground/40" stroke-width="1" />
              <circle [attr.cx]="x(activo()!)" [attr.cy]="y(p.creados)" r="4.5" fill="var(--serie-1)" class="stroke-background" stroke-width="2" />
              <circle [attr.cx]="x(activo()!)" [attr.cy]="y(p.resueltos)" r="4.5" fill="var(--serie-2)" class="stroke-background" stroke-width="2" />
            }

            @for (p of puntos(); track p.fecha; let i = $index) {
              <rect [attr.x]="x(i) - mitad()" [attr.y]="margen.arriba" [attr.width]="mitad() * 2" [attr.height]="areaAlto" fill="transparent" (pointerenter)="activo.set(i)" (pointerdown)="activo.set(i)" />
            }
          </svg>

          @if (puntoActivo(); as p) {
            <div
              class="pointer-events-none absolute top-2 z-10 min-w-36 -translate-x-1/2 rounded-lg border bg-popover px-3 py-2 text-xs shadow-lg"
              [style.left.%]="(x(activo()!) / ancho()) * 100"
            >
              <p class="mb-1 font-medium">{{ agrupacion() === 'semana' ? 'Semana del ' + dia(p.fecha) : dia(p.fecha) }}</p>
              <p class="flex items-center justify-between gap-4">
                <span class="inline-flex items-center gap-1.5 text-muted-foreground"><span class="size-2 rounded-full bg-[var(--serie-1)]"></span> Creados</span>
                <span class="font-semibold tabular-nums">{{ p.creados }}</span>
              </p>
              <p class="flex items-center justify-between gap-4">
                <span class="inline-flex items-center gap-1.5 text-muted-foreground"><span class="size-2 rounded-full bg-[var(--serie-2)]"></span> Resueltos</span>
                <span class="font-semibold tabular-nums">{{ p.resueltos }}</span>
              </p>
            </div>
          }
        </div>
      }
    </div>
  `,
})
export class SerieTickets {
  readonly puntos = input.required<PuntoSerie[]>();
  readonly agrupacion = input<'dia' | 'semana'>('dia');

  readonly raiz = RAIZ_VIZ;
  readonly ancho = signal(ANCHO);
  readonly alto = ALTO;
  readonly margen = MARGEN;
  readonly areaAlto = AREA_ALTO;
  readonly guias = [0, 1, 2, 3, 4];
  readonly dia = dia;

  readonly activo = signal<number | null>(null);
  readonly verTabla = signal(false);

  /** Techo "redondo" para que las líneas guía caigan en números legibles */
  readonly paso = computed(() => Math.max(1, Math.ceil(Math.max(1, ...this.puntos().flatMap((p) => [p.creados, p.resueltos])) / 4)));
  readonly areaAncho = computed(() => this.ancho() - MARGEN.izquierda - MARGEN.derecha);
  /** Marcas del eje X: una cada ~70 px (como mucho 8) para que no se encimen */
  readonly cadaCuanto = computed(() => Math.max(1, Math.ceil(this.puntos().length / Math.min(8, Math.floor(this.ancho() / 70)))));
  readonly ultimo = computed(() => this.puntos().at(-1) ?? null);
  readonly puntoActivo = computed(() => {
    const i = this.activo();

    return i === null ? null : (this.puntos()[i] ?? null);
  });
  readonly mitad = computed(() => (this.puntos().length <= 1 ? this.areaAncho() / 2 : this.areaAncho() / (this.puntos().length - 1) / 2));

  constructor() {
    const host = inject<ElementRef<HTMLElement>>(ElementRef).nativeElement;
    const observador = new ResizeObserver(([entrada]) => {
      const ancho = Math.round(entrada.contentRect.width);
      if (ancho > 0) {
        this.ancho.set(Math.max(280, ancho));
      }
    });
    afterNextRender(() => observador.observe(host));
    inject(DestroyRef).onDestroy(() => observador.disconnect());
  }

  x(i: number): number {
    const total = this.puntos().length;

    return MARGEN.izquierda + (total <= 1 ? this.areaAncho() / 2 : (i * this.areaAncho()) / (total - 1));
  }

  y(valor: number): number {
    return MARGEN.arriba + AREA_ALTO - (valor / (this.paso() * 4)) * AREA_ALTO;
  }

  linea(clave: 'creados' | 'resueltos'): string {
    return this.puntos()
      .map((p, i) => `${i === 0 ? 'M' : 'L'}${this.x(i).toFixed(1)},${this.y(p[clave]).toFixed(1)}`)
      .join(' ');
  }
}

/** Barras horizontales de una sola serie (categoría, zona, prioridad): valor al final y porcentaje en el título. */
@Component({
  selector: 'nx-barras-horizontales',
  template: `
    @if (total() === 0) {
      <p class="py-6 text-center text-sm text-muted-foreground">{{ vacio() }}</p>
    } @else {
      <ul class="space-y-2.5" [class]="raiz">
        @for (d of datos(); track d.nombre) {
          <li class="group grid grid-cols-[minmax(0,9rem)_1fr] items-center gap-3 text-sm" [title]="d.nombre + ': ' + d.total + ' (' + porcentaje(d.total) + ' %)'">
            <span class="truncate text-muted-foreground">{{ d.nombre }}</span>
            <span class="flex items-center gap-2">
              <span class="h-3.5 rounded-r-[4px] bg-[var(--serie-1)] transition-opacity group-hover:opacity-80" [style.width.%]="ancho(d.total)"></span>
              <span class="shrink-0 text-xs font-medium tabular-nums">{{ d.total }}</span>
            </span>
          </li>
        }
      </ul>
    }
  `,
})
export class BarrasHorizontales {
  readonly datos = input.required<{ nombre: string; total: number }[]>();
  readonly vacio = input('Sin datos en el período');

  readonly raiz = RAIZ_VIZ;
  readonly total = computed(() => this.datos().reduce((suma, d) => suma + d.total, 0));
  private readonly maximo = computed(() => Math.max(1, ...this.datos().map((d) => d.total)));

  ancho(total: number): number {
    return Math.max(2, (total / this.maximo()) * 85);
  }

  porcentaje(total: number): number {
    return Math.round((total * 100) / this.total());
  }
}

/** Barra de cumplimiento 0-100 % para tablas, con el número al lado (nunca solo color). */
@Component({
  selector: 'nx-barra-porcentaje',
  template: `
    @if (valor() === null) {
      <span class="text-xs text-muted-foreground">—</span>
    } @else {
      <span class="inline-flex items-center gap-2">
        <span class="h-1.5 w-16 overflow-hidden rounded-full bg-muted">
          <span class="block h-full rounded-full" [class]="color()" [style.width.%]="valor()"></span>
        </span>
        <span class="text-xs font-medium tabular-nums">{{ valor() }} %</span>
      </span>
    }
  `,
})
export class BarraPorcentaje {
  readonly valor = input<number | null>(null);

  readonly color = computed(() => {
    const v = this.valor() ?? 0;

    return v >= 90 ? 'bg-emerald-500' : v >= 70 ? 'bg-amber-500' : 'bg-red-500';
  });
}
