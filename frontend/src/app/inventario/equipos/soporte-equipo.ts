import { DatePipe } from '@angular/common';
import { Component, OnInit, effect, inject, input, signal } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { Ver } from '../../compartido/vista-rapida/ver.directive';
import { NgIcon, provideIcons } from '@ng-icons/core';
import { lucidePlus, lucideTrash2, lucideWrench } from '@ng-icons/lucide';
import { HlmButtonImports } from '@spartan-ng/helm/button';
import { HlmDialogImports } from '@spartan-ng/helm/dialog';
import { HlmInputImports } from '@spartan-ng/helm/input';
import { HlmLabelImports } from '@spartan-ng/helm/label';
import { ConfirmacionService } from '../../compartido/confirmacion';
import { ApiService, ErrorApi } from '../../nucleo/api.service';
import { avisos } from '../../nucleo/avisos';

/**
 * Una atención de soporte del equipo: el problema que tuvo y la solución aplicada. Las de un ticket
 * resuelto traen el ticket; las registradas directo en el equipo traen su id y van sin ticket.
 */
export interface AtencionEquipo {
  id: number | null;
  ticketId: number | null;
  codigo: string | null;
  titulo: string | null;
  estado: string | null;
  estadoEtiqueta: string | null;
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

/** Fecha y hora local para un input datetime-local: 2026-11-11T09:30 */
function ahoraLocal(): string {
  const d = new Date();
  d.setMinutes(d.getMinutes() - d.getTimezoneOffset());
  return d.toISOString().slice(0, 16);
}

/**
 * Historial de soporte del equipo: cada vez que un ticket suyo se resolvió, cuál fue el problema y
 * qué solución se aplicó, con el técnico y el ticket. TI también registra aquí lo que atendió sin
 * ticket (nadie lo reportó), y solo eso se puede borrar.
 */
@Component({
  selector: 'nx-soporte-equipo',
  imports: [
    DatePipe,
    Ver,
    NgIcon,
    FormsModule,
    HlmButtonImports,
    HlmDialogImports,
    HlmInputImports,
    HlmLabelImports,
  ],
  providers: [provideIcons({ lucidePlus, lucideTrash2, lucideWrench })],
  template: `
    <section class="rounded-xl border bg-card p-5 shadow-xs">
      <div class="mb-4 flex flex-wrap items-center justify-between gap-2">
        <h2 class="flex items-center gap-2 font-semibold">
          <ng-icon name="lucideWrench" class="text-muted-foreground" /><span
            >Atenciones de soporte</span
          >
        </h2>
        @if (puedeRegistrar()) {
          <button hlmBtn size="sm" variant="outline" (click)="abrirRegistro()">
            <ng-icon name="lucidePlus" />Registrar soporte
          </button>
        }
      </div>
      @if (atenciones(); as lista) {
        <ol class="relative ml-2 border-l">
          @for (a of lista; track $index) {
            <li class="mb-6 ml-5 last:mb-0">
              <span
                class="absolute -left-[5px] mt-1.5 size-2.5 rounded-full bg-primary ring-4 ring-card"
              ></span>
              <div class="flex flex-wrap items-center gap-x-2 gap-y-1">
                @if (a.ticketId) {
                  <a
                    class="font-mono text-sm font-semibold text-primary hover:underline"
                    nxVer="ticket" [nxVerId]="a.ticketId"
                    >{{ a.codigo }}</a
                  >
                  <span
                    class="rounded-full px-2 py-0.5 text-[11px] font-semibold"
                    [class]="clase(a.estado)"
                    >{{ a.estadoEtiqueta }}</span
                  >
                } @else {
                  <span
                    class="rounded-full bg-muted px-2 py-0.5 text-[11px] font-semibold text-muted-foreground"
                    >Sin ticket</span
                  >
                }
                <span class="text-xs text-muted-foreground">
                  {{ a.fecha ? (a.fecha | date: 'd MMM yyyy, HH:mm') : 'Sin fecha'
                  }}{{ a.tecnico ? ' · ' + a.tecnico : '' }}
                </span>
                @if (!a.ticketId && a.id && puedeRegistrar()) {
                  <button
                    hlmBtn
                    size="icon-sm"
                    variant="ghost"
                    class="ml-auto text-muted-foreground hover:text-destructive"
                    title="Borrar atención"
                    (click)="eliminar(a.id)"
                  >
                    <ng-icon name="lucideTrash2" /><span class="sr-only">Borrar atención</span>
                  </button>
                }
              </div>
              @if (a.titulo) {
                <p class="mt-0.5 text-xs text-muted-foreground">{{ a.titulo }}</p>
              }
              <dl class="mt-2 grid gap-2 text-sm sm:grid-cols-2">
                <div class="rounded-lg bg-muted/40 p-3">
                  <dt
                    class="text-[11px] font-medium tracking-wider text-muted-foreground uppercase"
                  >
                    Problema
                  </dt>
                  <dd class="mt-0.5 whitespace-pre-line">{{ a.problema }}</dd>
                </div>
                <div class="rounded-lg bg-muted/40 p-3">
                  <dt
                    class="text-[11px] font-medium tracking-wider text-muted-foreground uppercase"
                  >
                    Solución
                  </dt>
                  <dd class="mt-0.5 whitespace-pre-line">{{ a.solucion ?? '—' }}</dd>
                </div>
              </dl>
            </li>
          } @empty {
            <li class="ml-5 text-sm text-muted-foreground">
              Este equipo aún no tiene atenciones de soporte registradas.
            </li>
          }
        </ol>
      } @else {
        <div class="space-y-3">
          <div class="h-20 animate-pulse rounded-lg bg-muted"></div>
          <div class="h-20 animate-pulse rounded-lg bg-muted"></div>
        </div>
      }
    </section>

    <hlm-dialog [state]="registrando() ? 'open' : 'closed'" (closed)="registrando.set(false)">
      <hlm-dialog-content
        *hlmDialogPortal="let ctx"
        class="max-h-[90vh] overflow-y-auto sm:max-w-lg"
      >
        <form class="space-y-4" (ngSubmit)="guardar()">
          <hlm-dialog-header>
            <h3 hlmDialogTitle>Registrar soporte</h3>
            <p hlmDialogDescription>
              Lo que atendiste en este equipo sin que nadie generara un ticket. Queda a tu nombre en
              su historial de soporte.
            </p>
          </hlm-dialog-header>
          <div class="space-y-1.5">
            <label hlmLabel for="atencion-problema">Problema</label>
            <textarea
              hlmInput
              id="atencion-problema"
              name="problema"
              rows="3"
              maxlength="2000"
              class="min-h-20 w-full py-2"
              placeholder="Qué tenía el equipo"
              [(ngModel)]="problema"
            ></textarea>
            @if (errores()['problema']) {
              <p class="text-sm text-destructive">{{ errores()['problema'] }}</p>
            }
          </div>
          <div class="space-y-1.5">
            <label hlmLabel for="atencion-solucion">Solución</label>
            <textarea
              hlmInput
              id="atencion-solucion"
              name="solucion"
              rows="3"
              maxlength="2000"
              class="min-h-20 w-full py-2"
              placeholder="Qué se hizo para solucionarlo"
              [(ngModel)]="solucion"
            ></textarea>
            @if (errores()['solucion']) {
              <p class="text-sm text-destructive">{{ errores()['solucion'] }}</p>
            }
          </div>
          <div class="space-y-1.5">
            <label hlmLabel for="atencion-fecha">Fecha y hora</label>
            <input
              hlmInput
              id="atencion-fecha"
              name="fecha"
              type="datetime-local"
              class="w-full sm:w-64"
              [max]="maximo"
              [(ngModel)]="fecha"
            />
            @if (errores()['fecha']) {
              <p class="text-sm text-destructive">{{ errores()['fecha'] }}</p>
            } @else {
              <p class="text-xs text-muted-foreground">
                Cuándo se atendió; si fue antes, cámbiala.
              </p>
            }
          </div>
          <hlm-dialog-footer>
            <button hlmBtn type="button" variant="outline" (click)="registrando.set(false)">
              Cancelar
            </button>
            <button hlmBtn type="submit" [disabled]="guardando()">
              {{ guardando() ? 'Guardando...' : 'Registrar' }}
            </button>
          </hlm-dialog-footer>
        </form>
      </hlm-dialog-content>
    </hlm-dialog>
  `,
})
export class SoporteEquipo implements OnInit {
  readonly etiqueta = input.required<string>();
  /** Técnicos de TI (soporte.tickets.atender): registran y borran lo atendido sin ticket */
  readonly puedeRegistrar = input(false);
  /** Cada vez que sube, abre el formulario (el botón "Registrar soporte" de la ficha o ?registrar=1) */
  readonly pedirRegistro = input(0);

