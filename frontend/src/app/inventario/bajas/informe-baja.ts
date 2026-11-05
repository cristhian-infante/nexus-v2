import { DatePipe } from '@angular/common';
import { Component, effect, inject, input, signal, untracked } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { RouterLink } from '@angular/router';
import { HlmButtonImports } from '@spartan-ng/helm/button';
import { HlmDialogImports } from '@spartan-ng/helm/dialog';
import { HlmLabelImports } from '@spartan-ng/helm/label';
import { HlmTextareaImports } from '@spartan-ng/helm/textarea';
import { FirmaCanvas } from '../../actas/firma-canvas';
import { VisorDocumento } from '../../compartido/visor-documento';
import { ApiService, ErrorApi } from '../../nucleo/api.service';
import { avisos } from '../../nucleo/avisos';
import { CONFIGURACION } from '../../nucleo/configuracion';
import { DetalleInformeBaja, ESTADOS_INFORME_BAJA } from './bajas.modelo';

/**
 * Un informe técnico de baja: lo que dice el formato, su PDF y, para el gerente elegido, firmarlo o rechazarlo con
 * un motivo.
 */
@Component({
  selector: 'nx-informe-baja',
  imports: [DatePipe, FormsModule, RouterLink, FirmaCanvas, VisorDocumento, HlmButtonImports, HlmDialogImports, HlmLabelImports, HlmTextareaImports],
  template: `
    <div class="flex max-w-4xl flex-col gap-4">
      <a routerLink="/inventario/bajas" class="inline-flex w-fit items-center gap-1.5 text-sm text-muted-foreground hover:text-foreground max-md:hidden">
        <svg class="size-3.5" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="m12 19-7-7 7-7"/><path d="M19 12H5"/></svg>
        <span>Informes de baja</span>
      </a>

      @if (informe(); as i) {
        <div class="flex flex-col gap-3 md:flex-row md:items-start md:justify-between">
          <div>
            <p class="text-sm text-muted-foreground">Informe técnico de baja · OSFC-TI-FT-03</p>
            <h1 class="text-2xl font-bold tracking-tight">{{ i.codigo }}</h1>
            <p class="mt-1 flex flex-wrap items-center gap-2 text-sm">
              <span class="rounded px-1.5 py-0.5 text-xs font-medium" [class]="estados[i.estado].clase">{{ estados[i.estado].nombre }}</span>
              <span class="text-muted-foreground">Equipo</span>
              <a class="font-mono hover:underline" [routerLink]="['/inventario/equipos', i.etiqueta]">{{ i.etiqueta }}</a>
            </p>
          </div>
          <div class="flex flex-wrap gap-2">
            <button hlmBtn variant="outline" (click)="documentoAbierto.set({ url: urlPdf(), titulo: 'Informe de baja ' + i.codigo })">Ver PDF</button>
            @if (i.puedeFirmar) {
              <button hlmBtn variant="outline" (click)="abrir('rechazar')">Rechazar</button>
              <button hlmBtn (click)="abrir('firmar')">Firmar</button>
            }
          </div>
        </div>

        @if (i.puedeFirmar) {
          <p class="rounded-lg border border-amber-300 bg-amber-50 p-3 text-sm text-amber-900 dark:border-amber-800 dark:bg-amber-950/40 dark:text-amber-200">
            {{ i.tecnico }} dio de baja este equipo y te pide firmar el informe como gerente del área. Revísalo y fírmalo, o recházalo con un motivo.
          </p>
        }
        @if (i.estado === 'RECHAZADO') {
          <p class="rounded-lg border border-red-300 bg-red-50 p-3 text-sm text-red-900 dark:border-red-900 dark:bg-red-950/40 dark:text-red-200">
            Rechazado por {{ i.firmante }} el {{ i.rechazadoEn | date: 'dd/MM/yyyy HH:mm' }}: {{ i.motivoRechazo }}
          </p>
        }

        <section class="overflow-hidden rounded-xl border bg-card text-sm">
          <dl class="grid sm:grid-cols-2">
            @for (dato of datos(i); track dato[0]) {
              <div class="border-b px-4 py-2.5 sm:odd:border-r">
                <dt class="text-xs text-muted-foreground">{{ dato[0] }}</dt>
                <dd class="font-medium">{{ dato[1] || '—' }}</dd>
              </div>
            }
          </dl>
          @for (bloque of [['Relación solicitud', i.relacionSolicitud], ['Detalle de la revisión del equipo', i.detalleRevision], ['Concepto técnico', i.conceptoTecnico]]; track bloque[0]) {
            <div class="border-b px-4 py-3 last:border-b-0">
              <p class="text-xs font-semibold tracking-wide text-muted-foreground uppercase">{{ bloque[0] }}</p>
              <p class="mt-1 whitespace-pre-line">{{ bloque[1] }}</p>
            </div>
          }
        </section>

        <section class="grid gap-3 rounded-xl border bg-card p-4 text-sm sm:grid-cols-2">
          <div>
            <p class="text-xs text-muted-foreground">Técnico de TI</p>
            <p class="font-medium">{{ i.tecnico }}</p>
            <p class="text-xs text-muted-foreground">Firmó al crearlo, el {{ i.creadoEn | date: 'dd/MM/yyyy HH:mm' }}</p>
          </div>
          <div>
            <p class="text-xs text-muted-foreground">Gerente de área</p>
            <p class="font-medium">{{ i.firmante }} <span class="font-normal text-muted-foreground">{{ i.firmanteDocumento }}</span></p>
            <p class="text-xs text-muted-foreground">
              {{ i.estado === 'FIRMADO' ? 'Firmó el ' + (i.firmadoEn | date: 'dd/MM/yyyy HH:mm') : i.estado === 'RECHAZADO' ? 'Lo rechazó' : 'Pendiente de firma' }}
            </p>
            @if (i.observacionesFirmante) {
              <p class="mt-1">{{ i.observacionesFirmante }}</p>
            }
          </div>
        </section>
      } @else if (noEncontrado()) {
        <p class="py-12 text-center text-muted-foreground">El informe no existe o no puedes verlo.</p>
      } @else {
        <p class="py-12 text-center text-muted-foreground">Cargando...</p>
      }
    </div>

    <hlm-dialog [state]="dialogo() ? 'open' : 'closed'" (closed)="dialogo.set(null)">
      <hlm-dialog-content *hlmDialogPortal="let ctx" class="sm:max-w-lg">
        @if (dialogo() === 'firmar') {
          <form class="space-y-4" (ngSubmit)="firmar()">
            <hlm-dialog-header>
              <h3 hlmDialogTitle>Firmar el informe {{ informe()?.codigo }}</h3>
              <p hlmDialogDescription>Tu firma queda en el informe como gerente del área.</p>
            </hlm-dialog-header>
            <nx-firma-canvas (cambio)="firma.set($event)" [deshabilitado]="guardando()" />
            <div class="space-y-1.5">
              <label hlmLabel for="observacionesBaja">Observaciones (opcional)</label>
              <textarea hlmTextarea id="observacionesBaja" name="observaciones" rows="2" maxlength="1000" class="w-full" [(ngModel)]="observaciones"></textarea>
            </div>
            @if (errores()['firma'] || errores()['general']) {
              <p class="text-sm text-destructive">{{ errores()['firma'] ?? errores()['general'] }}</p>
            }
            <hlm-dialog-footer>
              <button hlmBtn type="button" variant="outline" (click)="dialogo.set(null)">Cancelar</button>
              <button hlmBtn type="submit" [disabled]="!firma() || guardando()">{{ guardando() ? 'Firmando...' : 'Firmar' }}</button>
            </hlm-dialog-footer>
          </form>
        } @else if (dialogo() === 'rechazar') {
          <form class="space-y-4" (ngSubmit)="rechazar()">
            <hlm-dialog-header>
              <h3 hlmDialogTitle>Rechazar el informe {{ informe()?.codigo }}</h3>
              <p hlmDialogDescription>TI recibe el motivo y puede hacer un informe nuevo.</p>
            </hlm-dialog-header>
            <div class="space-y-1.5">
              <label hlmLabel for="motivoBaja">Motivo</label>
              <textarea hlmTextarea id="motivoBaja" name="motivo" rows="3" maxlength="1000" class="w-full" [(ngModel)]="motivo"></textarea>
              @if (errores()['motivo']) { <p class="text-sm text-destructive">{{ errores()['motivo'] }}</p> }
            </div>
            <hlm-dialog-footer>
              <button hlmBtn type="button" variant="outline" (click)="dialogo.set(null)">Cancelar</button>
              <button hlmBtn type="submit" variant="destructive" [disabled]="guardando()">{{ guardando() ? 'Rechazando...' : 'Rechazar' }}</button>
            </hlm-dialog-footer>
          </form>
        }
      </hlm-dialog-content>
    </hlm-dialog>

    <nx-visor-documento [url]="documentoAbierto()?.url ?? null" [titulo]="documentoAbierto()?.titulo ?? null" (cerrar)="documentoAbierto.set(null)" />
  `,
})
export class InformeBaja {
  /** De la ruta /inventario/bajas/:id */
  readonly id = input.required<string>();

