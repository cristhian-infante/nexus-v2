import { DatePipe } from '@angular/common';
import { Component, computed, effect, inject, input, signal, untracked } from '@angular/core';
import { RouterLink } from '@angular/router';
import { Ver } from '../../compartido/vista-rapida/ver.directive';
import { NgIcon, provideIcons } from '@ng-icons/core';
import { lucideBan, lucideClipboardPen, lucideEllipsis, lucideEye, lucideFileText, lucidePencil, lucideWrench } from '@ng-icons/lucide';
import { HlmButtonImports } from '@spartan-ng/helm/button';
import { HlmDropdownMenuImports } from '@spartan-ng/helm/dropdown-menu';
import { HlmTableImports } from '@spartan-ng/helm/table';
import { ApiService, ErrorApi } from '../../nucleo/api.service';
import { CONFIGURACION } from '../../nucleo/configuracion';
import { SesionService } from '../../nucleo/sesion.service';
import { CancelarProgramacion } from './cancelar-programacion';
import {
  API_MANTENIMIENTOS,
  DetalleProgramacion,
  ESTADOS_INFORME,
  ESTADOS_PROGRAMACION,
  ItemProgramacion,
  TIPOS_MANTENIMIENTO,
  fueEnviado,
  programacionCerrada,
  resumenAvance,
} from './mantenimientos.modelo';
import { VisorDocumento } from '../../compartido/visor-documento';