  private readonly http = inject(ApiService);
  private readonly confirmacion = inject(ConfirmacionService);
  readonly atenciones = signal<AtencionEquipo[] | null>(null);

  readonly registrando = signal(false);
  readonly guardando = signal(false);
  readonly errores = signal<Record<string, string>>({});
  readonly problema = signal('');
  readonly solucion = signal('');
  readonly fecha = signal(ahoraLocal());
  maximo = ahoraLocal();

  constructor() {
    effect(() => {
      if (this.pedirRegistro() > 0 && this.puedeRegistrar()) {
        this.abrirRegistro();
      }
    });
  }

  private get url(): string {
    return `/api/inventario/equipos/${encodeURIComponent(this.etiqueta())}/atenciones`;
  }

  async ngOnInit(): Promise<void> {
    try {
      this.atenciones.set(await this.http.get<AtencionEquipo[]>(this.url));
    } catch (error) {
      this.atenciones.set([]);
      avisos.error(error);
    }
  }

  clase(estado: string | null): string {
    return (
      CLASES_ESTADO[estado ?? ''] ??
      'bg-amber-100 text-amber-800 dark:bg-amber-950 dark:text-amber-300'
    );
  }

  abrirRegistro(): void {
    this.errores.set({});
    this.problema.set('');
    this.solucion.set('');
    this.maximo = ahoraLocal();
    this.fecha.set(this.maximo);
    this.registrando.set(true);
  }

