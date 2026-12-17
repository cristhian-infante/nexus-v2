import { DatePipe } from '@angular/common';
import { Component, computed, effect, inject, input, signal, untracked } from '@angular/core';
import { RouterLink } from '@angular/router';
import { NgIcon, provideIcons } from '@ng-icons/core';
import { lucideChevronLeft, lucideChevronRight } from '@ng-icons/lucide';
import { HlmButtonImports } from '@spartan-ng/helm/button';
import { iniciales } from '../../compartido/iniciales';
import { ApiService } from '../../nucleo/api.service';
import { avisos } from '../../nucleo/avisos';
import { API_VACACIONES } from './vacaciones.modelo';

export interface PersonaCalendario {
  userId: number;
  nombre: string;
  diasDelAnio: number;
  soyYo: boolean;
}

export interface AusenciaCalendario {
  /** null: es de un compañero (no puede abrir su ficha) */
  id: number | null;
  userId: number;
  fechaInicio: string;
  fechaFin: string;
  dias: number;
  estado: string;
}

export interface CalendarioEquipo {
  personas: PersonaCalendario[];
  vacaciones: AusenciaCalendario[];
}

/** El calendario del equipo entre dos fechas (yyyy-MM-dd) */
export function pedirCalendario(
  http: ApiService,
  desde: string,
  hasta: string,
): Promise<CalendarioEquipo> {
  return http.get<CalendarioEquipo>(`${API_VACACIONES}/calendario`, { desde, hasta });
}

/** yyyy-MM-dd de una fecha local (sin pasar por UTC) */
export function isoLocal(fecha: Date): string {
  return `${fecha.getFullYear()}-${String(fecha.getMonth() + 1).padStart(2, '0')}-${String(fecha.getDate()).padStart(2, '0')}`;
}

/** Cómo se lee cada estado en el calendario */
export function etiquetaCalendario(estado: string): string {
  return estado === 'por_revisar'
    ? 'Por aprobar'
    : estado === 'creado'
      ? 'Observada'
      : estado === 'gozando'
        ? 'De vacaciones'
        : 'Aprobada';
}

/** "15 al 19 dic" o "29 dic al 2 ene" */
export function rangoCorto(inicio: string, fin: string): string {
  const meses = [
    'ene',
    'feb',
    'mar',
    'abr',
    'may',
    'jun',
    'jul',
    'ago',
    'set',
    'oct',
    'nov',
    'dic',
  ];
  const [, m1, d1] = inicio.split('-').map(Number);
  const [, m2, d2] = fin.split('-').map(Number);
  if (inicio === fin) {
    return `${d1} ${meses[m2 - 1]}`;
  }
  return m1 === m2
    ? `${d1} al ${d2} ${meses[m2 - 1]}`
    : `${d1} ${meses[m1 - 1]} al ${d2} ${meses[m2 - 1]}`;
}

/**
 * Compañeros que salen entre dos fechas (sin contarse a uno mismo ni a excluirUserId): lo aprobado y lo
 * por aprobar, no lo observado.
 */
export function crucesCon(
  datos: CalendarioEquipo,
  inicio: string,
  fin: string,
  excluirUserId?: number,
): { nombre: string; rango: string; porAprobar: boolean }[] {
  const personas = new Map(datos.personas.map((p) => [p.userId, p]));
  return datos.vacaciones
    .filter((a) => a.estado !== 'creado' && a.fechaInicio <= fin && a.fechaFin >= inicio)
    .filter((a) => a.userId !== excluirUserId && !personas.get(a.userId)?.soyYo)
    .map((a) => ({
      nombre: personas.get(a.userId)?.nombre ?? 'Un compañero',
      rango: rangoCorto(a.fechaInicio, a.fechaFin),
      porAprobar: a.estado === 'por_revisar',
    }));
}

interface Dia {
  iso: string;
  numero: number;
  inicial: string;
  finDeSemana: boolean;
  hoy: boolean;
}

interface Barra {
  ausencia: AusenciaCalendario;
  /** Columnas de la grilla (1 = primer día del mes) */
  desde: number;
  hasta: number;
  /** Si empieza o termina fuera del mes (sin esquina redondeada de ese lado) */
  cortadaAntes: boolean;
  cortadaDespues: boolean;
  titulo: string;
}

const INICIALES_DIA = ['D', 'L', 'M', 'M', 'J', 'V', 'S'];

/**
 * Línea de tiempo del mes: una fila por persona del equipo y una barra por vacaciones, para ver los cruces de un
 * vistazo. Lo que está por aprobar va rayado (aún es tentativo). En el celular, una lista del mes.
 */
