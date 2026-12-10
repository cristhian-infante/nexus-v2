import { DatePipe, DecimalPipe } from '@angular/common';
import { Component, OnInit, inject, input, signal } from '@angular/core';
import { Router, RouterLink } from '@angular/router';
import { Ver } from '../../compartido/vista-rapida/ver.directive';
import { NgIcon, provideIcons } from '@ng-icons/core';
import {
  lucideArrowDown,
  lucideArrowRightLeft,
  lucidePencil,
  lucideUserPlus,
  lucideArrowLeft,
  lucideArrowRight,
  lucideBox,
  lucideFileCheck,
  lucideFileText,
  lucideHeadphones,
  lucideKeyboard,
  lucideLaptop,
  lucideMonitor,
  lucideMouse,
  lucidePrinter,
  lucideRouter,
  lucideServer,
  lucideSmartphone,
  lucideTablet,
  lucideTv,
  lucideUndo2,
} from '@ng-icons/lucide';
import { HlmButtonImports } from '@spartan-ng/helm/button';
import { iniciales } from '../../compartido/iniciales';
import { ApiService, ErrorApi } from '../../nucleo/api.service';
import { avisos } from '../../nucleo/avisos';
import { SesionService } from '../../nucleo/sesion.service';
import { ESTADOS, EstadoEquipo, iconoDelTipo } from '../equipos/equipos.modelo';
import { ESTADOS_ACTA, MOTIVOS_DEVOLUCION, TIPOS_ASIGNACION } from './asignaciones.modelo';
import { numeroLegible } from '../lineas/lineas.modelo';
import { CorregirAsignacion, TransferirAsignacion } from './transferir-y-corregir';
import { InformeTecnicoDialogo, VALIDACIONES_INFORME, VistaInforme } from './informe-tecnico';
import { VisorDocumento } from '../../compartido/visor-documento';

interface DetalleAsignacion {
  id: number;
  fechaAsignacion: string;
  fechaDevolucionEstimada: string | null;
  fechaDevolucion: string | null;
  tipoAsignacion: string | null;
  motivoDevolucion: string | null;
  observaciones: string | null;
  precioReposicion: number | null;
  monedaReposicion: string | null;
  entregadoPor: string | null;
  recibidoPor: string | null;
  eliminadaEn: string | null;
  equipo: {
    id: number | null;
    etiqueta: string | null;
    tipo: string | null;
    fabricante: string | null;
    modelo: string | null;
    numeroSerie: string | null;
    estado: string | null;
    enPapelera: boolean;
  };
  persona: {
    id: number | null;
    nombre: string | null;
    tipoDocumento: string | null;
    numeroDocumento: string | null;
    correo: string | null;
    empresa: string | null;
    sede: string | null;
    cargo: string | null;
  };
  actas: {
    id: number;
    codigo: string;
    tipo: string;
    estado: string;
    version: number;
    creadaEn: string;
  }[];
  /** Las líneas que se entregaron con el equipo */
  lineas: { id: number; numero: string; operador: string; plan: string; vigente: boolean }[];
  condicionEquipo: 'NUEVO' | 'USADO' | null;
  accesorios: string | null;
}

