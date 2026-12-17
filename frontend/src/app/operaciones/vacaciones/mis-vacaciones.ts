import { DatePipe } from '@angular/common';
import { Component, OnInit, computed, effect, inject, signal, untracked } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { Router, RouterLink } from '@angular/router';
import { NgIcon, provideIcons } from '@ng-icons/core';
import {
  lucideCalendarPlus,
  lucideChevronRight,
  lucideClock,
  lucideFileSpreadsheet,
  lucideMessageSquareWarning,
  lucidePalmtree,
  lucideUsers,
} from '@ng-icons/lucide';
import { HlmButtonImports } from '@spartan-ng/helm/button';
import { HlmDialogImports } from '@spartan-ng/helm/dialog';
import { HlmInputImports } from '@spartan-ng/helm/input';
import { HlmLabelImports } from '@spartan-ng/helm/label';
import { HlmTextareaImports } from '@spartan-ng/helm/textarea';
import { FirmaCanvas } from '../../actas/firma-canvas';
import { CalendarioVacaciones, crucesCon, pedirCalendario } from './calendario-vacaciones';
import { ApiService, ErrorApi } from '../../nucleo/api.service';
import { avisos } from '../../nucleo/avisos';
import { API_VACACIONES, CLASES_ESTADO, FilaVacacion, resumenPeriodo } from './vacaciones.modelo';

/** Las que todavía piden algo o están por venir */
const EN_CURSO = ['creado', 'por_revisar', 'pendiente', 'gozando'];
/** Las que cuentan como días tomados */
const TOMADAS = ['pendiente', 'gozando', 'gozado', 'liquidado'];

function anioDe(fecha: string): number {
  return Number(fecha.slice(0, 4));
}

/**
 * Mis vacaciones: el colaborador de TI solicita las suyas (Nexus genera su formato OSF-RH-FT-34 y
 * la gerencia lo aprueba) y ve en qué va cada una. Primero las observadas, que esperan su corrección.
 */
