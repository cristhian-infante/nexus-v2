import { DatePipe } from '@angular/common';
import { Component, effect, inject, input, signal, untracked } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { RouterLink } from '@angular/router';
import { Ver } from '../../compartido/vista-rapida/ver.directive';
import { NgIcon, provideIcons } from '@ng-icons/core';
import { lucideFileX, lucidePrinter, lucideSignature, lucideX } from '@ng-icons/lucide';
import { HlmButtonImports } from '@spartan-ng/helm/button';
import { HlmDialogImports } from '@spartan-ng/helm/dialog';
import { HlmLabelImports } from '@spartan-ng/helm/label';
import { HlmTextareaImports } from '@spartan-ng/helm/textarea';
import { FirmaCanvas } from '../../actas/firma-canvas';
import { VisorDocumento } from '../../compartido/visor-documento';
import { ApiService, ErrorApi } from '../../nucleo/api.service';
import { avisos } from '../../nucleo/avisos';
import { CONFIGURACION } from '../../nucleo/configuracion';
import { SesionService } from '../../nucleo/sesion.service';
import { DarDeBaja } from './dar-de-baja';
import { ACCIONES_INFORME_BAJA, DetalleInformeBaja, ESTADOS_INFORME_BAJA } from './bajas.modelo';

/**
 * Un informe técnico de baja (OSFC-TI-FT-03), con el mismo diseño que el informe de mantenimiento: cabecera con el
 * Nº y el estado, lo que dice el formato, las firmas y, para el gerente elegido, firmarlo o rechazarlo con un motivo.
 */