/** Ficha de una asignación: equipo, persona, fechas y sus actas (show de v1). */
@Component({
  selector: 'nx-asignacion-detalle',
  imports: [
    RouterLink,
    Ver,
    DatePipe,
    DecimalPipe,
    NgIcon,
    HlmButtonImports,
    TransferirAsignacion,
    CorregirAsignacion,
    InformeTecnicoDialogo,
    VisorDocumento,
  ],
  providers: [
    provideIcons({
      lucideArrowRightLeft,
      lucidePencil,
      lucideUserPlus,
      lucideArrowDown,
      lucideArrowLeft,
      lucideArrowRight,
      lucideBox,
      lucideFileCheck,
      lucideFileText,
      lucideHeadphones,
      lucideKeyboard,
      lucideLaptop,
      lucideMonitor,
      lucideMouse,
      lucidePrinter,
      lucideRouter,
      lucideServer,
      lucideSmartphone,
      lucideTablet,
      lucideTv,
      lucideUndo2,
    }),
  ],
  template: `
    @if (noEncontrada()) {
      <div class="rounded-xl border bg-card p-10 text-center shadow-xs">
        <p class="font-semibold">La asignación no existe.</p>
        <a hlmBtn variant="outline" class="mt-4" routerLink="/inventario/asignaciones"
          >Volver a asignaciones</a
        >
      </div>
    } @else if (asignacion(); as a) {
      <div class="flex flex-col gap-6">
        <a
          routerLink="/inventario/asignaciones"
          class="flex w-fit items-center gap-1.5 text-sm text-muted-foreground hover:text-foreground max-md:hidden"
        >
          <ng-icon name="lucideArrowLeft" size="14" />
          Asignaciones
        </a>

        <!-- Cabecera: el equipo pasa a la persona -->
        <div class="rounded-2xl border bg-card p-5 shadow-xs md:p-6">
          <div class="flex flex-wrap items-center justify-between gap-3">
            <div class="flex flex-wrap items-center gap-2">
              <h1 class="text-xl font-bold tracking-tight md:text-2xl">Asignación #{{ a.id }}</h1>
              <span class="rounded-full bg-muted px-2.5 py-0.5 text-xs font-medium">{{
                tipos[a.tipoAsignacion ?? ''] ?? a.tipoAsignacion
              }}</span>
              @if (a.eliminadaEn) {
                <span
                  class="rounded-full bg-red-100 px-2.5 py-0.5 text-xs font-semibold text-red-800 dark:bg-red-950 dark:text-red-300"
                  >En la papelera</span
                >
              } @else if (a.fechaDevolucion) {
                <span
                  class="rounded-full bg-zinc-200 px-2.5 py-0.5 text-xs font-semibold text-zinc-700 dark:bg-zinc-800 dark:text-zinc-300"
                  >Devuelta</span
                >
              } @else {
                <span
                  class="rounded-full bg-emerald-100 px-2.5 py-0.5 text-xs font-semibold text-emerald-800 dark:bg-emerald-950 dark:text-emerald-300"
                  >Vigente</span
                >
              }
            </div>
            <div class="flex flex-wrap gap-2">
              @if (
                !a.eliminadaEn &&
                a.tipoAsignacion !== 'VENTA' &&
                sesion.puede('inventario.asignaciones.asignar') &&
                !tieneActaFirmada(a)
              ) {
                <button
                  hlmBtn
                  [variant]="a.persona.id ? 'outline' : 'default'"
                  type="button"
                  (click)="corrigiendo.set(true)"
                >
                  <ng-icon [name]="a.persona.id ? 'lucidePencil' : 'lucideUserPlus'" />{{
                    a.persona.id ? 'Corregir' : 'Poner a cargo'
                  }}
                </button>
              }
              @if (
                !a.fechaDevolucion &&
                !a.eliminadaEn &&
                a.tipoAsignacion !== 'VENTA' &&
                sesion.puede('inventario.asignaciones.asignar') &&
                sesion.puede('inventario.asignaciones.devolver')
              ) {
                <button hlmBtn variant="outline" type="button" (click)="transfiriendo.set(true)">
                  <ng-icon name="lucideArrowRightLeft" />Transferir
                </button>
              }
              @if (
                !a.fechaDevolucion &&
                !a.eliminadaEn &&
                a.tipoAsignacion !== 'VENTA' &&
                sesion.puede('inventario.asignaciones.devolver')
              ) {
                <a hlmBtn [routerLink]="['/inventario/asignaciones', a.id, 'devolver']"
                  ><ng-icon name="lucideUndo2" />Registrar devolución</a
                >
              }
            </div>
            <nx-transferir-asignacion
              [(abierta)]="transfiriendo"
              [asignacionId]="a.id"
              [etiqueta]="a.equipo.etiqueta"
              [personaActual]="a.persona.nombre"
              (hecho)="alTransferir()"
            />
            <nx-corregir-asignacion
              [(abierta)]="corrigiendo"
              [asignacionId]="a.id"
              [personaActual]="a.persona.nombre"
              [etiqueta]="a.equipo.etiqueta"
              [sinPersona]="!a.persona.id"
              (hecho)="ngOnInit()"
            />
          </div>

          <div
            class="mt-5 grid items-stretch gap-3 md:grid-cols-[minmax(0,1fr)_auto_minmax(0,1fr)]"
          >
            <!-- Equipo -->
            <div class="flex items-start gap-3 rounded-xl border bg-muted/30 p-4">
              <span
                class="grid size-11 shrink-0 place-items-center rounded-xl bg-primary/10 text-primary"
                ><ng-icon [name]="iconoDelTipo(a.equipo.tipo)" size="22"
              /></span>
              <div class="min-w-0 text-sm">
                <p class="text-xs text-muted-foreground">Equipo</p>
                @if (a.equipo.etiqueta && !a.equipo.enPapelera) {
                  <a
                    class="font-mono text-base font-semibold hover:text-primary hover:underline"
                    nxVer="equipo"
                    [nxVerId]="a.equipo.etiqueta"
                    >{{ a.equipo.etiqueta }}</a
                  >
                } @else {
                  <p class="font-mono text-base font-semibold">
                    {{ a.equipo.etiqueta ?? 'Equipo eliminado' }}
                  </p>
                }
                <p class="truncate text-muted-foreground">
                  {{ a.equipo.fabricante }} {{ a.equipo.modelo
                  }}{{ a.equipo.tipo ? ' · ' + a.equipo.tipo : '' }}
                </p>
                <p class="mt-1 flex flex-wrap items-center gap-2 text-xs text-muted-foreground">
                  <span class="font-mono">SN {{ a.equipo.numeroSerie ?? '—' }}</span>
                  @if (estadoEquipo(a.equipo.estado); as e) {
                    <span class="rounded-full px-2 py-0.5 font-semibold" [class]="e.clase">{{
                      e.nombre
                    }}</span>
                  }
                </p>
              </div>
            </div>

            <div class="grid place-items-center text-muted-foreground" aria-hidden="true">
              <span
                class="grid size-9 place-items-center rounded-full border bg-background shadow-xs"
              >
                <span class="hidden md:contents"><ng-icon name="lucideArrowRight" /></span>
                <span class="contents md:hidden"><ng-icon name="lucideArrowDown" /></span>
              </span>
            </div>

            <!-- Persona -->
            <div class="flex items-start gap-3 rounded-xl border bg-muted/30 p-4">
              <span
                class="grid size-11 shrink-0 place-items-center rounded-full bg-primary/10 text-sm font-semibold text-primary"
                >{{ iniciales(a.persona.nombre) }}</span
              >
              <div class="min-w-0 text-sm">
                <p class="text-xs text-muted-foreground">Persona</p>
                <p class="truncate text-base font-semibold">
                  {{ a.persona.nombre ?? 'Persona eliminada' }}
                </p>
                <p class="truncate text-muted-foreground">{{ a.persona.cargo ?? 'Sin cargo' }}</p>
                <p class="mt-1 truncate text-xs text-muted-foreground">
                  {{ a.persona.tipoDocumento ?? 'DNI' }} {{ a.persona.numeroDocumento ?? '—' }} ·
                  {{ a.persona.empresa ?? '—' }}{{ a.persona.sede ? ' · ' + a.persona.sede : '' }}
                </p>
              </div>
            </div>
          </div>
        </div>

        <div class="grid gap-6 lg:grid-cols-[minmax(0,1fr)_minmax(0,1.4fr)]">
          <!-- Fechas -->
          <section class="rounded-xl border bg-card p-5 shadow-xs">
            <h2 class="mb-4 font-semibold">Recorrido</h2>
            <ol class="relative ml-2 border-l">
              <li class="mb-5 ml-5">
                <span
                  class="absolute -left-[5px] mt-1.5 size-2.5 rounded-full bg-primary ring-4 ring-card"
                ></span>
                <p class="text-sm font-medium">Entregado</p>
                <p class="text-xs text-muted-foreground">
                  {{ a.fechaAsignacion | date: 'd MMM yyyy, HH:mm' }} · por
                  {{ a.entregadoPor ?? '—' }}
                </p>
              </li>
              @if (a.fechaDevolucionEstimada) {
                <li class="mb-5 ml-5">
                  <span
                    class="absolute -left-[5px] mt-1.5 size-2.5 rounded-full bg-amber-500 ring-4 ring-card"
                  ></span>
                  <p class="text-sm font-medium">Devolución estimada</p>
                  <p class="text-xs text-muted-foreground">
                    {{ a.fechaDevolucionEstimada | date: 'd MMM yyyy' }}
                  </p>
                </li>
              }
              @if (a.fechaDevolucion) {
                <li class="ml-5">
                  <span
                    class="absolute -left-[5px] mt-1.5 size-2.5 rounded-full bg-zinc-400 ring-4 ring-card"
                  ></span>
                  <p class="text-sm font-medium">
                    Devuelto · {{ motivos[a.motivoDevolucion ?? ''] ?? a.motivoDevolucion }}
                  </p>
                  <p class="text-xs text-muted-foreground">
                    {{ a.fechaDevolucion | date: 'd MMM yyyy, HH:mm' }} · recibió
                    {{ a.recibidoPor ?? '—' }}
                  </p>
                </li>
              } @else {
                <li class="ml-5">
                  <span
                    class="absolute -left-[5px] mt-1.5 size-2.5 rounded-full border-2 border-muted-foreground/40 bg-card ring-4 ring-card"
                  ></span>
                  <p class="text-sm text-muted-foreground">Aún en poder de la persona</p>
                </li>
              }
            </ol>
            @if (
              a.precioReposicion !== null ||
              a.observaciones ||
              a.condicionEquipo ||
              a.lineas.length ||
              a.accesorios
            ) {
              <dl class="mt-5 space-y-3 border-t pt-4 text-sm">
                @if (a.condicionEquipo) {
                  <div class="flex justify-between gap-2">
                    <dt class="text-muted-foreground">Condición del equipo</dt>
                    <dd class="font-medium">
                      {{ a.condicionEquipo === 'NUEVO' ? 'Nuevo' : 'Usado' }}
                    </dd>
                  </div>
                }
                @if (a.accesorios) {
                  <div class="flex justify-between gap-2">
                    <dt class="text-muted-foreground">Accesorios</dt>
                    <dd class="text-right font-medium">{{ a.accesorios }}</dd>
                  </div>
                }
                @for (linea of a.lineas; track linea.id) {
                  <div class="flex justify-between gap-2">
                    <dt class="text-muted-foreground">Línea</dt>
                    <dd class="text-right">
                      <a
                        class="font-medium tabular-nums hover:underline"
                        nxVer="linea"
                        [nxVerId]="linea.id"
                        >{{ legible(linea.numero) }}</a
                      >
                      <span class="block text-xs text-muted-foreground"
                        >{{ linea.operador }} · {{ linea.plan
                        }}{{ linea.vigente ? '' : ' · devuelta' }}</span
                      >
                    </dd>
                  </div>
                }
                @if (a.precioReposicion !== null) {
                  <div class="flex justify-between gap-2">
                    <dt class="text-muted-foreground">Precio de reposición</dt>
                    <dd class="font-medium tabular-nums">
                      {{ a.monedaReposicion === 'USD' ? 'US$' : 'S/' }}
                      {{ a.precioReposicion | number: '1.2-2' }}
                    </dd>
                  </div>
                }
                @if (a.observaciones) {
                  <div>
                    <dt class="text-muted-foreground">Observaciones</dt>
                    <dd class="mt-1 whitespace-pre-line">{{ a.observaciones }}</dd>
                  </div>
                }
              </dl>
            }
          </section>

          <!-- Actas -->
          <section class="rounded-xl border bg-card p-5 shadow-xs">
            <h2 class="mb-4 flex items-center gap-2 font-semibold">
              <ng-icon name="lucideFileCheck" class="text-muted-foreground" />Actas
            </h2>
            <ul class="space-y-2">
              @for (acta of a.actas; track acta.id) {
                <li>
                  <a
                    class="flex items-center gap-3 rounded-lg border p-3 transition hover:border-primary/30 hover:bg-muted/40"
                    nxVer="acta"
                    [nxVerId]="acta.id"
                  >
                    <span
                      class="grid size-9 shrink-0 place-items-center rounded-lg bg-muted text-muted-foreground"
                      ><ng-icon name="lucideFileText"
                    /></span>
                    <span class="min-w-0 flex-1">
                      <span class="flex flex-wrap items-center gap-x-2 gap-y-1">
                        <span class="font-mono text-sm font-semibold">{{ acta.codigo }}</span>
                        <span
                          class="rounded-full px-2 py-0.5 text-xs font-semibold"
                          [class]="estadosActa[acta.estado]?.clase"
                          >{{ estadosActa[acta.estado]?.nombre ?? acta.estado }}</span
                        >
                      </span>
                      <span class="mt-0.5 block text-xs text-muted-foreground"
                        >{{ acta.tipo }} · versión {{ acta.version }} ·
                        {{ acta.creadaEn | date: 'dd/MM/yyyy' }}</span
                      >
                    </span>
                  </a>
                </li>
              } @empty {
                <li class="py-6 text-center text-sm text-muted-foreground">
                  Esta asignación no tiene actas.
                </li>
              }
            </ul>
          </section>

          <!-- Devuelto por avería: su informe técnico (OSFC-TI-FT-01) -->
          @if (informe(); as v) {
            @if (v.puedeAgregar) {
              <section class="rounded-xl border bg-card p-5 shadow-xs">
                <h2 class="mb-4 flex items-center gap-2 font-semibold">
                  <ng-icon name="lucideFileText" class="text-muted-foreground" />Informe técnico
                </h2>
                @if (v.informe; as i) {
                  <div
                    class="flex flex-wrap items-center justify-between gap-3 rounded-lg border p-3"
                  >
                    <p class="text-sm">
                      <span class="font-medium">{{
                        i.origen === 'SUBIDO' ? 'PDF subido' : 'Redactado en el sistema'
                      }}</span>
                      <span class="block text-xs text-muted-foreground">
                        {{ i.fecha | date: 'dd/MM/yyyy'
                        }}{{ i.encargado ? ' · ' + i.encargado : '' }}
                      </span>
                      @if (i.validacion) {
                        <span
                          class="mt-1 inline-block rounded-full px-2 py-0.5 text-xs font-medium"
                          [class]="validaciones[i.validacion].clase"
                        >
                          {{ validaciones[i.validacion].nombre }}
                        </span>
                      }
                    </p>
                    <div class="flex gap-2">
                      <button
                        hlmBtn
                        type="button"
                        size="sm"
                        variant="outline"
                        (click)="verInforme(a.equipo.etiqueta)"
                      >
                        <ng-icon name="lucidePrinter" />Ver PDF
                      </button>
                      @if (sesion.puede('inventario.asignaciones.devolver')) {
                        <button
                          hlmBtn
                          type="button"
                          size="sm"
                          variant="ghost"
                          (click)="editandoInforme.set(true)"
                        >
                          Reemplazar
                        </button>
                      }
                    </div>
                  </div>
                  @if (i.validacion === 'RECHAZADO') {
                    <p
                      class="mt-2 rounded-lg border border-red-200 bg-red-50 p-3 text-sm text-red-800 dark:border-red-900 dark:bg-red-950 dark:text-red-300"
                    >
                      <span class="font-medium">El usuario lo rechazó:</span> {{ i.motivoRechazo
                      }}<br />
                      <span class="text-xs"
                        >Corrígelo con Reemplazar: se le envía de nuevo para que lo valide y recién
                        podrá firmar el acta.</span
                      >
                    </p>
                  } @else if (i.validacion === 'PENDIENTE') {
                    <p class="mt-2 text-xs text-muted-foreground">
                      El usuario lo valida y lo firma desde su acta de devolución antes de firmarla.
                    </p>
                  }
                } @else {
                  <div class="flex flex-wrap items-center justify-between gap-3">
                    <p class="text-sm text-muted-foreground">
                      Se devolvió por avería y aún no tiene informe técnico.
                    </p>
                    @if (sesion.puede('inventario.asignaciones.devolver')) {
                      <button hlmBtn type="button" size="sm" (click)="editandoInforme.set(true)">
                        Agregar informe técnico
                      </button>
                    }
                  </div>
                }
                <nx-informe-tecnico-dialogo
                  [(abierta)]="editandoInforme"
                  [asignacionId]="a.id"
                  [etiqueta]="a.equipo.etiqueta"
                  (hecho)="cargarInforme()"
                />
              </section>
            }
          }
          <nx-visor-documento
            [url]="documento()?.url ?? null"
            [titulo]="documento()?.titulo ?? null"
            (cerrar)="documento.set(null)"
          />
        </div>
      </div>
    } @else {
      <div class="flex flex-col gap-6">
        <div class="h-4 w-28 animate-pulse rounded bg-muted"></div>
        <div class="h-52 animate-pulse rounded-2xl bg-muted"></div>
        <div class="h-40 animate-pulse rounded-xl bg-muted"></div>
      </div>
    }
  `,
})
export class AsignacionDetalle implements OnInit {
  readonly id = input.required<string>();

