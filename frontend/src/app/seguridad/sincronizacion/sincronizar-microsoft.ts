import { Component, OnInit, computed, inject, model, output, signal } from '@angular/core';
import { HlmButtonImports } from '@spartan-ng/helm/button';
import { HlmDialogImports } from '@spartan-ng/helm/dialog';
import { ApiService, ErrorApi } from '../../nucleo/api.service';
import { SesionService } from '../../nucleo/sesion.service';
import {
  ACCIONES,
  API_SINCRONIZACION,
  EstadoSincronizacion,
  ResultadoSincronizacion,
  TOTALES,
  type AccionSincronizacion,
  pideForzar,
  resumenUltima,
} from './sincronizacion.modelo';

/**
 * Diálogo "Sincronizar con Microsoft" (SincronizarEntraDialog de v1): primero se simula (qué
 * crearía, actualizaría o desactivaría) y luego se aplica. Uso: <nx-sincronizar-microsoft [(abierto)]="..." (sincronizado)="recargar()" />
 */
@Component({
  selector: 'nx-sincronizar-microsoft',
  imports: [HlmButtonImports, HlmDialogImports],
  template: `
    <hlm-dialog [state]="abierto() ? 'open' : 'closed'" (closed)="cerrar()">
      <hlm-dialog-content *hlmDialogPortal="let ctx" class="max-h-[94vh] w-[calc(100vw-1.5rem)] overflow-y-auto sm:max-w-[min(80rem,calc(100vw-4rem))]">
        <hlm-dialog-header>
          <h3 hlmDialogTitle>Sincronizar con Microsoft</h3>
          <p hlmDialogDescription>
            Trae las cuentas de Microsoft 365: crea a los nuevos, actualiza nombre, área, jefe y roles, y desactiva a quienes ya no están.
            Primero revisa la simulación; no se guarda nada hasta que apliques.
          </p>
        </hlm-dialog-header>

        @if (error(); as e) {
          <div class="space-y-2 rounded-lg border border-red-200 bg-red-50 p-3 text-sm text-red-800 dark:border-red-900 dark:bg-red-950/40 dark:text-red-300" role="alert">
            <p>{{ e.message }}</p>
            @if (forzable()) {
              <label class="flex items-center gap-2 font-medium">
                <input type="checkbox" class="size-4 accent-primary" [checked]="forzar()" (change)="forzar.set($any($event.target).checked)" />
                Entiendo, desactivarlos de todas formas
              </label>
            }
          </div>
        }

        @if (resultado(); as r) {
          <div class="space-y-3">
            <p class="text-sm font-medium" [class]="r.simulado ? 'text-amber-700 dark:text-amber-400' : 'text-emerald-700 dark:text-emerald-400'">
              {{ r.simulado ? 'Simulación: esto es lo que pasaría. Todavía no se guardó nada.' : 'Sincronización aplicada.' }}
            </p>

            <div class="grid grid-cols-3 gap-2 sm:grid-cols-7">
              @for (total of totales; track total.clave) {
                @if (total.accion && (r.totales[total.clave] ?? 0) > 0) {
                  <button
                    type="button"
                    class="rounded-lg border p-2 text-center transition"
                    [class]="filtro() === total.accion ? 'border-primary bg-primary/5 ring-2 ring-primary/15' : 'hover:border-primary/40 hover:bg-muted/50'"
                    [attr.aria-pressed]="filtro() === total.accion"
                    [title]="filtro() === total.accion ? 'Ver todos' : 'Ver solo ' + total.etiqueta.toLowerCase()"
                    (click)="filtrar(total.accion)"
                  >
                    <p class="text-xl font-bold tabular-nums">{{ r.totales[total.clave] ?? 0 }}</p>
                    <p class="text-xs text-muted-foreground">{{ total.etiqueta }}</p>
                  </button>
                } @else {
                  <div class="rounded-lg border p-2 text-center">
                    <p class="text-xl font-bold tabular-nums">{{ r.totales[total.clave] ?? 0 }}</p>
                    <p class="text-xs text-muted-foreground">{{ total.etiqueta }}</p>
                  </div>
                }
              }
            </div>

            @if (filtro(); as f) {
              <p class="flex items-center justify-between text-xs text-muted-foreground">
                <span>Mostrando solo: <span class="font-medium text-foreground">{{ acciones[f].etiqueta }}</span> ({{ cambiosVisibles().length }})</span>
                <button type="button" class="font-medium text-primary hover:underline" (click)="filtrar(null)">Ver todos</button>
              </p>
            }
            @if (cambiosVisibles().length > 0) {
              <div class="max-h-80 overflow-y-auto rounded-lg border lg:max-h-[50vh]">
                <table class="w-full text-sm">
                  <thead class="sticky top-0 bg-muted text-xs text-muted-foreground">
                    <tr>
                      <th class="px-3 py-2 text-left font-medium">Cambio</th>
                      <th class="px-3 py-2 text-left font-medium">Usuario</th>
                      <th class="px-3 py-2 text-left font-medium">Detalle</th>
                    </tr>
                  </thead>
                  <tbody class="divide-y">
                    @for (c of cambiosVisibles(); track $index) {
                      <tr>
                        <td class="px-3 py-1.5 align-top">
                          <span class="rounded-full px-2 py-0.5 text-xs font-semibold whitespace-nowrap" [class]="acciones[c.accion].clase">
                            {{ acciones[c.accion].etiqueta }}
                          </span>
                        </td>
                        <td class="px-3 py-1.5 align-top">
                          <div>{{ c.nombre }}</div>
                          <div class="text-xs text-muted-foreground">{{ c.correo }}</div>
                        </td>
                        <td class="px-3 py-1.5 align-top text-xs text-muted-foreground">{{ c.detalle }}</td>
                      </tr>
                    }
                  </tbody>
                </table>
              </div>
            }
          </div>
        }

        <hlm-dialog-footer>
          <button hlmBtn type="button" variant="outline" [disabled]="cargando() !== null" (click)="abierto.set(false)">Cerrar</button>
          @if (!aplicado()) {
            <button hlmBtn type="button" variant="outline" [disabled]="cargando() !== null" (click)="ejecutar(true)">
              {{ cargando() === 'simular' ? 'Consultando Microsoft…' : resultado() ? 'Volver a simular' : 'Simular' }}
            </button>
          }
          @if (resultado()?.simulado) {
            <button hlmBtn type="button" [disabled]="cargando() !== null || (forzable() && !forzar())" (click)="ejecutar(false)">
              {{ cargando() === 'aplicar' ? 'Aplicando…' : 'Aplicar cambios' }}
            </button>
          }
        </hlm-dialog-footer>
      </hlm-dialog-content>
    </hlm-dialog>
  `,
})
export class SincronizarMicrosoft {
  private readonly http = inject(ApiService);