  private readonly http = inject(ApiService);
  private readonly apiUrl = inject(CONFIGURACION).apiUrl;

  protected readonly estados = ESTADOS_INFORME_BAJA;
  readonly informe = signal<DetalleInformeBaja | null>(null);
  readonly noEncontrado = signal(false);
  readonly documentoAbierto = signal<{ url: string; titulo?: string } | null>(null);
  readonly dialogo = signal<'firmar' | 'rechazar' | null>(null);
  readonly firma = signal<string | null>(null);
  readonly errores = signal<Record<string, string>>({});
  readonly guardando = signal(false);
  observaciones = '';
  motivo = '';

  constructor() {
    effect(() => {
      const id = this.id();
      untracked(() => this.cargar(id));
    });
  }

  private async cargar(id: string): Promise<void> {
    try {
      this.informe.set(await this.http.get<DetalleInformeBaja>(`/api/inventario/bajas/${id}`));
    } catch (error) {
      const errorApi = ErrorApi.desde(error);
      if (errorApi.estado === 404 || errorApi.estado === 403) {
        this.noEncontrado.set(true);
      } else {
        avisos.error(errorApi);
      }
    }
  }

  datos(i: DetalleInformeBaja): [string, string | null][] {
    return [
      ['Sucursal', i.sucursal],
      ['Fecha de informe', i.fechaInforme.split('-').reverse().join('/')],
      ['Tipo de equipo informático', i.tipo],
      ['Placa de inventario', i.etiqueta],
      ['Modelo', i.modelo],
      ['Serial', i.serie],
      ['Ubicación', i.ubicacion],
      ['Unidad funcional', i.unidadFuncional],
      ['Usuario', i.usuarioEquipo],
    ];
  }

