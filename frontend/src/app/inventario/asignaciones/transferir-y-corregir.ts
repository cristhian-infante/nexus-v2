import { Component, effect, inject, input, model, output, signal } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { HlmButtonImports } from '@spartan-ng/helm/button';
import { HlmDialogImports } from '@spartan-ng/helm/dialog';
import { HlmInputImports } from '@spartan-ng/helm/input';
import { HlmLabelImports } from '@spartan-ng/helm/label';
import { BuscarPersona, PersonaEncontrada } from '../../compartido/buscar-persona';
import { ApiService, ErrorApi } from '../../nucleo/api.service';
import { avisos } from '../../nucleo/avisos';
import { SelectorBuscable } from '../../compartido/selector-buscable';

const API = '/api/inventario/asignaciones';

/** La fecha y hora de ahora para un input datetime-local (AAAA-MM-DDTHH:mm) */
export function ahoraLocal(): string {
  const d = new Date();
  d.setMinutes(d.getMinutes() - d.getTimezoneOffset());
  return d.toISOString().slice(0, 16);
}

/**
 * Transferir el equipo a otra persona en un paso: registra la devolución de quien lo tiene y la entrega a la nueva,
 * cada una con su acta (cada uno firma la suya). Las líneas se quedan con quien las tenía.
 */
@Component({
  selector: 'nx-transferir-asignacion',
  imports: [
    SelectorBuscable,
    FormsModule,
    HlmButtonImports,
    HlmDialogImports,
    HlmInputImports,
    HlmLabelImports,
    BuscarPersona,
  ],
  template: `
    <hlm-dialog [state]="abierta() ? 'open' : 'closed'" (closed)="cerrar()">
      <hlm-dialog-content
        *hlmDialogPortal="let ctx"
        class="max-h-[92vh] overflow-y-auto sm:max-w-lg"
      >
        <form class="space-y-4" (ngSubmit)="transferir()">
          <hlm-dialog-header>
            <h3 hlmDialogTitle>Transferir {{ etiqueta() }}</h3>
            <p hlmDialogDescription>
              Pasa de {{ personaActual() ?? 'quien lo tiene' }} a otra persona en un solo paso: se
              registra su devolución y la entrega a la nueva, cada una con su acta para firmar.
            </p>
          </hlm-dialog-header>

          <div class="space-y-1.5">
            <label hlmLabel for="transferirA">¿A quién pasa?</label>
            <nx-buscar-persona idEntrada="transferirA" [(elegida)]="destino" />
            @if (errores()['personaId']) {
              <p class="text-sm text-destructive">{{ errores()['personaId'] }}</p>
            }
          </div>
          <div class="grid gap-4 sm:grid-cols-2">
            <div class="space-y-1.5">
              <label hlmLabel for="transferirFecha">Fecha</label>
              <input
                hlmInput
                id="transferirFecha"
                name="fecha"
                type="datetime-local"
                class="w-full"
                [(ngModel)]="fecha"
              />
            </div>
            <div class="space-y-1.5">
              <label hlmLabel for="transferirEstado">Estado en que lo entrega</label>
              <select
                id="transferirEstado"
                name="estado"
                class="h-9 w-full rounded-md border bg-transparent px-3 text-sm"
                [(ngModel)]="estadoFisico"
              >
                <option value="BUENO">Bueno</option>
                <option value="REGULAR">Regular</option>
                <option value="DAÑADO">Dañado</option>
              </select>
            </div>
          </div>
          <div class="space-y-1.5">
            <label hlmLabel for="transferirPrecio">Precio de reposición</label>
            <div class="flex gap-2">
              <select
                name="monedaReposicion"
                aria-label="Moneda"
                class="h-9 rounded-md border bg-transparent px-2 text-sm"
                [(ngModel)]="monedaReposicion"
              >
                <option value="PEN">S/</option>
                <option value="USD">US$</option>
              </select>
              <input
                hlmInput
                id="transferirPrecio"
                name="precioReposicion"
                type="number"
                min="0"
                step="0.01"
                class="w-full"
                placeholder="Lo que costaría reponerlo"
                [(ngModel)]="precioReposicion"
              />
            </div>
            <p class="text-xs text-muted-foreground">
              Va en el acta de entrega de la nueva persona. Viene el que tenía: confírmalo o
              actualízalo.
            </p>
            @if (errores()['precioReposicion']) {
              <p class="text-sm text-destructive">{{ errores()['precioReposicion'] }}</p>
            }
          </div>
          <div class="space-y-1.5">
            <label hlmLabel for="transferirNotas">Observaciones (opcional)</label>
            <textarea
              hlmInput
              id="transferirNotas"
              name="observaciones"
              rows="2"
              class="w-full"
              maxlength="900"
              [(ngModel)]="observaciones"
            ></textarea>
          </div>
          @if (errores()['general']) {
            <p class="rounded-md bg-destructive/10 p-3 text-sm text-destructive">
              {{ errores()['general'] }}
            </p>
          }
          <p class="text-xs text-muted-foreground">
            Sus líneas se quedan con quien las tenía. El nombre del PC y los accesorios pasan tal
            cual.
          </p>

          <hlm-dialog-footer>
            <button
              hlmBtn
              variant="outline"
              type="button"
              [disabled]="guardando()"
              (click)="cerrar()"
            >
              Cancelar
            </button>
            <button hlmBtn type="submit" [disabled]="!destino() || guardando()">
              {{ guardando() ? 'Transfiriendo...' : 'Transferir' }}
            </button>
          </hlm-dialog-footer>
        </form>
      </hlm-dialog-content>
    </hlm-dialog>
  `,
})
export class TransferirAsignacion {
  private readonly http = inject(ApiService);

