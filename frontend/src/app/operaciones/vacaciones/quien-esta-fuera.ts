import { Component, OnInit, computed, inject, signal } from '@angular/core';
import { RouterLink } from '@angular/router';
import { NgIcon, provideIcons } from '@ng-icons/core';
import { lucideChevronRight, lucidePalmtree } from '@ng-icons/lucide';
import { iniciales } from '../../compartido/iniciales';
import { ApiService } from '../../nucleo/api.service';
import { SesionService } from '../../nucleo/sesion.service';
import {
  CalendarioEquipo,
  PersonaCalendario,
  AusenciaCalendario,
  isoLocal,
  pedirCalendario,
  rangoCorto,
} from './calendario-vacaciones';

/** Días que mira hacia adelante */
const DIAS_ADELANTE = 14;
const DIAS_SEMANA = ['dom', 'lun', 'mar', 'mié', 'jue', 'vie', 'sáb'];

interface Salida {
  persona: PersonaCalendario;
  ausencia: AusenciaCalendario;
}

/**
 * Tarjeta del dashboard: quién del equipo de TI está de vacaciones hoy (y cuándo vuelve) y quién sale en las
 * próximas dos semanas. Solo para quien ve el calendario; si nadie sale, no ocupa lugar.
 */
@Component({
  selector: 'nx-quien-esta-fuera',
  imports: [RouterLink, NgIcon],
  providers: [provideIcons({ lucideChevronRight, lucidePalmtree })],
  template: `
    @if (hayAlgo()) {
      <section
        class="rounded-2xl border bg-card p-5 md:p-6"
        aria-labelledby="titulo-quien-esta-fuera"
      >
        <div class="mb-4 flex items-center justify-between gap-2">
          <h2 id="titulo-quien-esta-fuera" class="flex items-center gap-2 text-base font-semibold">
            <span class="grid size-8 place-items-center rounded-lg bg-primary/10 text-primary"
              ><ng-icon name="lucidePalmtree" size="16"
            /></span>
            Vacaciones del equipo
          </h2>
          <a
            [routerLink]="rutaCalendario()"
            class="flex items-center gap-0.5 text-sm font-medium text-primary hover:underline"
          >
            Ver calendario<ng-icon name="lucideChevronRight" size="14" />
          </a>
        </div>
        <div class="grid gap-5 sm:grid-cols-2">
          <div>
            <h3 class="mb-2 text-xs font-medium tracking-wide text-muted-foreground uppercase">
              De vacaciones hoy
            </h3>
            <ul class="space-y-2">
              @for (s of hoy(); track s.persona.userId) {
                <li class="flex items-center gap-2.5">
                  <span
                    class="grid size-8 shrink-0 place-items-center rounded-full bg-emerald-100 text-[11px] font-semibold text-emerald-800 dark:bg-emerald-950 dark:text-emerald-300"
                    >{{ iniciales(s.persona.nombre) }}</span
                  >
                  <div class="min-w-0">
                    <p class="truncate text-sm font-medium">
                      {{ s.persona.nombre }}{{ s.persona.soyYo ? ' (tú)' : '' }}
                    </p>
                    <p class="text-xs text-muted-foreground">
                      Vuelve el {{ vuelve(s.ausencia.fechaFin) }}
                    </p>
                  </div>
                </li>
              } @empty {
                <li class="text-sm text-muted-foreground">Todo el equipo está trabajando.</li>
              }
            </ul>
          </div>
          <div>
            <h3 class="mb-2 text-xs font-medium tracking-wide text-muted-foreground uppercase">
              Próximas 2 semanas
            </h3>
            <ul class="space-y-2">
              @for (s of proximas(); track s.persona.userId + s.ausencia.fechaInicio) {
                <li class="flex items-center gap-2.5">
                  <span
                    class="grid size-8 shrink-0 place-items-center rounded-full bg-muted text-[11px] font-semibold text-muted-foreground"
                    >{{ iniciales(s.persona.nombre) }}</span
                  >
                  <div class="min-w-0">
                    <p class="truncate text-sm font-medium">
                      {{ s.persona.nombre }}{{ s.persona.soyYo ? ' (tú)' : '' }}
                    </p>
                    <p class="text-xs text-muted-foreground tabular-nums">
                      {{ rangoCorto(s.ausencia.fechaInicio, s.ausencia.fechaFin) }}
                      @if (s.ausencia.estado === 'por_revisar') {
                        <span class="text-amber-700 dark:text-amber-400">· por aprobar</span>
                      }
                    </p>
                  </div>
                </li>
              } @empty {
                <li class="text-sm text-muted-foreground">Nadie sale en estos días.</li>
              }
            </ul>
          </div>
        </div>
      </section>
    }
  `,
})
export class QuienEstaFuera implements OnInit {
  private readonly http = inject(ApiService);
  private readonly sesion = inject(SesionService);
  protected readonly iniciales = iniciales;
  protected readonly rangoCorto = rangoCorto;

  private readonly datos = signal<CalendarioEquipo | null>(null);
  private readonly hoyIso = isoLocal(new Date());

  private readonly salidas = computed<Salida[]>(() => {
    const datos = this.datos();
    if (!datos) {
      return [];
    }
    const personas = new Map(datos.personas.map((p) => [p.userId, p]));
    return (
      datos.vacaciones
        // Lo observado (devuelto al colaborador) aún no es una salida
        .filter((a) => a.estado !== 'creado' && personas.has(a.userId))
        .map((ausencia) => ({ persona: personas.get(ausencia.userId)!, ausencia }))
    );
  });
  readonly hoy = computed(() =>
    this.salidas().filter(
      (s) => s.ausencia.fechaInicio <= this.hoyIso && s.ausencia.fechaFin >= this.hoyIso,
    ),
  );
  readonly proximas = computed(() =>
    this.salidas()
      .filter((s) => s.ausencia.fechaInicio > this.hoyIso)
      .sort((a, b) => a.ausencia.fechaInicio.localeCompare(b.ausencia.fechaInicio))
      .slice(0, 4),
  );
  readonly hayAlgo = computed(() => this.hoy().length > 0 || this.proximas().length > 0);
  readonly rutaCalendario = computed(() =>
    this.sesion.puede('operaciones.vacaciones.ver')
      ? '/operaciones/vacaciones'
      : '/operaciones/vacaciones/mias',
  );

  async ngOnInit(): Promise<void> {
    if (
      !this.sesion.puede('operaciones.vacaciones.ver') &&
      !this.sesion.puede('operaciones.vacaciones.colaborador')
    ) {
      return;
    }
    const hasta = new Date();
    hasta.setDate(hasta.getDate() + DIAS_ADELANTE);
    try {
      this.datos.set(await pedirCalendario(this.http, this.hoyIso, isoLocal(hasta)));
    } catch {
      // Es un extra del dashboard: si falla, no se muestra
    }
  }

  /** "lun 22": el primer día hábil después del último de vacaciones */
  vuelve(fin: string): string {
    const [a, m, d] = fin.split('-').map(Number);
    const fecha = new Date(a, m - 1, d + 1);
    while (fecha.getDay() === 0 || fecha.getDay() === 6) {
      fecha.setDate(fecha.getDate() + 1);
    }
    return `${DIAS_SEMANA[fecha.getDay()]} ${fecha.getDate()}`;
  }
}