/** Detalle de una programación de mantenimiento: datos, mensaje, avance y sus equipos con el informe de cada uno. */
@Component({
  selector: 'nx-mantenimiento-detalle',
  imports: [VisorDocumento, RouterLink, Ver, DatePipe, NgIcon, HlmButtonImports, HlmDropdownMenuImports, HlmTableImports, CancelarProgramacion],
  providers: [provideIcons({ lucideBan, lucideClipboardPen, lucideEllipsis, lucideEye, lucideFileText, lucidePencil, lucideWrench })],
  template: `
    @if (puedeVer()) {
      <a routerLink="/inventario/mantenimientos" class="mb-4 inline-flex w-fit items-center gap-1.5 text-sm text-muted-foreground hover:text-foreground max-md:hidden"><svg class="size-3.5" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="m12 19-7-7 7-7"/><path d="M19 12H5"/></svg> <span>Mantenimientos</span></a>
    }

    @if (error(); as mensaje) {
      <div class="rounded-xl border bg-card p-10 text-center shadow-xs">
        <p class="font-semibold">{{ mensaje }}</p>
      </div>
    } @else if (programacion(); as p) {
      <div class="flex flex-col gap-6">
        <!-- Cabecera -->
        <div class="rounded-2xl border bg-card p-5 shadow-xs md:p-6">
          <div class="flex flex-col gap-4 md:flex-row md:items-start md:justify-between">
            <div class="flex min-w-0 items-start gap-4">
              <span class="grid size-14 shrink-0 place-items-center rounded-2xl bg-primary/10 text-primary"><ng-icon name="lucideWrench" size="26" /></span>
              <div class="min-w-0">
                <p class="text-xs font-semibold tracking-wider text-primary uppercase">Mantenimiento {{ (tipos[p.tipo] ?? p.tipo).toLowerCase() }}</p>
                <div class="flex flex-wrap items-center gap-2.5">
                  <h1 class="text-xl font-bold tracking-tight md:text-2xl">{{ p.nombre }}</h1>
                  <span class="rounded-full px-2.5 py-0.5 text-xs font-semibold" [class]="estados[p.estado].clase">{{ estados[p.estado].nombre }}</span>
                </div>
                <p class="mt-0.5 font-mono text-sm text-muted-foreground">{{ p.codigo }}</p>
              </div>
            </div>
            @if (puedeProgramar() && p.puedeEditar && !cerrada()) {
              <div class="flex flex-wrap gap-2">
                <a hlmBtn variant="outline" [routerLink]="['/inventario/mantenimientos', p.id, 'editar']"><ng-icon name="lucidePencil" />Editar</a>
                <button hlmBtn variant="ghost" class="text-destructive hover:text-destructive" (click)="cancelando.set(true)"><ng-icon name="lucideBan" />Cancelar</button>
              </div>
            }
          </div>

          <dl class="mt-6 grid gap-4 text-sm sm:grid-cols-2 lg:grid-cols-4">
            <div>
              <dt class="text-xs text-muted-foreground">Periodo</dt>
              <dd class="font-medium">{{ p.fechaInicio | date: 'dd/MM/yyyy' }} – {{ p.fechaFin | date: 'dd/MM/yyyy' }}</dd>
            </div>
            <div>
              <dt class="text-xs text-muted-foreground">Técnico responsable</dt>
              <dd class="font-medium">{{ p.tecnico ?? '—' }}</dd>
            </div>
            <div>
              <dt class="text-xs text-muted-foreground">Programado por</dt>
              <dd class="font-medium">{{ p.creadoPor ?? '—' }}</dd>
              @if (p.creadoEn) {
                <dd class="text-xs text-muted-foreground">{{ p.creadoEn | date: 'dd/MM/yyyy HH:mm' }}</dd>
              }
            </div>
            <div>
              <dt class="text-xs text-muted-foreground">Avance</dt>
              <dd class="flex items-center gap-2">
                <div class="h-2 flex-1 overflow-hidden rounded-full bg-muted"><div class="h-full rounded-full bg-emerald-500" [style.width.%]="avance().porcentaje"></div></div>
                <span class="text-xs font-medium tabular-nums">{{ avance().terminados }}/{{ avance().total }}</span>
              </dd>
              @if (avance().porFirmar > 0) {
                <dd class="text-xs text-amber-700 dark:text-amber-400">{{ avance().porFirmar }} por firmar</dd>
              }
            </div>
          </dl>

          @if (p.estado === 'CANCELADA' && p.motivoCancelacion) {
            <p class="mt-4 rounded-lg border border-red-200 bg-red-50 px-3 py-2 text-sm text-red-800 dark:border-red-900 dark:bg-red-950/40 dark:text-red-300">
              <strong>Cancelada:</strong> {{ p.motivoCancelacion }}
            </p>
          }
        </div>

        @if (p.mensaje) {
          <section class="rounded-xl border bg-card p-5 shadow-xs">
            <h2 class="mb-2 font-semibold">Mensaje a los usuarios</h2>
            <p class="text-sm whitespace-pre-line text-muted-foreground">{{ p.mensaje }}</p>
          </section>
        }

        <!-- Equipos -->
        <section class="overflow-hidden rounded-xl border bg-card shadow-xs">
          <div class="flex items-center border-b bg-muted/30 px-4 py-2.5">
            <h2 class="text-sm font-semibold">Equipos</h2>
            <span class="ml-auto text-xs text-muted-foreground">{{ p.equipos.length }}</span>
          </div>
          <div hlmTableContainer>
            <table hlmTable>
              <thead hlmTHead>
                <tr hlmTr>
                  <th hlmTh>Equipo</th>
                  <th hlmTh>Persona</th>
                  <th hlmTh>Fecha</th>
                  <th hlmTh>Estado</th>
                  <th hlmTh>Informe</th>
                  <th hlmTh class="text-right">Acciones</th>
                </tr>
              </thead>
              <tbody hlmTBody>
                @for (item of p.equipos; track item.mantenimientoId) {
                  <tr hlmTr>
                    <td hlmTd>
                      <a class="font-mono font-semibold hover:text-primary hover:underline" nxVer="equipo" [nxVerId]="item.etiqueta">{{ item.etiqueta }}</a>
                      <div class="text-xs text-muted-foreground">{{ item.descripcion ?? '' }}{{ item.sede ? ' · ' + item.sede : '' }}</div>
                    </td>
                    <td hlmTd>{{ item.persona ?? 'Sin asignar' }}</td>
                    <td hlmTd class="whitespace-nowrap tabular-nums">{{ item.fecha | date: 'dd/MM/yyyy' }}</td>
                    <td hlmTd><span class="rounded-full px-2.5 py-0.5 text-xs font-semibold whitespace-nowrap" [class]="estadosInforme[item.estado].clase">{{ estadosInforme[item.estado].nombre }}</span></td>
                    <td hlmTd class="font-mono text-xs">
                      @if (item.codigoInforme) {
                        <a class="hover:text-primary hover:underline" [routerLink]="['/inventario/mantenimientos/informes', item.mantenimientoId]">{{ item.codigoInforme }}</a>
                      } @else {
                        <span class="text-muted-foreground">—</span>
                      }
                    </td>
                    <td hlmTd class="text-right">
                      @if (item.estado !== 'CANCELADO' || item.codigoInforme) {
                        <button hlmBtn size="icon-sm" variant="ghost" [hlmDropdownMenuTrigger]="acciones" align="end" [attr.aria-label]="'Acciones de ' + item.etiqueta" title="Acciones">
                          <ng-icon name="lucideEllipsis" />
                        </button>
                        <ng-template #acciones>
                          <hlm-dropdown-menu class="w-48">
                            @if (puedeHacer(item)) {
                              <a hlmDropdownMenuItem [routerLink]="['/inventario/mantenimientos/informes', item.mantenimientoId]">
                                <ng-icon name="lucideClipboardPen" />{{ item.estado === 'RECHAZADO' ? 'Corregir informe' : 'Hacer informe' }}
                              </a>
                            } @else {
                              <a hlmDropdownMenuItem [routerLink]="['/inventario/mantenimientos/informes', item.mantenimientoId]"><ng-icon name="lucideEye" />Ver informe</a>
                            }
                            @if (enviado(item.estado)) {
                              <button hlmDropdownMenuItem (click)="documentoAbierto.set({ url: urlPdf(item.mantenimientoId) })"><ng-icon name="lucideFileText" />Ver PDF</button>
                            }
                          </hlm-dropdown-menu>
                        </ng-template>
                      }
                    </td>
                  </tr>
                } @empty {
                  <tr hlmTr><td hlmTd colspan="6" class="py-8 text-center text-muted-foreground">La programación no tiene equipos.</td></tr>
                }
              </tbody>
            </table>
          </div>
        </section>
      </div>

      <nx-cancelar-programacion [(abierto)]="cancelando" [programacion]="p" (cancelada)="programacion.set($event)" />
    } @else {
      <div class="space-y-4">
        <div class="h-40 animate-pulse rounded-2xl bg-muted"></div>
        <div class="h-64 animate-pulse rounded-xl bg-muted"></div>
      </div>
    }
    <nx-visor-documento [url]="documentoAbierto()?.url ?? null" [titulo]="documentoAbierto()?.titulo ?? null" (cerrar)="documentoAbierto.set(null)" />
  `,
})
export class MantenimientoDetalle {
  /** El documento abierto en el visor (sin abrir otra pestaña) */
  readonly documentoAbierto = signal<{ url: string; titulo?: string } | null>(null);

