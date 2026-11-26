import { DatePipe } from '@angular/common';
import { Component, computed, effect, inject, input, output, signal } from '@angular/core';
import { HlmBadgeImports } from '@spartan-ng/helm/badge';
import { HlmButtonImports } from '@spartan-ng/helm/button';
import { HlmDialogImports } from '@spartan-ng/helm/dialog';
import { HlmInputImports } from '@spartan-ng/helm/input';
import { ApiService, ErrorApi } from '../nucleo/api.service';
import { avisos } from '../nucleo/avisos';
import { SesionService } from '../nucleo/sesion.service';
import { API_LICENCIAS, EquipoDeLicencia, FilaLicencia, VIGENCIAS, etiquetaTipoLicencia, textoCosto, textoVencimiento } from './software.modelo';
import { VisorDocumento } from '../compartido/visor-documento';

/**
 * Detalle de una licencia: sus datos y los equipos que ocupan sus puestos, con buscador de
 * candidatos (equipos con el software instalado) para asignarla a mano y botón para liberar.
 */
@Component({
  selector: 'nx-licencia-detalle',
  imports: [VisorDocumento, DatePipe, HlmBadgeImports, HlmButtonImports, HlmDialogImports, HlmInputImports],
  template: `
    <hlm-dialog [state]="licencia() ? 'open' : 'closed'" (closed)="cerrado.emit()">
      <hlm-dialog-content *hlmDialogPortal="let ctx" class="max-h-[94vh] w-[calc(100vw-1.5rem)] overflow-y-auto sm:max-w-[min(80rem,calc(100vw-4rem))]">
        @if (licencia(); as l) {
          <hlm-dialog-header>
            <h3 hlmDialogTitle>{{ l.software }}</h3>
            <p hlmDialogDescription>
              {{ tipoLicencia(l.tipoLicencia) }} ·
              <span class="rounded-md px-1.5 py-0.5 text-xs font-medium" [class]="vigencias[l.vigencia].clase">{{ vigencias[l.vigencia].etiqueta }}</span>
              · {{ l.estado ? 'Activa' : 'Inactiva' }}
            </p>
          </hlm-dialog-header>

          <!-- A lo ancho: a la izquierda los puestos y los datos, a la derecha los equipos que la usan (todo a la vista, sin bajar) -->
          <div class="grid gap-6 lg:grid-cols-2 lg:items-start">
          <div class="space-y-4">
          <!-- Ocupación de puestos: barra con la cifra al lado (nunca solo color) -->
          <div class="rounded-xl bg-muted/50 p-4">
            <div class="mb-2 flex items-baseline justify-between gap-2 text-sm">
              <span class="font-medium">Puestos en uso</span>
              <span class="tabular-nums"><span class="text-lg font-bold">{{ usados() }}</span><span class="text-muted-foreground"> de {{ l.cantidadPuestos }}</span></span>
            </div>
            <div class="h-2.5 overflow-hidden rounded-full bg-background" role="meter" [attr.aria-valuenow]="usados()" aria-valuemin="0" [attr.aria-valuemax]="l.cantidadPuestos" aria-label="Puestos en uso">
              <div class="h-full rounded-full transition-all" [class]="ocupacionClase()" [style.width.%]="ocupacion()"></div>
            </div>
            <p class="mt-1.5 text-xs text-muted-foreground">
              {{ libres() === 0 ? 'No quedan puestos libres.' : libres() === 1 ? 'Queda 1 puesto libre.' : 'Quedan ' + libres() + ' puestos libres.' }}
            </p>
          </div>

          <dl class="grid grid-cols-2 gap-x-4 gap-y-2 text-sm sm:grid-cols-3">
            <div><dt class="text-xs text-muted-foreground">Proveedor</dt><dd>{{ l.proveedor ?? '—' }}</dd></div>
            <div>
              <dt class="text-xs text-muted-foreground">N° factura / orden</dt>
              <dd>
                @if (l.documentoUrl) {
                  <button type="button" class="text-primary hover:underline" title="Factura u orden de compra" (click)="documentoAbierto.set({ url: l.documentoUrl, titulo: l.numeroDocumento ?? undefined })">{{ l.numeroDocumento ?? 'Ver documento' }}</button>
                } @else {
                  {{ l.numeroDocumento ?? '—' }}
                }
              </dd>
            </div>
            <div><dt class="text-xs text-muted-foreground">Costo</dt><dd>{{ costo(l) ?? '—' }}</dd></div>
            <div><dt class="text-xs text-muted-foreground">Adquisición</dt><dd>{{ l.fechaAdquisicion ? (l.fechaAdquisicion | date: 'dd/MM/yyyy') : '—' }}</dd></div>
            <div><dt class="text-xs text-muted-foreground">Inicio</dt><dd>{{ l.fechaInicio ? (l.fechaInicio | date: 'dd/MM/yyyy') : '—' }}</dd></div>
            <div>
              <dt class="text-xs text-muted-foreground">Vencimiento</dt>
              <dd>{{ l.fechaVencimiento ? (l.fechaVencimiento | date: 'dd/MM/yyyy') + ' · ' + vencimiento(l.diasParaVencer) : 'Sin vencimiento' }}</dd>
            </div>
            <div><dt class="text-xs text-muted-foreground">Clave</dt><dd>{{ l.tieneClave ? 'Registrada (usa "Ver clave")' : 'Sin clave' }}</dd></div>
            <div><dt class="text-xs text-muted-foreground">Registrada por</dt><dd>{{ l.creadoPor ?? '—' }}</dd></div>
            @if (l.observaciones) {
              <div class="col-span-full"><dt class="text-xs text-muted-foreground">Observaciones</dt><dd class="whitespace-pre-line">{{ l.observaciones }}</dd></div>
            }
          </dl>
          </div>

          <div class="space-y-2">
            <div class="flex items-center justify-between gap-2">
              <p class="text-sm font-semibold">
                Equipos que la usan <span class="font-normal text-muted-foreground">({{ usados() }} de {{ l.cantidadPuestos }} puestos)</span>
              </p>
              @if (puedeEditar() && !agregando() && libres() > 0 && l.estado && l.vigencia !== 'vencida') {
                <button hlmBtn size="sm" variant="outline" (click)="abrirCandidatos()">Asignar equipos</button>
              }
            </div>

            @if (l.sinLicencia > 0) {
              <p class="rounded-md border border-amber-300 bg-amber-50 px-3 py-2 text-xs text-amber-800 dark:border-amber-900 dark:bg-amber-950/30 dark:text-amber-300">
                {{ l.sinLicencia }} equipos tienen este software instalado y no tienen licencia{{ libres() === 0 ? ': no quedan puestos. Revisa si la cantidad de puestos es correcta.' : '.' }}
              </p>
            }

            @if (agregando()) {
              <div class="space-y-2 rounded-md border p-3">
                <input hlmInput class="w-full" placeholder="Buscar por etiqueta, nombre de PC o usuario..." [value]="busqueda()" (input)="buscar($any($event.target).value)" />
                <p class="text-xs text-muted-foreground">Solo aparecen equipos con este software instalado. Puedes elegir hasta {{ libres() }} ({{ elegidos().length }} elegidos).</p>
                <div class="max-h-56 divide-y overflow-y-auto rounded-md border">
                  @for (e of candidatos(); track e.id) {
                    <label class="flex cursor-pointer items-center gap-3 px-3 py-2 hover:bg-muted/50">
                      <input
                        type="checkbox"
                        class="size-4 accent-primary"
                        [checked]="elegidos().includes(e.id)"
                        [disabled]="!elegidos().includes(e.id) && elegidos().length >= libres()"
                        (change)="alternar(e.id)"
                      />
                      <span class="min-w-0 flex-1">
                        <span class="block truncate text-sm font-medium">{{ e.etiqueta }}@if (e.nombrePc) {<span class="font-normal text-muted-foreground"> · {{ e.nombrePc }}</span>}</span>
                        <span class="block truncate text-xs text-muted-foreground">{{ e.usuario ?? 'Sin usuario asignado' }}{{ e.otraLicencia ? ' · usa otra licencia' : '' }}</span>
                      </span>
                    </label>
                  } @empty {
                    <p class="p-3 text-center text-xs text-muted-foreground">No hay equipos que coincidan.</p>
                  }
                </div>
                @if (errorAsignar()) { <p class="text-sm text-destructive">{{ errorAsignar() }}</p> }
                <div class="flex justify-end gap-2">
                  <button hlmBtn size="sm" variant="outline" (click)="agregando.set(false)">Cancelar</button>
                  <button hlmBtn size="sm" [disabled]="enviando() || elegidos().length === 0" (click)="asignar()">Asignar {{ elegidos().length || '' }}</button>
                </div>
              </div>
            }

            <div class="divide-y rounded-md border">
              @for (e of equipos(); track e.id) {
                <div class="flex items-center gap-3 px-3 py-2">
                  <div class="min-w-0 flex-1">
                    <p class="truncate text-sm font-medium">
                      {{ e.etiqueta }}
                      @if (e.nombrePc) { <span class="font-normal text-muted-foreground">· {{ e.nombrePc }}</span> }
                      @if (e.enPapelera) { <span hlmBadge variant="secondary" class="ml-1 text-[10px]">En papelera</span> }
                    </p>
                    <p class="truncate text-xs text-muted-foreground">{{ e.usuario ?? 'Sin usuario asignado' }}</p>
                  </div>
                  @if (puedeEditar()) {
                    <button hlmBtn [disabled]="enviando()" (click)="liberar(e)" title="Liberar" size="icon-sm" variant="ghost"><svg class="size-4" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="m18.84 12.25 1.72-1.71h-.02a5.004 5.004 0 0 0-.12-7.07 5.006 5.006 0 0 0-6.95 0l-1.72 1.71"/><path d="m5.17 11.75-1.71 1.71a5.004 5.004 0 0 0 .12 7.07 5.006 5.006 0 0 0 6.95 0l1.71-1.71"/><line x1="8" x2="8" y1="2" y2="5"/><line x1="2" x2="5" y1="8" y2="8"/><line x1="16" x2="16" y1="19" y2="22"/><line x1="19" x2="22" y1="16" y2="16"/></svg><span class="sr-only">Liberar</span></button>
                  }
                </div>
              } @empty {
                <p class="p-3 text-center text-xs text-muted-foreground">{{ equipos() === null ? 'Cargando...' : 'Ningún equipo usa esta licencia.' }}</p>
              }
            </div>
          </div>
          </div>

          <hlm-dialog-footer>
            <button hlmBtn variant="outline" (click)="cerrado.emit()">Cerrar</button>
          </hlm-dialog-footer>
        }
      </hlm-dialog-content>
    </hlm-dialog>
    <nx-visor-documento [url]="documentoAbierto()?.url ?? null" [titulo]="documentoAbierto()?.titulo ?? null" (cerrar)="documentoAbierto.set(null)" />
  `,
})
export class LicenciaDetalle {
  /** El documento abierto en el visor (sin abrir otra pestaña) */
  readonly documentoAbierto = signal<{ url: string; titulo?: string } | null>(null);

