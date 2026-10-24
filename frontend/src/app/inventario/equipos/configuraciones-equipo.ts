import { DatePipe } from '@angular/common';
import { Component, OnInit, inject, input, signal } from '@angular/core';
import { HlmButtonImports } from '@spartan-ng/helm/button';
import { HlmDialogImports } from '@spartan-ng/helm/dialog';
import { HlmLabelImports } from '@spartan-ng/helm/label';
import { HlmSwitchImports } from '@spartan-ng/helm/switch';
import { ApiService } from '../../nucleo/api.service';
import { avisos } from '../../nucleo/avisos';

type Clave = 'bloqueoUsb' | 'controlesBasc' | 'onedrive' | 'siga' | 'discoX' | 'bartender';
type Checklist = Record<Clave, boolean>;

interface EstadoConfiguraciones {
  checklist: Checklist;
  fechaVerificacion: string | null;
  verificadoPor: string | null;
}

const VERIFICACIONES: { clave: Clave; nombre: string }[] = [
  { clave: 'bloqueoUsb', nombre: 'Bloqueo USB' },
  { clave: 'controlesBasc', nombre: 'Controles BASC' },
  { clave: 'onedrive', nombre: 'OneDrive' },
  { clave: 'siga', nombre: 'SIGA' },
  { clave: 'discoX', nombre: 'Disco X' },
  { clave: 'bartender', nombre: 'Bartender' },
];

/** Tarjeta "Configuraciones" de la ficha: el checklist de seguridad del equipo y su edición (como v1). */
@Component({
  selector: 'nx-configuraciones-equipo',
  imports: [DatePipe, HlmButtonImports, HlmDialogImports, HlmLabelImports, HlmSwitchImports],
  template: `
    <section class="rounded-xl border bg-card p-5 shadow-xs">
      <div class="mb-3 flex items-center justify-between gap-2">
        <h2 class="font-semibold">Configuraciones</h2>
        @if (puedeEditar() && estado()) {
          <button hlmBtn size="icon-sm" variant="ghost" title="Editar" (click)="abrir()"><svg class="size-4" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M21.17 6.81a1 1 0 0 0-3.99-3.99L3.84 16.17a2 2 0 0 0-.5.83l-1.32 4.35a.5.5 0 0 0 .62.62l4.35-1.32a2 2 0 0 0 .83-.5z"/><path d="m15 5 4 4"/></svg><span><span class="sr-only">Editar</span></span></button>
        }
      </div>

      @if (estado(); as actual) {
        <div class="grid grid-cols-2 gap-2 sm:grid-cols-3">
          @for (v of verificaciones; track v.clave) {
            <div class="flex items-center justify-between gap-2 rounded-md border px-2 py-1.5">
              <span class="text-xs text-muted-foreground">{{ v.nombre }}</span>
              <span class="text-xs font-semibold" [class]="actual.checklist[v.clave] ? 'text-emerald-600 dark:text-emerald-400' : 'text-muted-foreground'">
                {{ actual.checklist[v.clave] ? 'Sí' : 'No' }}
              </span>
            </div>
          }
        </div>
        <p class="mt-3 text-xs text-muted-foreground">
          @if (actual.fechaVerificacion) {
            Verificado el {{ actual.fechaVerificacion | date: 'dd/MM/yyyy' }} por {{ actual.verificadoPor ?? '—' }}
          } @else {
            Sin verificar
          }
        </p>
      } @else {
        <div class="h-20 animate-pulse rounded-md bg-muted"></div>
      }
    </section>

    <hlm-dialog [state]="editando() ? 'open' : 'closed'" (closed)="editando.set(false)">
      <hlm-dialog-content *hlmDialogPortal="let ctx" class="sm:max-w-md">
        <hlm-dialog-header>
          <h3 hlmDialogTitle>Configuraciones de {{ etiqueta() }}</h3>
          <p hlmDialogDescription>Marca lo que está configurado en el equipo.</p>
        </hlm-dialog-header>

        <div class="grid gap-3 py-2">
          @for (v of verificaciones; track v.clave) {
            <div class="flex items-center justify-between">
              <label hlmLabel [for]="'conf-' + v.clave" class="cursor-pointer">{{ v.nombre }}</label>
              <hlm-switch [inputId]="'conf-' + v.clave" [checked]="borrador()[v.clave]" (checkedChange)="marcar(v.clave, $event)" />
            </div>
          }
        </div>

        <hlm-dialog-footer>
          <button hlmBtn type="button" variant="outline" (click)="editando.set(false)">Cancelar</button>
          <button hlmBtn type="button" [disabled]="guardando()" (click)="guardar()">{{ guardando() ? 'Guardando...' : 'Guardar cambios' }}</button>
        </hlm-dialog-footer>
      </hlm-dialog-content>
    </hlm-dialog>
  `,
})
export class ConfiguracionesEquipo implements OnInit {
  private readonly http = inject(ApiService);

  readonly etiqueta = input.required<string>();
  readonly puedeEditar = input(false);

  protected readonly verificaciones = VERIFICACIONES;
  readonly estado = signal<EstadoConfiguraciones | null>(null);
  readonly borrador = signal<Checklist>({ bloqueoUsb: false, controlesBasc: false, onedrive: false, siga: false, discoX: false, bartender: false });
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
    this.borrador.set({ ...this.estado()!.checklist });
    this.editando.set(true);
  }

  marcar(clave: Clave, valor: boolean): void {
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