@Component({
  selector: 'nx-mis-vacaciones',
  imports: [
    RouterLink,
    DatePipe,
    FormsModule,
    NgIcon,
    HlmButtonImports,
    HlmDialogImports,
    HlmInputImports,
    HlmLabelImports,
    HlmTextareaImports,
    FirmaCanvas,
    CalendarioVacaciones,
  ],
  providers: [
    provideIcons({
      lucideCalendarPlus,
      lucideChevronRight,
      lucideClock,
      lucideFileSpreadsheet,
      lucideMessageSquareWarning,
      lucidePalmtree,
      lucideUsers,
    }),
  ],
  template: `
    <div class="flex flex-col gap-5">
      <div class="flex flex-col gap-3 sm:flex-row sm:items-end sm:justify-between">
        <div>
          <h1 class="text-2xl font-bold tracking-tight">Mis vacaciones</h1>
          <p class="text-sm text-pretty text-muted-foreground">
            Solicita tus vacaciones: Nexus llena tu formato de RR.HH. y lo envía a tu gerencia para
            que lo apruebe.
          </p>
        </div>
        <button hlmBtn class="w-full sm:w-auto" (click)="abrirSolicitud()">
          <ng-icon name="lucideCalendarPlus" />Solicitar vacaciones
        </button>
      </div>

      @if (porCorregir() > 0) {
        <p
          class="flex items-start gap-2 rounded-xl border border-amber-300 bg-amber-50 px-4 py-3 text-sm text-amber-900 dark:border-amber-800 dark:bg-amber-950/40 dark:text-amber-200"
        >
          <ng-icon name="lucideMessageSquareWarning" class="mt-0.5 shrink-0" />
          <span>
            <strong>{{
              porCorregir() === 1
                ? 'Te devolvieron una solicitud con una observación.'
                : 'Te devolvieron ' + porCorregir() + ' solicitudes con observaciones.'
            }}</strong>
            Ábrela, corrígela y se enviará de nuevo.
          </span>
        </p>
      }

      <div class="inline-flex w-fit rounded-lg border bg-muted/40 p-0.5" role="tablist" aria-label="Vista">
        <button type="button" role="tab" class="rounded-md px-3 py-1.5 text-sm font-medium transition-colors"
          [class]="vista() === 'mias' ? 'bg-background text-foreground shadow-xs' : 'text-muted-foreground hover:text-foreground'"
          [attr.aria-selected]="vista() === 'mias'" (click)="vista.set('mias')">Mis solicitudes</button>
        <button type="button" role="tab" class="rounded-md px-3 py-1.5 text-sm font-medium transition-colors"
          [class]="vista() === 'calendario' ? 'bg-background text-foreground shadow-xs' : 'text-muted-foreground hover:text-foreground'"
          [attr.aria-selected]="vista() === 'calendario'" (click)="vista.set('calendario')">Calendario del equipo</button>
      </div>

      @if (vista() === 'calendario') {
        <nx-calendario-vacaciones />
      } @else {
      @if (vacaciones(); as lista) {
        @if (lista.length) {
          <!-- Resumen del año -->
          <dl class="grid grid-cols-3 gap-2 sm:gap-3">
            <div class="rounded-xl border bg-card p-3 shadow-xs sm:p-4">
              <dt class="text-xs text-muted-foreground">Por aprobar</dt>
              <dd class="mt-1 text-2xl font-semibold tabular-nums">{{ resumen().porAprobar }}</dd>
            </div>
            <div class="rounded-xl border bg-card p-3 shadow-xs sm:p-4">
              <dt class="text-xs text-muted-foreground">Aprobadas en curso</dt>
              <dd class="mt-1 text-2xl font-semibold tabular-nums">{{ resumen().porVenir }}</dd>
            </div>
            <div class="rounded-xl border bg-card p-3 shadow-xs sm:p-4">
              <dt class="text-xs text-muted-foreground">Días tomados en {{ anioActual }}</dt>
              <dd class="mt-1 text-2xl font-semibold tabular-nums">{{ resumen().diasDelAnio }}</dd>
            </div>
          </dl>
        }

        <!-- En curso: las que todavía piden algo o están por venir (pocas) -->
        @if (enCurso().length) {
          <section class="space-y-2.5">
            <h2 class="text-sm font-semibold">En curso</h2>
            <ul class="grid gap-3 md:grid-cols-2">
              @for (v of enCurso(); track v.id) {
                <li>
                  <a
                    class="group flex h-full flex-col gap-3 rounded-xl border bg-card p-4 shadow-xs transition-[border-color,box-shadow] hover:border-primary/30 hover:shadow-sm"
                    [class.border-amber-300]="v.estado === 'creado'"
                    [routerLink]="['/operaciones/vacaciones/mias', v.id]"
                  >
                    <div class="flex items-start justify-between gap-2">
                      <div class="flex min-w-0 items-center gap-3">
                        <span class="grid size-10 shrink-0 place-items-center rounded-lg bg-primary/10 text-primary"
                          ><ng-icon name="lucidePalmtree" size="19"
                        /></span>
                        <div class="min-w-0">
                          <p class="text-sm font-semibold text-balance">
                            {{ v.fechaInicio | date: "d 'de' MMM" }} – {{ v.fechaFin | date: "d 'de' MMM yyyy" }}
                          </p>
                          <p class="text-xs text-muted-foreground tabular-nums">
                            {{ v.dias }} {{ v.dias === 1 ? 'día' : 'días' }} · <span class="font-mono">{{ v.codigo }}</span>
                          </p>
                        </div>
                      </div>
                      <span class="shrink-0 rounded-full px-2 py-0.5 text-xs font-semibold" [class]="clases[v.estado]">{{ etiqueta(v) }}</span>
                    </div>
                    @if (v.observaciones) {
                      <p class="line-clamp-2 text-xs text-muted-foreground">{{ v.observaciones }}</p>
                    }
                    <p
                      class="mt-auto flex items-center gap-1.5 text-sm font-medium"
                      [class]="v.estado === 'creado' ? 'text-amber-700 dark:text-amber-400' : 'text-muted-foreground'"
                    >
                      @switch (v.estado) {
                        @case ('creado') {
                          <ng-icon name="lucideMessageSquareWarning" size="15" />Corrige tu solicitud
                        }
                        @case ('por_revisar') {
                          <ng-icon name="lucideClock" size="15" />Esperando la aprobación de tu gerencia
                        }
                        @default {
                          <ng-icon name="lucideFileSpreadsheet" size="15" />{{ v.firmado ? 'Formato firmado' : 'Ver detalle' }}
                        }
                      }
                      <ng-icon name="lucideChevronRight" size="15" class="ml-auto transition-transform group-hover:translate-x-0.5" />
                    </p>
                  </a>
                </li>
              }
            </ul>
          </section>
        }

        <!-- Historial: compacto, por año y de a pocas, para que no crezca sin fin -->
        @if (historial().length) {
          <section class="space-y-2.5">
            <div class="flex flex-wrap items-center justify-between gap-2">
              <h2 class="text-sm font-semibold">Historial</h2>
              @if (anios().length > 1) {
                <div class="inline-flex flex-wrap rounded-lg border bg-muted/40 p-0.5" role="group" aria-label="Año">
                  @for (a of anios(); track a) {
                    <button
                      type="button"
                      class="rounded-md px-2.5 py-1 text-xs font-medium tabular-nums transition-colors"
                      [class]="anio() === a ? 'bg-background text-foreground shadow-xs' : 'text-muted-foreground hover:text-foreground'"
                      [attr.aria-pressed]="anio() === a"
                      (click)="elegirAnio(a)"
                    >
                      {{ a }}
                    </button>
                  }
                </div>
              }
            </div>
            <ul class="divide-y overflow-hidden rounded-xl border bg-card shadow-xs">
              @for (v of historialVisible(); track v.id) {
                <li>
                  <a
                    class="group flex items-center gap-3 px-4 py-3 transition-colors hover:bg-muted/50"
                    [routerLink]="['/operaciones/vacaciones/mias', v.id]"
                  >
                    <div class="min-w-0 flex-1">
                      <p class="truncate text-sm font-medium">
                        {{ v.fechaInicio | date: "d 'de' MMM" }} – {{ v.fechaFin | date: "d 'de' MMM yyyy" }}
                      </p>
                      <p class="text-xs text-muted-foreground tabular-nums">
                        {{ v.dias }} {{ v.dias === 1 ? 'día' : 'días' }} · <span class="font-mono">{{ v.codigo }}</span>
                      </p>
                    </div>
                    <span class="shrink-0 rounded-full px-2 py-0.5 text-xs font-semibold" [class]="clases[v.estado]">{{ etiqueta(v) }}</span>
                    <ng-icon name="lucideChevronRight" size="15" class="shrink-0 text-muted-foreground transition-transform group-hover:translate-x-0.5" />
                  </a>
                </li>
              } @empty {
                <li class="px-4 py-6 text-center text-sm text-muted-foreground">No tienes vacaciones cerradas en {{ anio() }}.</li>
              }
            </ul>
            @if (historialDelAnio().length > historialVisible().length) {
              <button hlmBtn variant="ghost" size="sm" class="w-full" (click)="mostrar.update((n) => n + POR_PAGINA)">
                Ver {{ Math.min(POR_PAGINA, historialDelAnio().length - historialVisible().length) }} más
                <span class="text-muted-foreground tabular-nums">({{ historialVisible().length }} de {{ historialDelAnio().length }})</span>
              </button>
            }
          </section>
        }

        @if (!lista.length) {
          <div class="flex flex-col items-center gap-3 rounded-xl border border-dashed bg-card px-6 py-12 text-center">
            <span class="grid size-12 place-items-center rounded-full bg-primary/10 text-primary"
              ><ng-icon name="lucidePalmtree" size="22"
            /></span>
            <div>
              <p class="font-medium">Aún no tienes vacaciones</p>
              <p class="text-sm text-pretty text-muted-foreground">Cuando quieras salir, solicítalas aquí; tu formato se genera solo.</p>
            </div>
            <button hlmBtn variant="outline" size="sm" (click)="abrirSolicitud()">
              <ng-icon name="lucideCalendarPlus" />Solicitar vacaciones
            </button>
          </div>
        }
      } @else {
        <div class="grid grid-cols-3 gap-3">
          <div class="h-20 animate-pulse rounded-xl bg-muted"></div>
          <div class="h-20 animate-pulse rounded-xl bg-muted"></div>
          <div class="h-20 animate-pulse rounded-xl bg-muted"></div>
        </div>
        <div class="grid gap-3 md:grid-cols-2">
          <div class="h-36 animate-pulse rounded-xl bg-muted"></div>
          <div class="h-36 animate-pulse rounded-xl bg-muted"></div>
        </div>
      }
      }
    </div>

    <hlm-dialog [state]="solicitando() ? 'open' : 'closed'" (closed)="solicitando.set(false)">
      <hlm-dialog-content *hlmDialogPortal="let ctx" class="max-h-[90vh] overflow-y-auto sm:max-w-md">
        <form class="space-y-4" (ngSubmit)="solicitar()">
          <hlm-dialog-header>
            <h3 hlmDialogTitle>Solicitar vacaciones</h3>
            <p hlmDialogDescription>
              Nexus llenará tu formato OSF-RH-FT-34 con tus datos, estas fechas y tu firma, y lo
              enviará a tu gerencia.
            </p>
          </hlm-dialog-header>
          <div class="grid grid-cols-2 gap-3">
            <div class="space-y-1.5">
              <label hlmLabel for="mis-inicio">Desde</label>
              <input
                hlmInput
                id="mis-inicio"
                name="inicio"
                type="date"
                class="w-full"
                [(ngModel)]="fechaInicio"
                (ngModelChange)="inicio.set($event)"
              />
              @if (errores()['fechaInicio']) {
                <p class="text-sm text-destructive">{{ errores()['fechaInicio'] }}</p>
              }
            </div>
            <div class="space-y-1.5">
              <label hlmLabel for="mis-fin">Hasta</label>
              <input
                hlmInput
                id="mis-fin"
                name="fin"
                type="date"
                class="w-full"
                [min]="fechaInicio"
                [(ngModel)]="fechaFin"
                (ngModelChange)="fin.set($event)"
              />
              @if (errores()['fechaFin']) {
                <p class="text-sm text-destructive">{{ errores()['fechaFin'] }}</p>
              }
            </div>
          </div>
          @if (periodo(); as p) {
            <p
              class="-mt-1 text-sm tabular-nums"
              [class]="p.excede ? 'text-destructive' : 'text-muted-foreground'"
            >
              {{ p.texto }}
            </p>
          }
          <div class="space-y-1.5">
            <label hlmLabel for="mis-obs"
              >Observaciones
              <span class="font-normal text-muted-foreground">(opcional)</span></label
            >
            <textarea
              hlmTextarea
              id="mis-obs"
              name="obs"
              rows="2"
              maxlength="500"
              class="w-full"
              [(ngModel)]="observaciones"
            ></textarea>
            @if (errores()['observaciones']) {
              <p class="text-sm text-destructive">{{ errores()['observaciones'] }}</p>
            }
          </div>
          @if (cruces().length) {
            <div class="flex items-start gap-2 rounded-lg border border-sky-200 bg-sky-50 px-3 py-2 text-sm text-sky-900 dark:border-sky-900 dark:bg-sky-950/40 dark:text-sky-200">
              <ng-icon name="lucideUsers" class="mt-0.5 shrink-0" />
              <p>
                Esos días también sale{{ cruces().length > 1 ? 'n' : '' }}:
                @for (c of cruces(); track c.nombre + c.rango; let ultimo = $last) {
                  <strong>{{ c.nombre }}</strong> ({{ c.rango }}){{ ultimo ? '.' : ', ' }}
                }
                Puedes enviarla igual; tu gerencia lo verá al aprobar.
              </p>
            </div>
          }
          @if (tengoFirma() === false) {
            <div class="space-y-1.5">
              <span hlmLabel>Tu firma</span>
              <p class="text-xs text-pretty text-muted-foreground">
                Aún no tienes una firma registrada: trázala con el mouse o el dedo. Va en «Firma de
                Conformidad del Empleado».
              </p>
              <nx-firma-canvas (cambio)="firma.set($event)" [deshabilitado]="guardando()" />
              @if (errores()['firma']) {
                <p class="text-sm text-destructive">{{ errores()['firma'] }}</p>
              }
            </div>
          }
          <hlm-dialog-footer>
            <button hlmBtn type="button" variant="outline" (click)="solicitando.set(false)">
              Cancelar
            </button>
            <button hlmBtn type="submit" [disabled]="guardando() || (tengoFirma() === false && !firma())">
              {{ guardando() ? 'Enviando...' : 'Enviar solicitud' }}
            </button>
          </hlm-dialog-footer>
        </form>
      </hlm-dialog-content>
    </hlm-dialog>
  `,
})
export class MisVacaciones implements OnInit {
  private readonly http = inject(ApiService);
  private readonly router = inject(Router);
  protected readonly clases = CLASES_ESTADO;
  readonly vacaciones = signal<FilaVacacion[] | null>(null);
  readonly porCorregir = computed(
    () => (this.vacaciones() ?? []).filter((v) => v.estado === 'creado').length,
  );

