import { Component, OnInit, computed, inject, input, signal } from '@angular/core';
import { DatePipe } from '@angular/common';
import { ApiService } from '../../../nucleo/api.service';
import {
  API_MANTENIMIENTOS,
  DetalleProgramacion,
  ESTADOS_INFORME,
  ESTADOS_PROGRAMACION,
  TIPOS_MANTENIMIENTO,
  resumenAvance,
} from '../../../inventario/mantenimientos/mantenimientos.modelo';
import { EstadoVista, mensajeDeVista } from '../estado-vista';
import { Ver } from '../ver.directive';

/** Cuántos equipos se listan antes de "y N más" */
const EQUIPOS_VISIBLES = 10;

/** Vista rápida de un mantenimiento programado: qué es, cuándo, quién lo hace, cuánto va y qué equipos incluye */
@Component({
  selector: 'nx-vista-mantenimiento',
  imports: [DatePipe, EstadoVista, Ver],
  template: `
    @if (programacion(); as p) {
      <div class="space-y-5">
        <div class="pr-6">
          <p class="text-xs font-medium text-muted-foreground">
            Mantenimiento {{ (tipos[p.tipo] ?? p.tipo).toLowerCase() }}
          </p>
          <h2 class="flex flex-wrap items-center gap-2 text-lg font-semibold">
            <span>{{ p.nombre }}</span>
            <span
              class="rounded-full px-2 py-0.5 text-xs font-medium"
              [class]="estados[p.estado].clase"
              >{{ estados[p.estado].nombre }}</span
            >
          </h2>
          <p class="text-sm text-muted-foreground">
            <span class="font-mono">{{ p.codigo }}</span
            >{{ sedes() ? ' · ' + sedes() : '' }}
          </p>
        </div>

        <dl class="grid grid-cols-2 gap-x-4 gap-y-3 text-sm sm:grid-cols-3">
          <div>
            <dt class="text-xs text-muted-foreground">Periodo</dt>
            <dd class="font-medium">
              {{ p.fechaInicio | date: 'dd/MM/yyyy' }} – {{ p.fechaFin | date: 'dd/MM/yyyy' }}
            </dd>
          </div>
          <div>
            <dt class="text-xs text-muted-foreground">Técnico responsable</dt>
            <dd class="font-medium">{{ p.tecnico ?? '—' }}</dd>
          </div>
          <div>
            <dt class="text-xs text-muted-foreground">Programado por</dt>
            <dd class="font-medium">{{ p.creadoPor ?? '—' }}</dd>
            @if (p.creadoEn) {
              <dd class="text-xs text-muted-foreground">{{ p.creadoEn | date: 'dd/MM/yyyy' }}</dd>
            }
          </div>
          <div class="col-span-2 sm:col-span-3">
            <dt class="text-xs text-muted-foreground">Avance</dt>
            <dd class="flex items-center gap-2">
              <div class="h-2 flex-1 overflow-hidden rounded-full bg-muted">
                <div
                  class="h-full rounded-full bg-emerald-500"
                  [style.width.%]="avance().porcentaje"
                ></div>
              </div>
              <span class="text-xs font-medium tabular-nums"
                >{{ avance().terminados }} de {{ avance().total }} equipos hechos</span
              >
            </dd>
            @if (avance().porFirmar > 0) {
              <dd class="text-xs text-amber-700 dark:text-amber-400">
                {{ avance().porFirmar }} por firmar
              </dd>
            }
          </div>
        </dl>

        @if (p.estado === 'CANCELADA' && p.motivoCancelacion) {
          <p
            class="rounded-md border border-red-200 bg-red-50 px-3 py-2 text-sm text-red-800 dark:border-red-900 dark:bg-red-950/40 dark:text-red-300"
          >
            <strong>Cancelada:</strong> {{ p.motivoCancelacion }}
          </p>
        }

        <div>
          <p class="mb-1.5 text-xs text-muted-foreground">Equipos ({{ p.equipos.length }})</p>
          @if (p.equipos.length > 0) {
            <ul class="divide-y rounded-md border">
              @for (e of equiposVisibles(); track e.mantenimientoId) {
                <li class="flex items-center justify-between gap-3 px-3 py-2 text-sm">
                  <span class="min-w-0 truncate">
                    <a
                      class="font-mono font-medium text-primary hover:underline"
                      nxVer="equipo"
                      [nxVerId]="e.etiqueta"
                      >{{ e.etiqueta }}</a
                    >
                    <span class="text-muted-foreground">
                      · {{ unir(e.persona, e.sede) || (e.descripcion ?? 'Sin datos') }}</span
                    >
                  </span>
                  <span class="flex shrink-0 items-center gap-2">
                    <span class="text-xs text-muted-foreground tabular-nums">{{
                      e.fecha | date: 'dd/MM'
                    }}</span>
                    <span
                      class="rounded-full px-2 py-0.5 text-xs font-medium"
                      [class]="estadosInforme[e.estado].clase"
                      >{{ estadosInforme[e.estado].nombre }}</span
                    >
                  </span>
                </li>
              }
            </ul>
            @if (restantes() > 0) {
              <p class="mt-1 text-xs text-muted-foreground">
                Y {{ restantes() }} más en la ficha completa.
              </p>
            }
          } @else {
            <p class="text-sm text-muted-foreground">No tiene equipos.</p>
          }
        </div>
      </div>
    } @else {
      <nx-estado-vista [error]="error()" />
    }
  `,
})
export class VistaMantenimiento implements OnInit {
  private readonly http = inject(ApiService);
  protected readonly tipos = TIPOS_MANTENIMIENTO;
  protected readonly estados = ESTADOS_PROGRAMACION;
  protected readonly estadosInforme = ESTADOS_INFORME;

  /** El id del mantenimiento (la programación) */
  readonly id = input.required<string>();

  protected readonly programacion = signal<DetalleProgramacion | null>(null);
  protected readonly error = signal<string | null>(null);

  protected readonly avance = computed(() =>
    resumenAvance((this.programacion()?.equipos ?? []).map((equipo) => equipo.estado)),
  );
  protected readonly equiposVisibles = computed(() =>
    (this.programacion()?.equipos ?? []).slice(0, EQUIPOS_VISIBLES),
  );
  protected readonly restantes = computed(() =>
    Math.max(0, (this.programacion()?.equipos.length ?? 0) - EQUIPOS_VISIBLES),
  );
  /** Las sedes de sus equipos, sin repetir ("Paita · Piura") */
  protected readonly sedes = computed(() => {
    const sedes = (this.programacion()?.equipos ?? [])
      .map((equipo) => equipo.sede)
      .filter((sede): sede is string => !!sede);
    return [...new Set(sedes)].join(' · ');
  });

  async ngOnInit(): Promise<void> {
    try {
      this.programacion.set(
        await this.http.get<DetalleProgramacion>(
          `${API_MANTENIMIENTOS}/${encodeURIComponent(this.id())}`,
        ),
      );
    } catch (error) {
      this.error.set(mensajeDeVista(error));
    }
  }

  /** Une los datos que hay ("Juan Pérez · Paita"), sin dejar separadores sueltos */
  protected unir(...partes: (string | null | undefined)[]): string {
    return partes.filter((parte) => !!parte).join(' · ');
  }
}
