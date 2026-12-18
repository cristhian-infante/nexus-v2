import { Component, OnInit, computed, inject, signal } from '@angular/core';
import { NgIcon, provideIcons } from '@ng-icons/core';
import { lucideCalendarClock } from '@ng-icons/lucide';
import { HlmButtonImports } from '@spartan-ng/helm/button';
import { ApiService, ErrorApi } from '../../nucleo/api.service';
import { avisos } from '../../nucleo/avisos';
import { ElegirUsuario } from '../../soporte/solicitudes/elegir-usuario';
import { API_VACACIONES } from './vacaciones.modelo';

interface Persona {
  id: number;
  nombre: string;
}

interface ConfiguracionAprobacion {
  actual: { aprobador: Persona | null; suplente: Persona | null; aprobadorDeVacaciones: boolean };
  candidatos: Persona[];
}

/**
 * Áreas y aprobadores › Vacaciones: quién aprueba las vacaciones (una sola persona) y su suplente, que aprueba las de
 * ella y las de todos mientras ella está de vacaciones. Junto a los demás aprobadores, en un solo lugar.
 */
@Component({
  selector: 'nx-quien-aprueba-vacaciones',
  imports: [NgIcon, HlmButtonImports, ElegirUsuario],
  providers: [provideIcons({ lucideCalendarClock })],
  template: `
    <section class="rounded-xl border bg-card p-5 shadow-xs">
      <div class="flex flex-wrap items-start justify-between gap-3">
        <div class="max-w-3xl">
          <h2 class="flex items-center gap-2 font-semibold">
            <ng-icon name="lucideCalendarClock" class="text-muted-foreground" />Vacaciones del personal de TI
          </h2>
          <p class="mt-1 text-sm text-pretty text-muted-foreground">
            Las solicitudes le llegan solo a quien aprueba, y solo ella las aprueba u observa. El suplente aprueba las
            vacaciones de ella y las de todos mientras ella está de vacaciones. Sin nadie elegido, aprueba cualquiera
            con permiso de editar vacaciones.
          </p>
        </div>
        <button hlmBtn size="sm" class="w-full sm:w-auto" [disabled]="!cambiado() || guardando()" (click)="guardar()">
          {{ guardando() ? 'Guardando...' : 'Guardar' }}
        </button>
      </div>

      @if (config(); as c) {
        @if (c.actual.aprobadorDeVacaciones) {
          <p class="mt-3 rounded-lg bg-amber-50 px-3 py-2 text-sm text-amber-800 dark:bg-amber-950/40 dark:text-amber-300">
            {{ c.actual.aprobador?.nombre }} está de vacaciones: hoy {{ c.actual.suplente ? 'aprueba el suplente' : 'aprueban los demás con permiso' }}.
          </p>
        }
        <div class="mt-4 divide-y rounded-lg border">
          <div class="hidden grid-cols-3 gap-3 bg-muted/40 px-3 py-2 text-[11px] font-medium tracking-wider text-muted-foreground uppercase sm:grid">
            <span>Qué aprueba</span><span>Aprueba</span><span>Suplente</span>
          </div>
          <div class="grid gap-2 px-3 py-3 sm:grid-cols-3 sm:items-center sm:gap-3">
            <span class="text-sm font-medium">Solicitudes de vacaciones</span>
            <div class="min-w-0">
              <span class="mb-1 block text-xs text-muted-foreground sm:hidden">Aprueba</span>
              <nx-elegir-usuario [usuarios]="usuarios()" [valor]="aprobadorId()" (valorChange)="elegirAprobador($event)" placeholder="Quién aprueba" />
              @if (errores()['aprobadorId']) {
                <p class="mt-1 text-xs text-destructive">{{ errores()['aprobadorId'] }}</p>
              }
            </div>
            <div class="min-w-0">
              <span class="mb-1 block text-xs text-muted-foreground sm:hidden">Suplente</span>
              <nx-elegir-usuario [usuarios]="usuarios()" [valor]="suplenteId()" (valorChange)="elegirSuplente($event)" placeholder="Suplente (opcional)" />
              @if (errores()['suplenteId']) {
                <p class="mt-1 text-xs text-destructive">{{ errores()['suplenteId'] }}</p>
              }
            </div>
          </div>
        </div>
        <p class="mt-2 text-xs text-muted-foreground">Solo se pueden elegir quienes tienen el permiso de editar vacaciones.</p>
      } @else {
        <div class="mt-4 h-20 animate-pulse rounded-lg bg-muted"></div>
      }
    </section>
  `,
})
export class QuienApruebaVacaciones implements OnInit {
  private readonly http = inject(ApiService);

  readonly config = signal<ConfiguracionAprobacion | null>(null);
  readonly usuarios = computed(() => (this.config()?.candidatos ?? []).map((p) => ({ ...p, correo: null })));
  readonly aprobadorId = signal<number | null>(null);
  readonly suplenteId = signal<number | null>(null);
  readonly cambiado = signal(false);
  readonly guardando = signal(false);
  readonly errores = signal<Record<string, string>>({});

  async ngOnInit(): Promise<void> {
    try {
      this.aplicar(await this.http.get<ConfiguracionAprobacion>(`${API_VACACIONES}/aprobacion`));
    } catch (error) {
      avisos.error(error);
    }
  }

  /** Sin quien apruebe no queda suplente: el suplente la reemplaza */
  elegirAprobador(id: number | null): void {
    this.aprobadorId.set(id);
    if (id === null || id === this.suplenteId()) {
      this.suplenteId.set(null);
    }
    this.cambiado.set(true);
  }

  elegirSuplente(id: number | null): void {
    this.suplenteId.set(id);
    this.cambiado.set(true);
  }

  async guardar(): Promise<void> {
    this.guardando.set(true);
    this.errores.set({});
    try {
      this.aplicar(
        await this.http.put<ConfiguracionAprobacion>(`${API_VACACIONES}/aprobacion`, {
          aprobadorId: this.aprobadorId(),
          suplenteId: this.aprobadorId() ? this.suplenteId() : null,
        }),
      );
      avisos.exito('Listo: las solicitudes de vacaciones le llegan solo a quien aprueba.');
    } catch (error) {
      const e = ErrorApi.desde(error);
      e.estado === 422 ? this.errores.set(e.errores) : avisos.error(e);
    } finally {
      this.guardando.set(false);
    }
  }

  private aplicar(configuracion: ConfiguracionAprobacion): void {
    this.config.set(configuracion);
    this.aprobadorId.set(configuracion.actual.aprobador?.id ?? null);
    this.suplenteId.set(configuracion.actual.suplente?.id ?? null);
    this.cambiado.set(false);
  }
}