  private readonly http = inject(ApiService);
  private readonly sesion = inject(SesionService);

  /** La licencia que se muestra; null cierra el diálogo */
  readonly licencia = input<FilaLicencia | null>(null);
  readonly cerrado = output<void>();
  /** Cambiaron los equipos asignados: el listado debe recargarse */
  readonly cambio = output<void>();

  readonly vigencias = VIGENCIAS;
  readonly tipoLicencia = etiquetaTipoLicencia;
  readonly vencimiento = textoVencimiento;

  readonly equipos = signal<EquipoDeLicencia[] | null>(null);
  readonly agregando = signal(false);
  readonly busqueda = signal('');
  readonly candidatos = signal<EquipoDeLicencia[]>([]);
  readonly elegidos = signal<number[]>([]);
  readonly enviando = signal(false);
  readonly errorAsignar = signal<string | null>(null);

  readonly usados = computed(() => this.equipos()?.length ?? this.licencia()?.enUso ?? 0);
  readonly libres = computed(() => Math.max(0, (this.licencia()?.cantidadPuestos ?? 0) - this.usados()));
  /** Porcentaje de puestos en uso (0 a 100) */
  readonly ocupacion = computed(() => {
    const total = this.licencia()?.cantidadPuestos ?? 0;

    return total > 0 ? Math.min(100, Math.round((this.usados() * 100) / total)) : 0;
  });
  /** Llena: rojo; casi llena (80 % o más): ámbar; si no, el color de la marca */
  readonly ocupacionClase = computed(() => (this.ocupacion() >= 100 ? 'bg-red-500' : this.ocupacion() >= 80 ? 'bg-amber-500' : 'bg-primary'));
  readonly puedeEditar = computed(() => this.sesion.puede('inventario.licencias.editar'));