  /** Mis solicitudes o el calendario del equipo */
  readonly vista = signal<'mias' | 'calendario'>('mias');
  protected readonly Math = Math;
  protected readonly POR_PAGINA = 8;
  protected readonly anioActual = new Date().getFullYear();
  /** En curso: piden algo (corregir, aprobar) o están por venir; el resto es historial */
  readonly enCurso = computed(() => (this.vacaciones() ?? []).filter((v) => EN_CURSO.includes(v.estado)));
  readonly historial = computed(() => (this.vacaciones() ?? []).filter((v) => !EN_CURSO.includes(v.estado)));
  /** Años del historial, del más reciente al más antiguo */
  readonly anios = computed(() => [...new Set(this.historial().map((v) => anioDe(v.fechaInicio)))].sort((a, b) => b - a));
  readonly anioElegido = signal<number | null>(null);
  readonly anio = computed(() => this.anioElegido() ?? this.anios()[0] ?? this.anioActual);
  readonly historialDelAnio = computed(() => this.historial().filter((v) => anioDe(v.fechaInicio) === this.anio()));
  readonly mostrar = signal(8);
  readonly historialVisible = computed(() => this.historialDelAnio().slice(0, this.mostrar()));
  readonly resumen = computed(() => {
    const lista = this.vacaciones() ?? [];
    return {
      porAprobar: lista.filter((v) => v.estado === 'por_revisar').length,
      porVenir: lista.filter((v) => v.estado === 'pendiente' || v.estado === 'gozando').length,
      diasDelAnio: lista
        .filter((v) => TOMADAS.includes(v.estado) && anioDe(v.fechaInicio) === this.anioActual)
        .reduce((total, v) => total + v.dias, 0),
    };
  });

