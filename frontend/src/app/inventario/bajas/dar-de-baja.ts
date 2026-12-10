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
import { BorradorBaja, DetalleInformeBaja, ESTADOS_INFORME_BAJA, MOTIVOS_BAJA_SIN_FIRMA } from './bajas.modelo';
import { nombreApp } from '../../nucleo/marca';
import { SelectorBuscable } from '../../compartido/selector-buscable';

/**
 * Dar de baja un equipo con su informe técnico (formato OSFC-TI-FT-03): los datos vienen propuestos (sede, último
 * usuario) y se corrigen; se elige por su DNI al gerente del área que lo firmará, y le llega el aviso para firmarlo.
 * Con {@code informe} (uno rechazado) sirve para corregirlo y reenviarlo: mismo código, otra vez por firmar.
 */
@Component({
  selector: 'nx-dar-de-baja',
  imports: [SelectorBuscable, DatePipe, FormsModule, RouterLink, BuscarPersona, HlmButtonImports, HlmDialogImports, HlmInputImports, HlmLabelImports, HlmTextareaImports],
  template: `
    <hlm-dialog [state]="abierto() ? 'open' : 'closed'" (closed)="abierto.set(false)">
      <hlm-dialog-content *hlmDialogPortal="let ctx" class="max-h-[94vh] w-[calc(100vw-1.5rem)] overflow-y-auto sm:max-w-[min(80rem,calc(100vw-4rem))]">
        <form class="space-y-4" (ngSubmit)="guardar()">
          <hlm-dialog-header>
            @if (informe(); as i) {
              <h3 hlmDialogTitle>Corregir informe {{ i.codigo }}</h3>
              <p hlmDialogDescription>
                Corrige lo que observó {{ i.firmante }} y reenvíalo: vuelve a quedar por firmar con el mismo código. Puedes cambiar de gerente.
              </p>
              @if (i.motivoRechazo) {
                <p class="rounded-md bg-red-50 p-3 text-sm text-red-800 dark:bg-red-950/40 dark:text-red-300">
                  <span class="font-semibold">Motivo del rechazo:</span> {{ i.motivoRechazo }}
                </p>
              }
            } @else {
              <h3 hlmDialogTitle>Dar de baja {{ etiqueta() }}</h3>
              <p hlmDialogDescription>El equipo pasa a inactivo. Elige si la baja lleva el informe técnico firmado o solo su motivo.</p>
            }
          </hlm-dialog-header>

          @if (!informe()) {
            <div class="grid gap-2 sm:grid-cols-2" role="radiogroup" aria-label="Tipo de baja">
              <button
                type="button"
                role="radio"
                [attr.aria-checked]="conFirma()"
                class="rounded-lg border p-3 text-left transition"
                [class]="conFirma() ? 'border-primary bg-primary/5 ring-1 ring-primary' : 'hover:bg-muted/50'"
                (click)="conFirma.set(true)"
              >
                <span class="block text-sm font-semibold">Con informe técnico</span>
                <span class="block text-xs text-muted-foreground">Formato OSFC-TI-FT-03: se envía al gerente del área para que lo firme.</span>
              </button>
              <button
                type="button"
                role="radio"
                [attr.aria-checked]="!conFirma()"
                class="rounded-lg border p-3 text-left transition"
                [class]="!conFirma() ? 'border-primary bg-primary/5 ring-1 ring-primary' : 'hover:bg-muted/50'"
                (click)="conFirma.set(false)"
              >
                <span class="block text-sm font-semibold">Sin firma</span>
                <span class="block text-xs text-muted-foreground">Solo el motivo y el porqué. Nadie firma; queda registrada al instante.</span>
              </button>
            </div>
          }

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

            @if (!conFirma() && !informe()) {
              <div class="grid gap-3 sm:grid-cols-2">
                <div class="space-y-1.5">
                  <label hlmLabel for="bajaMotivo">Motivo</label>
                  <select id="bajaMotivo" name="motivo" class="h-9 w-full rounded-md border bg-background px-2 text-sm" [(ngModel)]="motivo">
                    <option value="">Elige el motivo...</option>
                    @for (m of motivos; track m) {
                      <option [value]="m">{{ m }}</option>
                    }
                  </select>
                  @if (error('relacionSolicitud')) { <p class="text-sm text-destructive">{{ error('relacionSolicitud') }}</p> }
                </div>
                <div class="space-y-1.5">
                  <label hlmLabel for="bajaFechaSinFirma">Fecha</label>
                  <input hlmInput id="bajaFechaSinFirma" name="fechaSinFirma" type="date" class="w-full" [(ngModel)]="fechaInforme" />
                  @if (error('fechaInforme')) { <p class="text-sm text-destructive">{{ error('fechaInforme') }}</p> }
                </div>
              </div>
              <div class="space-y-1.5">
                <label hlmLabel for="bajaPorque">¿Por qué se da de baja?</label>
                <textarea hlmTextarea id="bajaPorque" name="porque" rows="4" class="w-full" [(ngModel)]="detalleRevision"
                          placeholder="Ej.: se lo robaron en la planta; hay denuncia policial N° ..."></textarea>
                @if (error('detalleRevision')) { <p class="text-sm text-destructive">{{ error('detalleRevision') }}</p> }
              </div>
            } @else {
            <!-- A lo ancho: a la izquierda los datos del informe, a la derecha la revisión y la firma (todo a la vista, sin bajar) -->
            <div class="grid gap-4 lg:grid-cols-2 lg:items-start">
            <div class="space-y-3">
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
            </div>
            <div class="space-y-3">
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
            </div>
            </div>
            }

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
            @if (informe()) {
              <div class="space-y-1.5">
                <label hlmLabel for="bajaComentario">¿Qué corregiste o cómo se solucionó la observación?</label>
                <textarea hlmTextarea id="bajaComentario" name="comentario" rows="2" class="w-full" [(ngModel)]="comentario"
                          placeholder="Se completó el detalle de la revisión, se solucionó la observación..."></textarea>
                <p class="text-xs text-muted-foreground">Queda en el historial del informe y le llega al gerente con el aviso.</p>
                @if (error('comentario')) { <p class="text-sm text-destructive">{{ error('comentario') }}</p> }
              </div>
            }
            @if (error('general')) { <p class="text-sm text-destructive">{{ error('general') }}</p> }
          } @else {
            <p class="py-8 text-center text-sm text-muted-foreground">Cargando...</p>
          }

          <hlm-dialog-footer>
            <button hlmBtn type="button" variant="outline" (click)="abierto.set(false)">Cancelar</button>
            <button hlmBtn type="submit" [variant]="informe() ? 'default' : 'destructive'" [disabled]="guardando() || !borrador() || borrador()!.asignado">
              {{ guardando() ? 'Guardando...' : informe() ? 'Guardar y reenviar a firmar' : conFirma() ? 'Dar de baja y enviar a firmar' : 'Dar de baja' }}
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
  /** El informe rechazado que se corrige; sin él, se da de baja el equipo */
  readonly informe = input<DetalleInformeBaja | null>(null);
  /** Al terminar: el id del informe creado o corregido */
  readonly hecho = output<number>();

  protected readonly estadosInforme = ESTADOS_INFORME_BAJA;
  readonly borrador = signal<BorradorBaja | null>(null);
  readonly errores = signal<Record<string, string>>({});
  readonly guardando = signal(false);
  readonly firmante = signal<PersonaEncontrada | null>(null);
  /** Con informe técnico firmado por el gerente, o sin firma (solo el motivo) */
  readonly conFirma = signal(true);
  protected readonly motivos = MOTIVOS_BAJA_SIN_FIRMA;
  /** El motivo de una baja sin firma */
  motivo = '';

  sucursal = '';
  fechaInforme = '';
  ubicacion = '';
  unidadFuncional = '';
  usuarioEquipo = '';
  relacionSolicitud = '';
  detalleRevision = '';
  conceptoTecnico = '';
  /** Al corregir: qué se hizo con la observación */
  comentario = '';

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
    this.conFirma.set(true);
    this.motivo = '';
    const informe = this.informe();
    if (informe) {
      this.desdeInforme(informe);
      return;
    }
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

  /** Los datos del informe rechazado, para corregirlos (el gerente ya viene elegido) */
  private desdeInforme(i: DetalleInformeBaja): void {
    this.sucursal = i.sucursal ?? '';
    this.fechaInforme = i.fechaInforme;
    this.ubicacion = i.ubicacion ?? '';
    this.unidadFuncional = i.unidadFuncional ?? '';
    this.usuarioEquipo = i.usuarioEquipo ?? '';
    this.relacionSolicitud = i.relacionSolicitud;
    this.detalleRevision = i.detalleRevision;
    this.conceptoTecnico = i.conceptoTecnico ?? '';
    this.comentario = '';
    this.firmante.set({
      id: i.firmantePersonaId ?? 0,
      nombre: i.firmante ?? '',
      tipoDocumento: i.firmanteDocumento ? 'DNI' : null,
      numeroDocumento: i.firmanteDocumento,
      correo: null,
      empresa: null,
      sede: null,
      cargo: null,
    });
    this.borrador.set({
      etiqueta: i.etiqueta,
      estado: 'INACTIVO',
      tipo: i.tipo,
      modelo: i.modelo,
      serie: i.serie,
      fechaInforme: i.fechaInforme,
      sucursal: i.sucursal,
      ubicacion: i.ubicacion,
      unidadFuncional: i.unidadFuncional,
      usuarioEquipo: i.usuarioEquipo,
      relacionSolicitud: i.relacionSolicitud,
      asignado: false,
      anteriores: [],
    });
  }

  async guardar(): Promise<void> {
    this.guardando.set(true);
    this.errores.set({});
    const sinFirma = !this.conFirma() && !this.informe();
    const datos = sinFirma
      ? { conFirma: false, fechaInforme: this.fechaInforme || null, relacionSolicitud: this.motivo, detalleRevision: this.detalleRevision }
      : {
      fechaInforme: this.fechaInforme || null,
      sucursal: this.sucursal,
      ubicacion: this.ubicacion,
      unidadFuncional: this.unidadFuncional,
      usuarioEquipo: this.usuarioEquipo,
      relacionSolicitud: this.relacionSolicitud,
      detalleRevision: this.detalleRevision,
      conceptoTecnico: this.conceptoTecnico,
      firmantePersonaId: this.firmante()?.id ?? null,
      comentario: this.informe() ? this.comentario : null,
    };
    try {
      const informe = this.informe();
      let id: number;
      if (informe) {
        id = (await this.http.put<DetalleInformeBaja>(`/api/inventario/bajas/${informe.id}`, datos)).id;
        avisos.exito(`Informe ${informe.codigo} corregido. Se reenvió a ${this.firmante()?.nombre} para su firma.`);
      } else {
        id = (await this.http.post<{ id: number }>(`/api/inventario/bajas/equipos/${encodeURIComponent(this.etiqueta())}`, datos)).id;
        avisos.exito(
          sinFirma
            ? `Equipo ${this.etiqueta()} dado de baja (sin firma).`
            : `Equipo ${this.etiqueta()} dado de baja. El informe se envió a ${this.firmante()?.nombre} para su firma.`,
        );
      }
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