@Component({
  selector: 'nx-informe-baja',
  imports: [DatePipe, FormsModule, RouterLink, Ver, NgIcon, FirmaCanvas, VisorDocumento, DarDeBaja, HlmButtonImports, HlmDialogImports, HlmLabelImports, HlmTextareaImports],
  providers: [provideIcons({ lucideFileX, lucidePrinter, lucideSignature, lucideX })],
  template: `
    @if (noEncontrado()) {
      <div class="rounded-xl border bg-card p-10 text-center shadow-xs">
        <p class="font-semibold">El informe no existe o no puedes verlo.</p>
        <a hlmBtn variant="outline" class="mt-4" routerLink="/inventario/bajas">Ir a informes de baja</a>
      </div>
    } @else if (informe(); as i) {
      @if (!enModal()) {
      <a routerLink="/inventario/bajas" class="mb-4 inline-flex w-fit items-center gap-1.5 text-sm text-muted-foreground hover:text-foreground max-md:hidden">
        <svg class="size-3.5" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="m12 19-7-7 7-7"/><path d="M19 12H5"/></svg>
        <span>Informes de baja</span>
      </a>
      }

      <div class="flex flex-col gap-6">
        <!-- Cabecera -->
        <div class="rounded-2xl border bg-card p-5 shadow-xs md:p-6">
          <div class="flex flex-col gap-4 md:flex-row md:items-start md:justify-between">
            <div class="flex min-w-0 items-start gap-4">
              <span class="grid size-14 shrink-0 place-items-center rounded-2xl bg-red-500/10 text-red-600 dark:text-red-400"><ng-icon name="lucideFileX" size="26" /></span>
              <div class="min-w-0">
                <p class="text-xs font-semibold tracking-wider text-primary uppercase">Informe técnico de baja · OSFC-TI-FT-03</p>
                <div class="flex flex-wrap items-center gap-2.5">
                  <h1 class="font-mono text-xl font-bold tracking-tight md:text-2xl">{{ i.codigo }}</h1>
                  <span class="rounded-full px-2.5 py-0.5 text-xs font-semibold" [class]="estados[i.estado].clase">{{ estados[i.estado].nombre }}</span>
                </div>
                <p class="mt-0.5 text-sm text-muted-foreground">{{ i.relacionSolicitud }}</p>
              </div>
            </div>
            <div class="flex flex-wrap gap-2">
              @if (i.estado !== 'REGISTRADO') {
                <button hlmBtn variant="outline" type="button" (click)="documentoAbierto.set({ url: urlPdf(), titulo: 'Informe de baja ' + i.codigo })">
                  <ng-icon name="lucidePrinter" />Ver PDF
                </button>
              }
              @if (i.puedeFirmar) {
                <button hlmBtn variant="outline" class="border-red-200 text-red-600 hover:bg-red-50 hover:text-red-700 dark:border-red-900 dark:hover:bg-red-950" (click)="abrir('rechazar')">
                  <ng-icon name="lucideX" />Rechazar
                </button>
                <button hlmBtn class="bg-emerald-600 text-white hover:bg-emerald-700" (click)="abrir('firmar')"><ng-icon name="lucideSignature" />Firmar</button>
              }
            </div>
          </div>

          <dl class="mt-6 grid gap-4 text-sm sm:grid-cols-2 lg:grid-cols-4">
            <div>
              <dt class="text-xs text-muted-foreground">Equipo</dt>
              <dd>
                @if (sesion.puede('inventario.equipos.ver-detalle')) {
                  <a class="font-mono font-semibold hover:text-primary hover:underline" nxVer="equipo" [nxVerId]="i.etiqueta">{{ i.etiqueta }}</a>
                } @else {
                  <span class="font-mono font-semibold">{{ i.etiqueta }}</span>
                }
              </dd>
              <dd class="text-xs text-muted-foreground">{{ unir([i.tipo, i.modelo]) }}</dd>
              @if (i.serie) {
                <dd class="font-mono text-xs text-muted-foreground">SN: {{ i.serie }}</dd>
              }
            </div>
            <div>
              <dt class="text-xs text-muted-foreground">Ubicación</dt>
              <dd class="font-medium">{{ i.sucursal ?? '—' }}</dd>
              <dd class="text-xs text-muted-foreground">{{ unir([i.ubicacion !== i.sucursal ? i.ubicacion : null, i.unidadFuncional]) }}</dd>
            </div>
            <div>
              <dt class="text-xs text-muted-foreground">Usuario</dt>
              <dd class="font-medium">{{ i.usuarioEquipo ?? '—' }}</dd>
            </div>
            <div>
              <dt class="text-xs text-muted-foreground">Fechas</dt>
              <dd>Informe: {{ i.fechaInforme | date: 'dd/MM/yyyy' }}</dd>
              <dd class="text-xs text-muted-foreground">{{ i.estado === 'REGISTRADO' ? 'Registrada' : 'Enviado' }} el {{ i.creadoEn | date: 'dd/MM/yyyy HH:mm' }}</dd>
              @if (i.firmadoEn) {
                <dd class="text-xs text-muted-foreground">Firmado el {{ i.firmadoEn | date: 'dd/MM/yyyy HH:mm' }}</dd>
              }
            </div>
          </dl>
        </div>

        @if (i.estado === 'RECHAZADO' && i.motivoRechazo) {
          <div class="rounded-xl border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-800 dark:border-red-900 dark:bg-red-950/40 dark:text-red-300">
            <p class="font-semibold">{{ i.firmante }} rechazó el informe</p>
            <p class="mt-0.5 whitespace-pre-line">{{ i.motivoRechazo }}</p>
            @if (sesion.puede('inventario.equipos.dar-baja')) {
              <div class="mt-3 flex flex-wrap items-center gap-2">
                <button hlmBtn type="button" size="sm" (click)="corrigiendo.set(true)">Corregir y reenviar</button>
                <span class="text-xs">Corrige lo observado y vuelve a enviarlo a firmar con el mismo código.</span>
              </div>
              <nx-dar-de-baja [etiqueta]="i.etiqueta" [informe]="i" [(abierto)]="corrigiendo" (hecho)="recargar()" />
            }
          </div>
        }
        @if (i.puedeFirmar) {
          <div class="rounded-xl border border-amber-300 bg-amber-50 px-4 py-3 text-sm text-amber-900 dark:border-amber-800 dark:bg-amber-950/40 dark:text-amber-200">
            <strong>{{ i.tecnico }} dio de baja este equipo y te pide firmar el informe como gerente del área.</strong>
            Si estás conforme, fírmalo; si algo no está bien, recházalo indicando el motivo.
          </div>
        }

        <div class="grid gap-6 lg:grid-cols-3">
          <div class="space-y-6 lg:col-span-2">
            <section class="space-y-4 rounded-xl border bg-card p-5 shadow-xs">
              <h2 class="font-semibold">Informe</h2>
              @for (bloque of bloques(i); track bloque[0]) {
                <div>
                  <p class="text-xs font-medium text-muted-foreground">{{ bloque[0] }}</p>
                  <p class="mt-1 text-sm whitespace-pre-line">{{ bloque[1] }}</p>
                </div>
              }
            </section>
          </div>

          <div class="space-y-6">
            <!-- Firmas (una baja sin firma no las tiene) -->
            @if (i.estado !== 'REGISTRADO') {
            <section class="overflow-hidden rounded-xl border bg-card shadow-xs">
              <div class="flex items-center border-b bg-muted/30 px-4 py-2.5">
                <h2 class="text-sm font-semibold">Firmas</h2>
              </div>
              <div class="space-y-2 p-4">
                <div class="rounded-md border p-2">
                  <!-- Fondo blanco siempre: la firma es tinta negra -->
                  <div class="flex h-24 items-center justify-center rounded bg-white p-2">
                    @if (i.firmaTecnico) {
                      <img [src]="urlFirma('tecnico')" alt="Firma del técnico" class="h-20 w-full object-contain" />
                    } @else {
                      <span class="text-xs text-neutral-500">Sin firma registrada</span>
                    }
                  </div>
                  <div class="mt-2 border-t pt-2">
                    <p class="truncate text-xs font-semibold">{{ i.tecnico ?? '—' }}</p>
                    <p class="text-[11px] text-muted-foreground">Técnico de TI · {{ i.creadoEn | date: 'dd/MM/yyyy HH:mm' }}</p>
                  </div>
                </div>
                <div class="rounded-md border p-2">
                  <div class="flex h-24 items-center justify-center rounded bg-white p-2">
                    @if (i.firmaGerente) {
                      <img [src]="urlFirma('gerente')" alt="Firma del gerente de área" class="h-20 w-full object-contain" />
                    } @else {
                      <span class="text-xs text-neutral-500">{{ i.estado === 'RECHAZADO' ? 'Rechazado' : 'Pendiente de firma' }}</span>
                    }
                  </div>
                  <div class="mt-2 border-t pt-2">
                    <p class="truncate text-xs font-semibold">{{ i.firmante }}</p>
                    <p class="text-[11px] text-muted-foreground">
                      Gerente de área{{ i.firmanteDocumento ? ' · DNI ' + i.firmanteDocumento : '' }}{{ i.firmadoEn ? ' · ' + (i.firmadoEn | date: 'dd/MM/yyyy HH:mm') : '' }}
                    </p>
                  </div>
                </div>
                @if (i.observacionesFirmante) {
                  <p class="rounded-md bg-muted/40 p-2 text-xs"><span class="font-medium">Observaciones:</span> {{ i.observacionesFirmante }}</p>
                }
                @if (i.hash) {
                  <p class="font-mono text-[10px] break-all text-muted-foreground">SHA-256: {{ i.hash }}</p>
                }
              </div>
            </section>
            }

            <!-- Historial: por qué se rechazó y cómo se solucionó -->
            @if (i.historial.length) {
              <section class="overflow-hidden rounded-xl border bg-card shadow-xs">
                <div class="border-b px-4 py-3">
                  <h2 class="text-sm font-semibold">Historial</h2>
                </div>
                <ol class="space-y-4 p-4">
                  @for (paso of i.historial; track $index) {
                    <li class="flex gap-3 text-sm">
                      <span class="mt-1.5 size-2.5 shrink-0 rounded-full" [class]="acciones[paso.accion].punto"></span>
                      <div class="min-w-0">
                        <p><span class="font-medium">{{ paso.nombre ?? 'Alguien' }}</span> {{ acciones[paso.accion].nombre }}</p>
                        <p class="text-xs text-muted-foreground">{{ paso.fecha | date: 'dd/MM/yyyy HH:mm' }}</p>
                        @if (paso.comentario) {
                          <p class="mt-1 rounded-md bg-muted/40 p-2 text-xs whitespace-pre-line">{{ paso.comentario }}</p>
                        }
                      </div>
                    </li>
                  }
                </ol>
              </section>
            }
          </div>
        </div>
      </div>
    } @else {
      <div class="space-y-4" aria-busy="true">
        <div class="h-40 animate-pulse rounded-2xl border bg-muted/40"></div>
        <div class="h-64 animate-pulse rounded-xl border bg-muted/40"></div>
      </div>
    }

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
              <button hlmBtn type="submit" class="bg-emerald-600 text-white hover:bg-emerald-700" [disabled]="!firma() || guardando()">
                {{ guardando() ? 'Firmando...' : 'Firmar' }}
              </button>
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
  /** Abierto en una ventana (desde la ficha del equipo): sin el enlace de volver */
  readonly enModal = input(false);

  private readonly http = inject(ApiService);
  protected readonly sesion = inject(SesionService);
  private readonly apiUrl = inject(CONFIGURACION).apiUrl;

  protected readonly estados = ESTADOS_INFORME_BAJA;
  protected readonly acciones = ACCIONES_INFORME_BAJA;
  readonly informe = signal<DetalleInformeBaja | null>(null);
  readonly noEncontrado = signal(false);
  readonly documentoAbierto = signal<{ url: string; titulo?: string } | null>(null);
  readonly dialogo = signal<'firmar' | 'rechazar' | null>(null);
  /** Corrigiendo el informe rechazado para reenviarlo */
  readonly corrigiendo = signal(false);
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

  bloques(i: DetalleInformeBaja): [string, string][] {
    if (i.estado === 'REGISTRADO') {
      return [
        ['Motivo', i.relacionSolicitud],
        ['Por qué se dio de baja', i.detalleRevision],
      ];
    }
    return [
      ['Relación solicitud', i.relacionSolicitud],
      ['Detalle de la revisión del equipo informático', i.detalleRevision],
      ['Concepto técnico', i.conceptoTecnico ?? '—'],
    ];
  }

  unir(partes: (string | null | undefined)[]): string {
    return partes.filter((p) => !!p).join(' · ');
  }

  urlPdf(): string {
    return `${this.apiUrl}/api/inventario/bajas/${this.id()}/pdf`;
  }

  urlFirma(quien: 'tecnico' | 'gerente'): string {
    return `${this.apiUrl}/api/inventario/bajas/${this.id()}/firmas/${quien}/imagen?v=${encodeURIComponent(this.informe()?.firmadoEn ?? '')}`;
  }

  recargar(): void {
    this.cargar(this.id());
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
