import { DatePipe } from '@angular/common';
import { Component, effect, inject, input, model, output, signal, untracked } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { RouterLink } from '@angular/router';
import { HlmButtonImports } from '@spartan-ng/helm/button';
import { HlmDialogImports } from '@spartan-ng/helm/dialog';
import { HlmInputImports } from '@spartan-ng/helm/input';
import { HlmLabelImports } from '@spartan-ng/helm/label';
import { HlmTextareaImports } from '@spartan-ng/helm/textarea';
import { BuscarPersona, PersonaEncontrada } from '../../compartido/buscar-persona';
import { ApiService, ErrorApi } from '../../nucleo/api.service';
import { avisos } from '../../nucleo/avisos';
import { BorradorBaja, ESTADOS_INFORME_BAJA } from './bajas.modelo';
import { nombreApp } from '../../nucleo/marca';

/**
 * Dar de baja un equipo con su informe técnico (formato OSFC-TI-FT-03): los datos vienen propuestos (sede, último
 * usuario) y se corrigen; se elige por su DNI al gerente del área que lo firmará, y le llega el aviso para firmarlo.
 */
@Component({
  selector: 'nx-dar-de-baja',
  imports: [DatePipe, FormsModule, RouterLink, BuscarPersona, HlmButtonImports, HlmDialogImports, HlmInputImports, HlmLabelImports, HlmTextareaImports],
  template: `
    <hlm-dialog [state]="abierto() ? 'open' : 'closed'" (closed)="abierto.set(false)">
      <hlm-dialog-content *hlmDialogPortal="let ctx" class="max-h-[92vh] overflow-y-auto sm:max-w-3xl">
        <form class="space-y-4" (ngSubmit)="guardar()">
          <hlm-dialog-header>
            <h3 hlmDialogTitle>Dar de baja {{ etiqueta() }}</h3>
            <p hlmDialogDescription>
              Informe técnico de baja (OSFC-TI-FT-03). El equipo pasa a inactivo y el informe se envía al gerente del área para que lo firme.
            </p>
          </hlm-dialog-header>

          @if (borrador(); as b) {
            @if (b.asignado) {
              <p class="rounded-md bg-amber-50 p-3 text-sm text-amber-800 dark:bg-amber-950/40 dark:text-amber-300">
                El equipo está asignado: registra su devolución antes de darlo de baja.
              </p>
            }

            <div class="grid gap-x-4 gap-y-1 rounded-lg border bg-muted/30 p-3 text-sm sm:grid-cols-4">
              <div><span class="block text-xs text-muted-foreground">Tipo</span>{{ b.tipo ?? '—' }}</div>
              <div><span class="block text-xs text-muted-foreground">Modelo</span>{{ b.modelo ?? '—' }}</div>
              <div><span class="block text-xs text-muted-foreground">Serial</span>{{ b.serie ?? '—' }}</div>
              <div><span class="block text-xs text-muted-foreground">Placa de inventario</span><span class="font-mono">{{ b.etiqueta }}</span></div>
            </div>

            <div class="grid gap-3 sm:grid-cols-2">
              <div class="space-y-1.5">
                <label hlmLabel for="bajaSucursal">Sucursal</label>
                <input hlmInput id="bajaSucursal" name="sucursal" class="w-full" [(ngModel)]="sucursal" />
              </div>
              <div class="space-y-1.5">
                <label hlmLabel for="bajaFecha">Fecha de informe</label>
                <input hlmInput id="bajaFecha" name="fechaInforme" type="date" class="w-full" [(ngModel)]="fechaInforme" />
                @if (error('fechaInforme')) { <p class="text-sm text-destructive">{{ error('fechaInforme') }}</p> }
              </div>
              <div class="space-y-1.5">
                <label hlmLabel for="bajaUbicacion">Ubicación</label>
                <input hlmInput id="bajaUbicacion" name="ubicacion" class="w-full" [(ngModel)]="ubicacion" />
              </div>
              <div class="space-y-1.5">
                <label hlmLabel for="bajaUnidad">Unidad funcional</label>
                <input hlmInput id="bajaUnidad" name="unidadFuncional" class="w-full" [(ngModel)]="unidadFuncional" placeholder="ADMINISTRACION" />
              </div>
            </div>
            <div class="space-y-1.5">
              <label hlmLabel for="bajaUsuario">Usuario</label>
              <input hlmInput id="bajaUsuario" name="usuarioEquipo" class="w-full" [(ngModel)]="usuarioEquipo" />
            </div>
            <div class="space-y-1.5">
              <label hlmLabel for="bajaRelacion">Relación solicitud</label>
              <input hlmInput id="bajaRelacion" name="relacionSolicitud" class="w-full" [(ngModel)]="relacionSolicitud" />
              @if (error('relacionSolicitud')) { <p class="text-sm text-destructive">{{ error('relacionSolicitud') }}</p> }
            </div>
            <div class="space-y-1.5">
              <label hlmLabel for="bajaDetalle">Detalle de la revisión del equipo</label>
              <textarea hlmTextarea id="bajaDetalle" name="detalleRevision" rows="3" class="w-full" [(ngModel)]="detalleRevision"
                        placeholder="Estado actual del equipo y por qué se da de baja"></textarea>
              @if (error('detalleRevision')) { <p class="text-sm text-destructive">{{ error('detalleRevision') }}</p> }
            </div>
            <div class="space-y-1.5">
              <label hlmLabel for="bajaConcepto">Concepto técnico</label>
              <textarea hlmTextarea id="bajaConcepto" name="conceptoTecnico" rows="2" class="w-full" [(ngModel)]="conceptoTecnico"
                        placeholder="OBSOLESCENCIA, placa madre averiada..."></textarea>
              @if (error('conceptoTecnico')) { <p class="text-sm text-destructive">{{ error('conceptoTecnico') }}</p> }
            </div>

            <div class="space-y-1.5 rounded-lg border p-3">
              <span class="text-sm font-medium">Firma del gerente de área</span>
              <p class="text-xs text-muted-foreground">Escribe su DNI: le llegará el aviso para revisar y firmar el informe en {{ app }}.</p>
              <nx-buscar-persona [(elegida)]="firmante" idEntrada="bajaFirmante" />
              @if (error('firmantePersonaId')) { <p class="text-sm text-destructive">{{ error('firmantePersonaId') }}</p> }
            </div>

            @if (b.anteriores.length) {
              <div class="text-sm">
                <span class="text-muted-foreground">Informes anteriores de este equipo:</span>
                @for (anterior of b.anteriores; track anterior.id) {
                  <a class="ml-2 hover:underline" [routerLink]="['/inventario/bajas', anterior.id]">
                    {{ anterior.codigo }} ({{ estadosInforme[anterior.estado].nombre.toLowerCase() }}, {{ anterior.creadoEn | date: 'dd/MM/yyyy' }})
                  </a>
                }
              </div>
            }
            @if (error('general')) { <p class="text-sm text-destructive">{{ error('general') }}</p> }
          } @else {
            <p class="py-8 text-center text-sm text-muted-foreground">Cargando...</p>
          }

          <hlm-dialog-footer>
            <button hlmBtn type="button" variant="outline" (click)="abierto.set(false)">Cancelar</button>
            <button hlmBtn type="submit" variant="destructive" [disabled]="guardando() || !borrador() || borrador()!.asignado">
              {{ guardando() ? 'Enviando...' : 'Dar de baja y enviar a firmar' }}
            </button>
          </hlm-dialog-footer>
        </form>
      </hlm-dialog-content>
    </hlm-dialog>
  `,
})
export class DarDeBaja {
  /** El nombre del sistema (APP_NOMBRE) */
  protected readonly app = nombreApp();
  private readonly http = inject(ApiService);