  private espera?: ReturnType<typeof setTimeout>;

  constructor() {
    effect(() => {
      const licencia = this.licencia();
      this.equipos.set(null);
      this.agregando.set(false);
      this.elegidos.set([]);
      if (licencia) {
        this.cargar(licencia.id);
      }
    });
  }

  costo(l: FilaLicencia): string | null {
    return textoCosto(l.costo, l.moneda);
  }

  abrirCandidatos(): void {
    this.agregando.set(true);
    this.errorAsignar.set(null);
    this.buscar('');
  }

  /** Busca 250 ms después de la última tecla */
  buscar(texto: string): void {
    this.busqueda.set(texto);
    clearTimeout(this.espera);
    this.espera = setTimeout(async () => {
      const licencia = this.licencia();
      if (licencia) {
        const { equipos } = await this.http.get<{ equipos: EquipoDeLicencia[] }>(`${API_LICENCIAS}/${licencia.id}/equipos/candidatos`, { q: texto });
        this.candidatos.set(equipos);
      }
    }, 250);
  }

  alternar(id: number): void {
    this.elegidos.update((actual) => (actual.includes(id) ? actual.filter((x) => x !== id) : actual.length < this.libres() ? [...actual, id] : actual));
  }

  async asignar(): Promise<void> {
    const licencia = this.licencia();
    if (!licencia) {
      return;
    }
    this.enviando.set(true);
    this.errorAsignar.set(null);
    try {
      const { mensaje } = await this.http.post<{ mensaje: string }>(`${API_LICENCIAS}/${licencia.id}/equipos`, { equipos: this.elegidos() });
      avisos.exito(mensaje);
      this.elegidos.set([]);
      this.agregando.set(false);
      await this.cargar(licencia.id);
      this.cambio.emit();
    } catch (error) {
      const errorApi = ErrorApi.desde(error);
      this.errorAsignar.set(errorApi.errores['equipos'] ?? errorApi.message);
    } finally {
      this.enviando.set(false);
    }
  }

  async liberar(equipo: EquipoDeLicencia): Promise<void> {
    const licencia = this.licencia();
    if (!licencia) {
      return;
    }
    this.enviando.set(true);
    try {
      const { mensaje } = await this.http.delete<{ mensaje: string }>(`${API_LICENCIAS}/${licencia.id}/equipos/${equipo.id}`);
      avisos.exito(mensaje);
      await this.cargar(licencia.id);
      this.cambio.emit();
    } catch (error) {
      avisos.error(error);
    } finally {
      this.enviando.set(false);
    }
  }

  private async cargar(id: number): Promise<void> {
    try {
      const { equipos } = await this.http.get<{ equipos: EquipoDeLicencia[]; puestos: number }>(`${API_LICENCIAS}/${id}/equipos`);
      if (this.licencia()?.id === id) {
        this.equipos.set(equipos);
      }
    } catch (error) {
      avisos.error(error);
    }
  }
}
