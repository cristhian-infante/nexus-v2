import { DatePipe } from '@angular/common';
import { Component, OnInit, inject, input, signal } from '@angular/core';
import { HlmButtonImports } from '@spartan-ng/helm/button';
import { HlmDialogImports } from '@spartan-ng/helm/dialog';
import { HlmLabelImports } from '@spartan-ng/helm/label';
import { HlmSwitchImports } from '@spartan-ng/helm/switch';
import { ApiService } from '../../nucleo/api.service';
import { avisos } from '../../nucleo/avisos';

/** Un ítem del checklist de configuraciones (el mismo del acta de entrega) */
interface ItemConfiguracion {
  clave: string;
  texto: string;
  marcado: boolean;
}

interface EstadoConfiguraciones {
  items: ItemConfiguracion[];
  fechaVerificacion: string | null;
  verificadoPor: string | null;
  /** El acta de entrega de donde sale (si lo último no lo marcó TI en la ficha) */
  acta: string | null;
}

/** Tarjeta "Configuraciones" de la ficha: el checklist de configuraciones del acta de entrega, al día, y su edición. */
@Component({
  selector: 'nx-configuraciones-equipo',
  imports: [DatePipe, HlmButtonImports, HlmDialogImports, HlmLabelImports, HlmSwitchImports],
  template: `
    <section class="rounded-xl border bg-card p-5 shadow-xs">
      <div class="mb-3 flex items-center justify-between gap-2">
        <div>
          <h2 class="font-semibold">Configuraciones</h2>
          @if (estado(); as actual) {
            <p class="text-xs text-muted-foreground">
              {{ marcados(actual) }} de {{ actual.items.length }} hechas · las del checklist del
              acta de entrega
            </p>
          }
        </div>
        @if (puedeEditar() && estado()) {
          <button hlmBtn size="icon-sm" variant="ghost" title="Editar" (click)="abrir()">
            <svg
              class="size-4"
              viewBox="0 0 24 24"
              fill="none"
              stroke="currentColor"
              stroke-width="2"
              stroke-linecap="round"
              stroke-linejoin="round"
              aria-hidden="true"
            >
              <path
                d="M21.17 6.81a1 1 0 0 0-3.99-3.99L3.84 16.17a2 2 0 0 0-.5.83l-1.32 4.35a.5.5 0 0 0 .62.62l4.35-1.32a2 2 0 0 0 .83-.5z"
              />
              <path d="m15 5 4 4" /></svg
            ><span class="sr-only">Editar</span>
          </button>
        }
      </div>

      @if (estado(); as actual) {
        <ul class="grid gap-x-4 gap-y-1.5 sm:grid-cols-2">
          @for (item of actual.items; track item.clave) {
            <li
              class="flex items-start gap-2 text-sm"
              [class.text-muted-foreground]="!item.marcado"
            >
              <span
                class="mt-0.5 grid size-4 shrink-0 place-items-center rounded-full text-[10px] font-bold"
                [class]="
                  item.marcado
                    ? 'bg-emerald-500/15 text-emerald-700 dark:text-emerald-400'
                    : 'bg-muted text-muted-foreground'
                "
                aria-hidden="true"
                >{{ item.marcado ? '✓' : '–' }}</span
              >
              <span
                >{{ item.texto
                }}<span class="sr-only">: {{ item.marcado ? 'hecho' : 'pendiente' }}</span></span
              >
            </li>
          }
        </ul>
        <p class="mt-3 text-xs text-muted-foreground">
          @if (actual.fechaVerificacion) {
            {{ actual.acta ? 'Del acta ' + actual.acta + ',' : 'Verificado' }} el
            {{ actual.fechaVerificacion | date: 'dd/MM/yyyy' }} por
            {{ actual.verificadoPor ?? '—' }}
          } @else {
            Sin verificar
          }
        </p>
      } @else {
        <div class="h-20 animate-pulse rounded-md bg-muted"></div>
      }
    </section>

    <hlm-dialog [state]="editando() ? 'open' : 'closed'" (closed)="editando.set(false)">
      <hlm-dialog-content
        *hlmDialogPortal="let ctx"
        class="max-h-[92vh] overflow-y-auto sm:max-w-lg"
      >
        <hlm-dialog-header>
          <h3 hlmDialogTitle>Configuraciones de {{ etiqueta() }}</h3>
          <p hlmDialogDescription>
            Marca lo que está configurado en el equipo. Son las mismas del checklist del acta de
            entrega.
          </p>
        </hlm-dialog-header>

        <div class="grid gap-2.5 py-2">
          @for (item of estado()?.items ?? []; track item.clave) {
            <div class="flex items-center justify-between gap-3">
              <label hlmLabel [for]="'conf-' + item.clave" class="cursor-pointer font-normal">{{
                item.texto
              }}</label>
              <hlm-switch
                [inputId]="'conf-' + item.clave"
                [checked]="!!borrador()[item.clave]"
                (checkedChange)="marcar(item.clave, $event)"
              />
            </div>
          }
        </div>

        <hlm-dialog-footer>
          <button hlmBtn type="button" variant="outline" (click)="editando.set(false)">
            Cancelar
          </button>
          <button hlmBtn type="button" [disabled]="guardando()" (click)="guardar()">
            {{ guardando() ? 'Guardando...' : 'Guardar cambios' }}
          </button>
        </hlm-dialog-footer>
      </hlm-dialog-content>
    </hlm-dialog>
  `,
})
export class ConfiguracionesEquipo implements OnInit {
  private readonly http = inject(ApiService);

  readonly etiqueta = input.required<string>();
  readonly puedeEditar = input(false);

  readonly estado = signal<EstadoConfiguraciones | null>(null);
  readonly borrador = signal<Record<string, boolean>>({});
  readonly editando = signal(false);
  readonly guardando = signal(false);

  async ngOnInit(): Promise<void> {
    try {
      this.estado.set(await this.http.get<EstadoConfiguraciones>(this.ruta()));
    } catch (error) {
      avisos.error(error);
    }
  }

  abrir(): void {
    this.borrador.set(
      Object.fromEntries(this.estado()!.items.map((item) => [item.clave, item.marcado])),
    );
    this.editando.set(true);
  }

  protected marcados(estado: EstadoConfiguraciones): number {
    return estado.items.filter((item) => item.marcado).length;
  }

  marcar(clave: string, valor: boolean): void {
    this.borrador.update((borrador) => ({ ...borrador, [clave]: valor }));
  }

  async guardar(): Promise<void> {
    this.guardando.set(true);
    try {
      this.estado.set(await this.http.put<EstadoConfiguraciones>(this.ruta(), this.borrador()));
      this.editando.set(false);
      avisos.exito('Configuración guardada.');
    } catch (error) {
      avisos.error(error);
    } finally {
      this.guardando.set(false);
    }
  }

  private ruta(): string {
    return `/api/inventario/equipos/${encodeURIComponent(this.etiqueta())}/configuraciones`;
  }
}