@Component({
  selector: 'nx-calendario-vacaciones',
  imports: [RouterLink, DatePipe, NgIcon, HlmButtonImports],
  providers: [provideIcons({ lucideChevronLeft, lucideChevronRight })],
  template: `
    <section class="rounded-2xl border bg-card shadow-xs">
      <!-- Cabecera: mes, navegación y leyenda -->
      <div class="flex flex-wrap items-center justify-between gap-3 border-b p-4">
        <div class="flex items-center gap-1">
          <button
            hlmBtn
            variant="ghost"
            size="icon"
            class="size-8"
            aria-label="Mes anterior"
            (click)="mover(-1)"
          >
            <ng-icon name="lucideChevronLeft" size="16" />
          </button>
          <h2 class="min-w-36 text-center text-base font-semibold capitalize tabular-nums">
            {{ mes() | date: 'MMMM yyyy' }}
          </h2>
          <button
            hlmBtn
            variant="ghost"
            size="icon"
            class="size-8"
            aria-label="Mes siguiente"
            (click)="mover(1)"
          >
            <ng-icon name="lucideChevronRight" size="16" />
          </button>
          @if (!esEsteMes()) {
            <button hlmBtn variant="outline" size="sm" class="ml-1 h-8" (click)="irAHoy()">
              Hoy
            </button>
          }
        </div>
        <ul class="flex flex-wrap items-center gap-x-4 gap-y-1 text-xs text-muted-foreground">
          <li class="flex items-center gap-1.5">
            <span class="h-2.5 w-5 rounded-sm bg-primary"></span>Aprobada
          </li>
          <li class="flex items-center gap-1.5">
            <span class="h-2.5 w-5 rounded-sm bg-emerald-600"></span>De vacaciones
          </li>
          <li class="flex items-center gap-1.5">
            <span class="rayado h-2.5 w-5 rounded-sm border border-dashed border-amber-500"></span
            >Por aprobar
          </li>
        </ul>
      </div>

      @if (datos(); as d) {
        <!-- Escritorio: la grilla -->
        <div class="hidden overflow-x-auto md:block">
          <div class="min-w-max" [style.--dias]="dias().length">
            <!-- Días -->
            <div class="fila border-b bg-muted/30">
              <div
                class="sticky left-0 z-20 bg-card/95 px-4 py-2 text-xs font-medium text-muted-foreground backdrop-blur"
              >
                Equipo
              </div>
              @for (dia of dias(); track dia.iso) {
                <div
                  class="flex flex-col items-center py-1.5 text-[11px] leading-tight tabular-nums"
                  [class]="
                    dia.hoy
                      ? 'font-bold text-primary'
                      : dia.finDeSemana
                        ? 'text-muted-foreground/60'
                        : 'text-muted-foreground'
                  "
                >
                  <span>{{ dia.inicial }}</span>
                  <span
                    class="mt-0.5 grid size-5 place-items-center rounded-full"
                    [class.bg-primary]="dia.hoy"
                    [class.text-primary-foreground]="dia.hoy"
                    >{{ dia.numero }}</span
                  >
                </div>
              }
            </div>

            <!-- Una fila por persona -->
            @for (persona of d.personas; track persona.userId) {
              <div class="fila group/fila border-b last:border-b-0">
                <div
                  class="sticky left-0 z-20 flex items-center gap-2.5 bg-card/95 px-4 py-2 backdrop-blur"
                  [style.grid-row]="1"
                >
                  <span
                    class="grid size-7 shrink-0 place-items-center rounded-full text-[10px] font-semibold"
                    [class]="
                      persona.soyYo
                        ? 'bg-primary text-primary-foreground'
                        : 'bg-muted text-muted-foreground'
                    "
                    >{{ iniciales(persona.nombre) }}</span
                  >
                  <div class="min-w-0">
                    <p class="truncate text-sm font-medium">
                      {{ persona.nombre }}{{ persona.soyYo ? ' (tú)' : '' }}
                    </p>
                    <p class="text-[11px] text-muted-foreground tabular-nums">
                      {{ persona.diasDelAnio }} {{ persona.diasDelAnio === 1 ? 'día' : 'días' }} en
                      {{ mes().getFullYear() }}
                    </p>
                  </div>
                </div>
                @for (dia of dias(); track dia.iso; let i = $index) {
                  <div
                    class="border-l border-border/40"
                    [class]="dia.hoy ? 'bg-primary/5' : dia.finDeSemana ? 'bg-muted/50' : ''"
                    [style.grid-row]="1"
                    [style.grid-column]="i + 2"
                  ></div>
                }
                @for (
                  barra of barrasDe(persona.userId);
                  track barra.ausencia.fechaInicio + barra.ausencia.estado
                ) {
                  @if (barra.ausencia.id !== null) {
                    <a
                      class="barra"
                      [class]="claseBarra(barra)"
                      [style.grid-column]="barra.desde + 1 + ' / ' + (barra.hasta + 2)"
                      [routerLink]="[rutaFicha(persona), barra.ausencia.id]"
                      [attr.title]="barra.titulo"
                      [attr.aria-label]="barra.titulo"
                    >
                      @if (barra.hasta - barra.desde >= 2) {
                        <span class="truncate"
                          >{{ barra.ausencia.dias }}
                          {{ barra.ausencia.dias === 1 ? 'día' : 'días' }}</span
                        >
                      }
                    </a>
                  } @else {
                    <span
                      class="barra"
                      [class]="claseBarra(barra)"
                      [style.grid-column]="barra.desde + 1 + ' / ' + (barra.hasta + 2)"
                      [attr.title]="barra.titulo"
                      [attr.aria-label]="barra.titulo"
                    >
                      @if (barra.hasta - barra.desde >= 2) {
                        <span class="truncate"
                          >{{ barra.ausencia.dias }}
                          {{ barra.ausencia.dias === 1 ? 'día' : 'días' }}</span
                        >
                      }
                    </span>
                  }
                }
              </div>
            } @empty {
              <p class="px-4 py-10 text-center text-sm text-muted-foreground">
                Aún no hay personal de TI con vacaciones.
              </p>
            }
          </div>
        </div>

        <!-- Celular: lista del mes -->
        <ul class="divide-y md:hidden">
          @for (a of delMes(); track a.ausencia.fechaInicio + a.persona.userId) {
            <li class="flex items-center gap-3 px-4 py-3">
              <span
                class="h-9 w-1 shrink-0 rounded-full"
                [class]="
                  a.ausencia.estado === 'por_revisar' || a.ausencia.estado === 'creado'
                    ? 'bg-amber-400'
                    : a.ausencia.estado === 'gozando'
                      ? 'bg-emerald-600'
                      : 'bg-primary'
                "
              ></span>
              <div class="min-w-0 flex-1">
                <p class="truncate text-sm font-medium">
                  {{ a.persona.nombre }}{{ a.persona.soyYo ? ' (tú)' : '' }}
                </p>
                <p class="text-xs text-muted-foreground tabular-nums">
                  {{ rangoCorto(a.ausencia.fechaInicio, a.ausencia.fechaFin) }} ·
                  {{ a.ausencia.dias }} {{ a.ausencia.dias === 1 ? 'día' : 'días' }}
                </p>
              </div>
              <span class="shrink-0 text-xs font-medium text-muted-foreground">{{
                etiquetaCalendario(a.ausencia.estado)
              }}</span>
            </li>
          } @empty {
            <li class="px-4 py-10 text-center text-sm text-muted-foreground">
              Nadie del equipo sale de vacaciones este mes.
            </li>
          }
        </ul>
      } @else {
        <div class="space-y-2 p-4">
          @for (i of [1, 2, 3, 4]; track i) {
            <div class="h-11 animate-pulse rounded-lg bg-muted"></div>
          }
        </div>
      }
    </section>
  `,
  styles: `
    .fila {
      display: grid;
      grid-template-columns: 13rem repeat(var(--dias), minmax(1.75rem, 1fr));
      align-items: stretch;
      min-height: 3rem;
    }
    .barra {
      grid-row: 1;
      align-self: center;
      z-index: 10;
      display: flex;
      height: 1.5rem;
      align-items: center;
      overflow: hidden;
      padding-inline: 0.5rem;
      margin-inline: 2px;
      font-size: 11px;
      font-weight: 600;
      white-space: nowrap;
      transition-property: filter, box-shadow;
      transition-duration: 150ms;
    }
    a.barra:hover {
      filter: brightness(1.08);
      box-shadow: 0 1px 3px rgb(0 0 0 / 0.15);
    }
    .rayado {
      background-image: repeating-linear-gradient(
        135deg,
        rgb(245 158 11 / 0.35) 0 4px,
        rgb(245 158 11 / 0.12) 4px 8px
      );
    }
  `,
})
export class CalendarioVacaciones {
  /** Ruta de la ficha de las de otros (gestión); las propias se abren en Mis vacaciones */
  readonly rutaGestion = input('/operaciones/vacaciones');