  readonly abierta = model(false);
  readonly asignacionId = input.required<number>();
  readonly etiqueta = input<string | null>(null);
  readonly personaActual = input<string | null>(null);
  /** Se transfirió: la pantalla recarga */
  readonly hecho = output<void>();

  readonly destino = signal<PersonaEncontrada | null>(null);
  readonly errores = signal<Record<string, string>>({});
  readonly guardando = signal(false);
  fecha = ahoraLocal();
  estadoFisico = 'BUENO';
  observaciones = '';
  precioReposicion: number | null = null;
  monedaReposicion = 'PEN';

  constructor() {
    // Al abrir, el precio de reposición que tenía la asignación: se confirma o se actualiza
    effect(() => {
      if (!this.abierta()) {
        return;
      }
      const id = this.asignacionId();
      this.precioReposicion = null;
      this.monedaReposicion = 'PEN';
      void this.http
        .get<{ precioReposicion: number | null; monedaReposicion: string | null }>(`${API}/${id}`)
        .then((detalle) => {
          this.precioReposicion = detalle.precioReposicion;
          this.monedaReposicion = detalle.monedaReposicion ?? 'PEN';
        })
        .catch(() => undefined);
    });
  }

  cerrar(): void {
    if (!this.guardando()) {
      this.abierta.set(false);
    }
  }

  async transferir(): Promise<void> {
    const destino = this.destino();
    if (!destino) {
      return;
    }
    this.guardando.set(true);
    this.errores.set({});
    try {
      const r = await this.http.post<{ actaDevolucion: string; actaEntrega: string }>(
        `${API}/${this.asignacionId()}/transferir`,
        {
          personaId: destino.id,
          fecha: this.fecha ? `${this.fecha}:00` : null,
          estadoFisico: this.estadoFisico,
          observaciones: this.observaciones || null,
          precioReposicion: this.precioReposicion,
          monedaReposicion: this.monedaReposicion,
        },
      );
      avisos.exito(
        `Transferido a ${destino.nombre}. Actas por firmar: ${r.actaDevolucion} (devolución) y ${r.actaEntrega} (entrega).`,
      );
      this.abierta.set(false);
      this.destino.set(null);
      this.observaciones = '';
      this.hecho.emit();
    } catch (error) {
      const e = ErrorApi.desde(error);
      e.estado === 422 ? this.errores.set(e.errores) : avisos.error(e);
    } finally {
      this.guardando.set(false);
    }
  }
}

/**
 * Corregir una asignación mal registrada: la persona (por ejemplo, la que se cargó a un duplicado) o la fecha. Solo si
 * su acta no está firmada; el motivo queda en el historial.
 */