  async guardar(): Promise<void> {
    this.errores.set({});
    this.guardando.set(true);
    try {
      this.atenciones.set(
        await this.http.post<AtencionEquipo[]>(this.url, {
          problema: this.problema(),
          solucion: this.solucion(),
          fecha: this.fecha() ? `${this.fecha()}:00` : null,
        }),
      );
      this.registrando.set(false);
      avisos.exito('Soporte registrado en el historial del equipo.');
    } catch (error) {
      const api = ErrorApi.desde(error);
      if (api.estado === 422 && Object.keys(api.errores).length) {
        this.errores.set(api.errores);
      } else {
        avisos.error(api);
      }
    } finally {
      this.guardando.set(false);
    }
  }

  async eliminar(id: number): Promise<void> {
    const confirmado = await this.confirmacion.pedir({
      titulo: 'Borrar atención',
      mensaje: '¿Borrar esta atención registrada sin ticket? No se puede deshacer.',
      textoConfirmar: 'Borrar',
      peligroso: true,
    });
    if (!confirmado) {
      return;
    }
    try {
      this.atenciones.set(await this.http.delete<AtencionEquipo[]>(`${this.url}/${id}`));
      avisos.exito('Atención borrada.');
    } catch (error) {
      avisos.error(error);
    }
  }
}