  private readonly http = inject(ApiService);
  protected readonly iniciales = iniciales;
  protected readonly rangoCorto = rangoCorto;
  protected readonly etiquetaCalendario = etiquetaCalendario;

  /** Primer día del mes que se ve */
  readonly mes = signal(primeroDelMes(new Date()));
  readonly datos = signal<CalendarioEquipo | null>(null);
  readonly esEsteMes = computed(() => this.mes().getTime() === primeroDelMes(new Date()).getTime());

  readonly dias = computed<Dia[]>(() => {
    const mes = this.mes();
    const hoy = isoLocal(new Date());
    const total = new Date(mes.getFullYear(), mes.getMonth() + 1, 0).getDate();
    return Array.from({ length: total }, (_, i) => {
      const fecha = new Date(mes.getFullYear(), mes.getMonth(), i + 1);
      const iso = isoLocal(fecha);
      return {
        iso,
        numero: i + 1,
        inicial: INICIALES_DIA[fecha.getDay()],
        finDeSemana: fecha.getDay() === 0 || fecha.getDay() === 6,
        hoy: iso === hoy,
      };
    });
  });

  private readonly barras = computed(() => {
    const dias = this.dias();
    const datos = this.datos();
    if (!datos || !dias.length) {
      return new Map<number, Barra[]>();
    }
    const primero = dias[0].iso;
    const ultimo = dias[dias.length - 1].iso;
    const nombres = new Map(datos.personas.map((p) => [p.userId, p.nombre]));
    const porPersona = new Map<number, Barra[]>();
    for (const a of datos.vacaciones) {
      if (a.fechaFin < primero || a.fechaInicio > ultimo) {
        continue;
      }
      const desde = a.fechaInicio < primero ? 1 : Number(a.fechaInicio.slice(8, 10));
      const hasta = a.fechaFin > ultimo ? dias.length : Number(a.fechaFin.slice(8, 10));
      const titulo = `${nombres.get(a.userId) ?? ''} · ${rangoCorto(a.fechaInicio, a.fechaFin)} · ${a.dias} ${a.dias === 1 ? 'día' : 'días'} · ${etiquetaCalendario(a.estado)}`;
      const barra: Barra = {
        ausencia: a,
        desde,
        hasta,
        cortadaAntes: a.fechaInicio < primero,
        cortadaDespues: a.fechaFin > ultimo,
        titulo,
      };
      porPersona.set(a.userId, [...(porPersona.get(a.userId) ?? []), barra]);
    }
    return porPersona;
  });