  readonly abierto = model(false);
  /** Se emite después de aplicar (no al simular), para recargar la lista de usuarios. */
  readonly sincronizado = output<ResultadoSincronizacion>();

  protected readonly acciones = ACCIONES;
  protected readonly totales = TOTALES;

  readonly resultado = signal<ResultadoSincronizacion | null>(null);
  readonly error = signal<ErrorApi | null>(null);
  readonly cargando = signal<'simular' | 'aplicar' | null>(null);
  readonly forzar = signal(false);

  readonly forzable = computed(() => pideForzar(this.error()));

  /** La acción que se ve en la tabla (al pulsar una tarjeta); null, todas */
  readonly filtro = signal<AccionSincronizacion | null>(null);
  readonly cambiosVisibles = computed(() => {
    const cambios = this.resultado()?.cambios ?? [];
    const filtro = this.filtro();
    return filtro ? cambios.filter((c) => c.accion === filtro) : cambios;
  });

  filtrar(accion: AccionSincronizacion | null | undefined): void {
    this.filtro.set(!accion || this.filtro() === accion ? null : accion);
  }
  readonly aplicado = computed(() => this.resultado()?.simulado === false);

  async ejecutar(simular: boolean): Promise<void> {
    this.cargando.set(simular ? 'simular' : 'aplicar');
    this.error.set(null);
    try {
      const resultado = await this.http.post<ResultadoSincronizacion>(API_SINCRONIZACION, { simular, forzar: this.forzar() });
      this.resultado.set(resultado);
      this.filtro.set(null);
      if (!simular) {
        this.sincronizado.emit(resultado);
      }
    } catch (error) {
      this.error.set(ErrorApi.desde(error));
    } finally {
      this.cargando.set(null);
    }
  }

  cerrar(): void {
    this.abierto.set(false);
    this.resultado.set(null);
    this.filtro.set(null);
    this.error.set(null);
    this.forzar.set(false);
  }
}

/**
 * Para la cabecera de Usuarios: la línea "Última sincronización con Microsoft…" y el botón que abre
 * el diálogo. El botón solo aparece con seguridad.usuarios.crear y si Microsoft está configurado.
 * Uso: <nx-panel-sincronizacion-microsoft (sincronizado)="recargar()" />
 */
@Component({
  selector: 'nx-panel-sincronizacion-microsoft',
  imports: [HlmButtonImports, SincronizarMicrosoft],
  template: `
    <div class="flex flex-wrap items-center gap-x-3 gap-y-2">
      @if (resumen(); as texto) {
        <p class="text-xs text-muted-foreground">{{ texto }}</p>
      }
      @if (puedeSincronizar()) {
        <button hlmBtn type="button" variant="outline" size="sm" (click)="abierto.set(true)">Sincronizar con Microsoft</button>
      }
    </div>
    <nx-sincronizar-microsoft [(abierto)]="abierto" (sincronizado)="alSincronizar($event)" />
  `,
})
export class PanelSincronizacionMicrosoft implements OnInit {
  private readonly http = inject(ApiService);
  private readonly sesion = inject(SesionService);

  readonly sincronizado = output<ResultadoSincronizacion>();

  readonly abierto = signal(false);
  readonly estado = signal<EstadoSincronizacion | null>(null);
  readonly resumen = computed(() => resumenUltima(this.estado()?.ultima ?? null));
  readonly puedeSincronizar = computed(() => this.sesion.puede('seguridad.usuarios.crear') && this.estado()?.configurada === true);

  ngOnInit(): void {
    this.cargar();
  }

  alSincronizar(resultado: ResultadoSincronizacion): void {
    this.cargar();
    this.sincronizado.emit(resultado);
  }

  private async cargar(): Promise<void> {
    try {
      this.estado.set(await this.http.get<EstadoSincronizacion>(API_SINCRONIZACION));
    } catch {
      // Sin permiso o sin conexión: no se muestra la línea ni el botón
      this.estado.set(null);
    }
  }
}