  urlPdf(): string {
    return `${this.apiUrl}/api/inventario/bajas/${this.id()}/pdf`;
  }

  abrir(dialogo: 'firmar' | 'rechazar'): void {
    this.errores.set({});
    this.firma.set(null);
    this.observaciones = '';
    this.motivo = '';
    this.dialogo.set(dialogo);
  }

  async firmar(): Promise<void> {
    await this.enviar('firmar', { firma: this.firma(), observaciones: this.observaciones || null }, 'Informe firmado.');
  }

  async rechazar(): Promise<void> {
    await this.enviar('rechazar', { motivo: this.motivo }, 'Informe rechazado: TI recibió el motivo.');
  }

  private async enviar(accion: string, cuerpo: unknown, mensaje: string): Promise<void> {
    this.guardando.set(true);
    this.errores.set({});
    try {
      this.informe.set(await this.http.post<DetalleInformeBaja>(`/api/inventario/bajas/${this.id()}/${accion}`, cuerpo));
      this.dialogo.set(null);
      avisos.exito(mensaje);
    } catch (error) {
      const errorApi = ErrorApi.desde(error);
      errorApi.estado === 422 ? this.errores.set(errorApi.errores) : avisos.error(errorApi);
    } finally {
      this.guardando.set(false);
    }
  }
}