  /** Para el celular: las del mes, en orden */
  readonly delMes = computed(() => {
    const datos = this.datos();
    const barras = this.barras();
    if (!datos) {
      return [];
    }
    return datos.personas
      .flatMap((persona) =>
        (barras.get(persona.userId) ?? []).map((b) => ({ persona, ausencia: b.ausencia })),
      )
      .sort((a, b) => a.ausencia.fechaInicio.localeCompare(b.ausencia.fechaInicio));
  });

  constructor() {
    effect(() => {
      const mes = this.mes();
      untracked(() => this.cargar(mes));
    });
  }

  barrasDe(userId: number): Barra[] {
    return this.barras().get(userId) ?? [];
  }

  claseBarra(barra: Barra): string {
    const esquinas = `${barra.cortadaAntes ? '' : 'rounded-l-md'} ${barra.cortadaDespues ? '' : 'rounded-r-md'}`;
    switch (barra.ausencia.estado) {
      case 'por_revisar':
      case 'creado':
        return `${esquinas} rayado border border-dashed border-amber-500 text-amber-900 dark:text-amber-200`;
      case 'gozando':
        return `${esquinas} bg-emerald-600 text-white`;
      case 'gozado':
      case 'liquidado':
        return `${esquinas} bg-primary/60 text-primary-foreground`;
      default:
        return `${esquinas} bg-primary text-primary-foreground`;
    }
  }

  rutaFicha(persona: PersonaCalendario): string {
    return persona.soyYo ? '/operaciones/vacaciones/mias' : this.rutaGestion();
  }

  mover(meses: number): void {
    const mes = this.mes();
    this.mes.set(new Date(mes.getFullYear(), mes.getMonth() + meses, 1));
  }

  irAHoy(): void {
    this.mes.set(primeroDelMes(new Date()));
  }

  private async cargar(mes: Date): Promise<void> {
    this.datos.set(null);
    try {
      const datos = await pedirCalendario(
        this.http,
        isoLocal(mes),
        isoLocal(new Date(mes.getFullYear(), mes.getMonth() + 1, 0)),
      );
      // Si ya cambió de mes mientras cargaba, no pisa el nuevo
      if (this.mes().getTime() === mes.getTime()) {
        this.datos.set(datos);
      }
    } catch (error) {
      avisos.error(error);
      this.datos.set({ personas: [], vacaciones: [] });
    }
  }
}

function primeroDelMes(fecha: Date): Date {
  return new Date(fecha.getFullYear(), fecha.getMonth(), 1);
}