  private readonly http = inject(ApiService);
  protected readonly sesion = inject(SesionService);

  protected readonly tipos = TIPOS_ASIGNACION;
  protected readonly motivos = MOTIVOS_DEVOLUCION;
  protected readonly legible = numeroLegible;
  protected readonly estadosActa = ESTADOS_ACTA;
  protected readonly iconoDelTipo = iconoDelTipo;
  protected readonly iniciales = iniciales;
  readonly asignacion = signal<DetalleAsignacion | null>(null);
  readonly noEncontrada = signal(false);
  readonly transfiriendo = signal(false);
  readonly corrigiendo = signal(false);
  /** El informe técnico de la devolución por avería (null si no aplica o no se pudo ver) */
  readonly informe = signal<VistaInforme | null>(null);
  protected readonly validaciones = VALIDACIONES_INFORME;
  readonly editandoInforme = signal(false);
  readonly documento = signal<{ url: string; titulo: string } | null>(null);
  private readonly router = inject(Router);
  /** ?informe=agregar (desde el aviso de la devolución, el equipo o Calidad de datos): abre el informe para hacerlo */
  readonly abrirInforme = input<string | undefined>(undefined, { alias: 'informe' });
  private informeAbierto = false;

  async cargarInforme(): Promise<void> {
    try {
      const vista = await this.http.get<VistaInforme>(
        `/api/inventario/asignaciones/${this.id()}/informe-tecnico`,
      );
      this.informe.set(vista);
      if (
        this.abrirInforme() === 'agregar' &&
        !this.informeAbierto &&
        vista.puedeAgregar &&
        !vista.informe &&
        this.sesion.puede('inventario.asignaciones.devolver')
      ) {
        this.informeAbierto = true;
        this.editandoInforme.set(true);
      }
    } catch {
      this.informe.set(null);
    }
  }