  /** Compañeros que salen en las fechas elegidas (solo informa; no impide enviar) */
  readonly cruces = signal<{ nombre: string; rango: string }[]>([]);
  private readonly buscarCruces = effect(() => {
    const inicio = this.inicio();
    const fin = this.fin();
    untracked(() => {
      this.cruces.set([]);
      if (!inicio || !fin || fin < inicio || !this.solicitando()) {
        return;
      }
      pedirCalendario(this.http, inicio, fin)
        .then((datos) => {
          // Solo si siguen siendo las mismas fechas
          if (this.inicio() === inicio && this.fin() === fin) {
            this.cruces.set(crucesCon(datos, inicio, fin));
          }
        })
        .catch(() => this.cruces.set([]));
    });
  });

  /** null mientras se consulta; false pide dibujarla al solicitar */
  readonly tengoFirma = signal<boolean | null>(null);
  readonly firma = signal<string | null>(null);

  readonly solicitando = signal(false);
  readonly guardando = signal(false);
  readonly errores = signal<Record<string, string>>({});
  fechaInicio = '';
  fechaFin = '';
  observaciones = '';
  /** Las fechas como señales, para el resumen en vivo (días y código) */
  readonly inicio = signal('');
  readonly fin = signal('');
  readonly periodo = computed(() => resumenPeriodo(this.inicio(), this.fin()));