  /** De la ruta /inventario/mantenimientos/:id */
  readonly id = input.required<string>();

  private readonly http = inject(ApiService);
  private readonly sesion = inject(SesionService);
  private readonly apiUrl = inject(CONFIGURACION).apiUrl;

  protected readonly estados = ESTADOS_PROGRAMACION;
  protected readonly estadosInforme = ESTADOS_INFORME;
  protected readonly tipos = TIPOS_MANTENIMIENTO;
  protected readonly enviado = fueEnviado;

  readonly programacion = signal<DetalleProgramacion | null>(null);
  readonly error = signal<string | null>(null);
  readonly cancelando = signal(false);

  readonly avance = computed(() => resumenAvance((this.programacion()?.equipos ?? []).map((e) => e.estado)));
  readonly cerrada = computed(() => {
    const p = this.programacion();
    return p ? programacionCerrada(p.estado) : true;
  });

  constructor() {
    effect(() => {
      const id = this.id();
      untracked(() => this.cargar(id));
    });
  }

  puedeVer(): boolean {
    return this.sesion.puede('inventario.mantenimientos.ver');
  }

  puedeProgramar(): boolean {
    return this.sesion.puede('inventario.mantenimientos.programar');
  }

  /** El técnico (o quien programa) llena el informe mientras está pendiente o rechazado */
  puedeHacer(item: ItemProgramacion): boolean {
    return !!this.programacion()?.puedeAtender && (item.estado === 'PENDIENTE' || item.estado === 'RECHAZADO');
  }

  urlPdf(informeId: number): string {
    // El PDF no pasa por ApiService: lleva la base de la API a mano
    return `${this.apiUrl}${API_MANTENIMIENTOS}/informes/${informeId}/pdf`;
  }

  private async cargar(id: string): Promise<void> {
    this.programacion.set(null);
    this.error.set(null);
    try {
      this.programacion.set(await this.http.get<DetalleProgramacion>(`${API_MANTENIMIENTOS}/${encodeURIComponent(id)}`));
    } catch (error) {
      const errorApi = ErrorApi.desde(error);
      this.error.set(errorApi.estado === 404 ? 'La programación no existe.' : errorApi.estado === 403 ? 'No tienes permiso para ver esta programación.' : errorApi.message);
    }
  }
}