  verInforme(etiqueta: string | null): void {
    // La marca de tiempo evita ver el PDF anterior si se acaba de reemplazar
    this.documento.set({
      url: `/api/inventario/asignaciones/${this.id()}/informe-tecnico/pdf?v=${Date.now()}`,
      titulo: 'Informe técnico' + (etiqueta ? ' ' + etiqueta : ''),
    });
  }

  /** Con un acta firmada ya no se corrige (se transfiere) */
  tieneActaFirmada(a: DetalleAsignacion): boolean {
    return a.actas.some((acta) => acta.estado === 'APROBADO');
  }

  /** Transferida: se va al equipo, que ahora tiene la otra persona */
  async alTransferir(): Promise<void> {
    const a = this.asignacion();
    if (a?.equipo.etiqueta) {
      await this.router.navigate(['/inventario/equipos', a.equipo.etiqueta]);
    } else {
      await this.ngOnInit();
    }
  }

  async ngOnInit(): Promise<void> {
    try {
      const asignacion = await this.http.get<DetalleAsignacion>(
        `/api/inventario/asignaciones/${this.id()}`,
      );
      this.asignacion.set(asignacion);
      if (asignacion.fechaDevolucion && asignacion.motivoDevolucion === 'AVERIA') {
        void this.cargarInforme();
      }
    } catch (error) {
      ErrorApi.desde(error).estado === 404 ? this.noEncontrada.set(true) : avisos.error(error);
    }
  }

  /** Estado actual del equipo con su color (null si no hay equipo o el valor ya no existe) */
  estadoEquipo(estado: string | null): (typeof ESTADOS)[EstadoEquipo] | null {
    return estado && estado in ESTADOS ? ESTADOS[estado as EstadoEquipo] : null;
  }
}