  readonly abierto = model(false);
  readonly etiqueta = input.required<string>();
  /** Al terminar: el id del informe creado */
  readonly hecho = output<number>();

  protected readonly estadosInforme = ESTADOS_INFORME_BAJA;
  readonly borrador = signal<BorradorBaja | null>(null);
  readonly errores = signal<Record<string, string>>({});
  readonly guardando = signal(false);
  readonly firmante = signal<PersonaEncontrada | null>(null);

  sucursal = '';
  fechaInforme = '';
  ubicacion = '';
  unidadFuncional = '';
  usuarioEquipo = '';
  relacionSolicitud = '';
  detalleRevision = '';
  conceptoTecnico = '';

  constructor() {
    effect(() => {
      if (this.abierto()) {
        untracked(() => this.cargar());
      }
    });
  }

  error(campo: string): string | undefined {
    return this.errores()[campo];
  }

  private async cargar(): Promise<void> {
    this.borrador.set(null);
    this.errores.set({});
    this.firmante.set(null);
    try {
      const b = await this.http.get<BorradorBaja>(`/api/inventario/bajas/equipos/${encodeURIComponent(this.etiqueta())}/borrador`);
      this.sucursal = b.sucursal ?? '';
      this.fechaInforme = b.fechaInforme;
      this.ubicacion = b.ubicacion ?? '';
      this.unidadFuncional = b.unidadFuncional ?? '';
      this.usuarioEquipo = b.usuarioEquipo ?? '';
      this.relacionSolicitud = b.relacionSolicitud;
      this.detalleRevision = '';
      this.conceptoTecnico = '';
      this.borrador.set(b);
    } catch (error) {
      avisos.error(error);
      this.abierto.set(false);
    }
  }

  async guardar(): Promise<void> {
    this.guardando.set(true);
    this.errores.set({});
    try {
      const { id } = await this.http.post<{ id: number }>(`/api/inventario/bajas/equipos/${encodeURIComponent(this.etiqueta())}`, {
        fechaInforme: this.fechaInforme || null,
        sucursal: this.sucursal,
        ubicacion: this.ubicacion,
        unidadFuncional: this.unidadFuncional,
        usuarioEquipo: this.usuarioEquipo,
        relacionSolicitud: this.relacionSolicitud,
        detalleRevision: this.detalleRevision,
        conceptoTecnico: this.conceptoTecnico,
        firmantePersonaId: this.firmante()?.id ?? null,
      });
      avisos.exito(`Equipo ${this.etiqueta()} dado de baja. El informe se envió a ${this.firmante()?.nombre} para su firma.`);
      this.abierto.set(false);
      this.hecho.emit(id);
    } catch (error) {
      const errorApi = ErrorApi.desde(error);
      errorApi.estado === 422 ? this.errores.set(errorApi.errores) : avisos.error(errorApi);
    } finally {
      this.guardando.set(false);
    }
  }
}