@Component({
  selector: 'nx-corregir-asignacion',
  imports: [
    FormsModule,
    HlmButtonImports,
    HlmDialogImports,
    HlmInputImports,
    HlmLabelImports,
    BuscarPersona,
  ],
  template: `
    <hlm-dialog [state]="abierta() ? 'open' : 'closed'" (closed)="cerrar()">
      <hlm-dialog-content
        *hlmDialogPortal="let ctx"
        class="max-h-[92vh] overflow-y-auto sm:max-w-lg"
      >
        <form class="space-y-4" (ngSubmit)="corregir()">
          <hlm-dialog-header>
            @if (sinPersona()) {
              <h3 hlmDialogTitle>¿Quién tiene {{ etiqueta() ?? 'este equipo' }}?</h3>
              <p hlmDialogDescription>
                Está asignado pero sin persona (vino así de la lista de Microsoft). Elige quién lo
                tiene a cargo: desde ahí ya se puede devolver o transferir.
              </p>
            } @else {
              <h3 hlmDialogTitle>Corregir la asignación</h3>
              <p hlmDialogDescription>
                Para cuando se registró mal (otra persona u otra fecha). No crea actas nuevas: si la
                de entrega está pendiente, se rehace con los datos corregidos. Con el acta firmada
                no se corrige: se transfiere.
              </p>
            }
          </hlm-dialog-header>

          <div class="space-y-1.5">
            <label hlmLabel for="corregirPersona">{{
              sinPersona() ? 'Persona a cargo' : 'Persona correcta'
            }}</label>
            @if (!sinPersona()) {
              <p class="text-xs text-muted-foreground">
                Ahora: {{ personaActual() ?? '—' }}. Déjala vacía si solo corriges la fecha.
              </p>
            }
            <nx-buscar-persona idEntrada="corregirPersona" [(elegida)]="persona" />
            @if (errores()['personaId']) {
              <p class="text-sm text-destructive">{{ errores()['personaId'] }}</p>
            }
          </div>
          <div class="space-y-1.5">
            <label hlmLabel for="corregirFecha">Fecha de asignación correcta</label>
            <input
              hlmInput
              id="corregirFecha"
              name="fecha"
              type="datetime-local"
              class="w-full"
              [(ngModel)]="fecha"
            />
            @if (errores()['fechaAsignacion']) {
              <p class="text-sm text-destructive">{{ errores()['fechaAsignacion'] }}</p>
            }
          </div>
          <div class="space-y-1.5">
            <label hlmLabel for="corregirMotivo">{{
              sinPersona() ? 'Nota (opcional)' : '¿Por qué se corrige?'
            }}</label>
            <textarea
              hlmInput
              id="corregirMotivo"
              name="motivo"
              rows="2"
              class="w-full"
              maxlength="500"
              placeholder="Ej.: se cargó al duplicado con el DNI errado"
              [(ngModel)]="motivo"
            ></textarea>
            @if (errores()['motivo']) {
              <p class="text-sm text-destructive">{{ errores()['motivo'] }}</p>
            }
          </div>
          @if (errores()['general']) {
            <p class="rounded-md bg-destructive/10 p-3 text-sm text-destructive">
              {{ errores()['general'] }}
            </p>
          }

          <hlm-dialog-footer>
            <button
              hlmBtn
              variant="outline"
              type="button"
              [disabled]="guardando()"
              (click)="cerrar()"
            >
              Cancelar
            </button>
            <button hlmBtn type="submit" [disabled]="guardando() || (sinPersona() && !persona())">
              {{ guardando() ? 'Guardando...' : sinPersona() ? 'Poner a cargo' : 'Corregir' }}
            </button>
          </hlm-dialog-footer>
        </form>
      </hlm-dialog-content>
    </hlm-dialog>
  `,
})
export class CorregirAsignacion {
  private readonly http = inject(ApiService);

  readonly abierta = model(false);
  readonly asignacionId = input.required<number>();
  readonly personaActual = input<string | null>(null);
  /** Está asignado sin persona: se pone quién lo tiene a cargo (con un motivo ya sugerido) */
  readonly sinPersona = input(false);
  readonly etiqueta = input<string | null>(null);
  readonly hecho = output<void>();

  readonly persona = signal<PersonaEncontrada | null>(null);
  readonly errores = signal<Record<string, string>>({});
  readonly guardando = signal(false);
  fecha = '';
  motivo = '';

  cerrar(): void {
    if (!this.guardando()) {
      this.abierta.set(false);
    }
  }

  async corregir(): Promise<void> {
    if (this.sinPersona() && !this.motivo.trim()) {
      this.motivo =
        'Estaba asignado sin persona (lista de Microsoft): se pone quién lo tiene a cargo.';
    }
    this.guardando.set(true);
    this.errores.set({});
    try {
      const { mensaje } = await this.http.patch<{ mensaje: string }>(
        `${API}/${this.asignacionId()}/corregir`,
        {
          personaId: this.persona()?.id ?? null,
          fechaAsignacion: this.fecha ? `${this.fecha}:00` : null,
          motivo: this.motivo,
        },
      );
      avisos.exito(mensaje);
      this.abierta.set(false);
      this.persona.set(null);
      this.fecha = '';
      this.motivo = '';
      this.hecho.emit();
    } catch (error) {
      const e = ErrorApi.desde(error);
      e.estado === 422 ? this.errores.set(e.errores) : avisos.error(e);
    } finally {
      this.guardando.set(false);
    }
  }
}