  async ngOnInit(): Promise<void> {
    this.http
      .get<{ tengoFirma: boolean }>(`${API_VACACIONES}/mi-firma`)
      .then((r) => this.tengoFirma.set(r.tengoFirma))
      .catch(() => this.tengoFirma.set(true));
    try {
      const mias = await this.http.get<FilaVacacion[]>(`${API_VACACIONES}/mias`);
      // Las observadas (esperan su corrección) van primero; el resto, de la más reciente a la más antigua
      this.vacaciones.set([
        ...mias.filter((v) => v.estado === 'creado'),
        ...mias.filter((v) => v.estado !== 'creado'),
      ]);
    } catch (error) {
      this.vacaciones.set([]);
      avisos.error(error);
    }
  }

  /** Para el colaborador: "Creado" es una solicitud devuelta con observación y "Por revisar", una por aprobar */
  etiqueta(v: FilaVacacion): string {
    return v.estado === 'creado'
      ? 'Observada'
      : v.estado === 'por_revisar'
        ? 'Por aprobar'
        : v.estadoEtiqueta;
  }

  elegirAnio(anio: number): void {
    this.anioElegido.set(anio);
    this.mostrar.set(this.POR_PAGINA);
  }

  abrirSolicitud(): void {
    this.errores.set({});
    this.firma.set(null);
    this.fechaInicio = this.fechaFin = this.observaciones = '';
    this.inicio.set('');
    this.fin.set('');
    this.solicitando.set(true);
  }

  async solicitar(): Promise<void> {
    this.guardando.set(true);
    this.errores.set({});
    try {
      const { id } = await this.http.post<{ id: number }>(`${API_VACACIONES}/mias`, {
        fechaInicio: this.fechaInicio || null,
        fechaFin: this.fechaFin || null,
        observaciones: this.observaciones,
        firma: this.tengoFirma() === false ? this.firma() : null,
      });
      avisos.exito('Solicitud enviada: tu formato ya está listo y tu gerencia recibió el aviso.');
      // Primero se cierra el diálogo (su animación); si se navega antes, su capa queda huérfana sobre la ficha
      this.solicitando.set(false);
      await new Promise((listo) => setTimeout(listo, 250));
      this.router.navigate(['/operaciones/vacaciones/mias', id]);
    } catch (error) {
      const e = ErrorApi.desde(error);
      e.estado === 422 ? this.errores.set(e.errores) : avisos.error(e);
    } finally {
      this.guardando.set(false);
    }
  }
}
