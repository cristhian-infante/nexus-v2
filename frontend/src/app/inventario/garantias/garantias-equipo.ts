import { DatePipe } from '@angular/common';
import { Component, OnInit, effect, inject, input, output, signal } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { Router } from '@angular/router';
import { Ver } from '../../compartido/vista-rapida/ver.directive';
import { NgIcon, provideIcons } from '@ng-icons/core';
import {
  lucideCircleAlert,
  lucideCircleCheck,
  lucideFileText,
  lucidePackageCheck,
  lucideShieldCheck,
  lucideTruck,
  lucideUpload,
} from '@ng-icons/lucide';
import { HlmButtonImports } from '@spartan-ng/helm/button';
import { HlmDialogImports } from '@spartan-ng/helm/dialog';
import { HlmInputImports } from '@spartan-ng/helm/input';
import { HlmLabelImports } from '@spartan-ng/helm/label';
import { HlmTooltipImports } from '@spartan-ng/helm/tooltip';
import { ApiService, ErrorApi } from '../../nucleo/api.service';
import { avisos } from '../../nucleo/avisos';
import { CONFIGURACION } from '../../nucleo/configuracion';
import { VisorDocumento } from '../../compartido/visor-documento';
import {
  CasoGarantia,
  CierreGarantia,
  PropuestaGarantia,
  RESULTADOS,
  claseCaso,
  etiquetaCaso,
  hoy,
} from './garantias.modelo';

type Dialogo = 'abrir' | 'enviar' | 'cerrar';

/**
 * Casos de garantía del equipo (en su pestaña Soporte): abrirlo cuando TI no pudo solucionarlo, marcar
 * que ya está con el proveedor y registrar cómo volvió. Mientras está abierto, el equipo sigue asignado.
 */
@Component({
  selector: 'nx-garantias-equipo',
  imports: [
    DatePipe,
    FormsModule,
    Ver,
    NgIcon,
    HlmButtonImports,
    HlmDialogImports,
    HlmInputImports,
    HlmLabelImports,
    HlmTooltipImports,
    VisorDocumento,
  ],
  providers: [
    provideIcons({
      lucideCircleAlert,
      lucideCircleCheck,
      lucideFileText,
      lucidePackageCheck,
      lucideUpload,
      lucideShieldCheck,
      lucideTruck,
    }),
  ],
  template: `
    @if (casos().length > 0) {
      <section class="rounded-xl border bg-card p-5 shadow-xs">
        <h2 class="mb-4 flex items-center gap-2 font-semibold">
          <ng-icon name="lucideShieldCheck" class="text-muted-foreground" /><span
            >Garantía con el proveedor</span
          >
        </h2>
        <ul class="space-y-4">
          @for (c of casos(); track c.id) {
            <li class="rounded-lg border p-4">
              <div class="flex flex-wrap items-center gap-x-2 gap-y-1">
                <span
                  class="rounded-full px-2 py-0.5 text-[11px] font-semibold"
                  [class]="clase(c)"
                  >{{ textoCaso(c) }}</span
                >
                <span class="text-sm font-medium"
                  >{{ c.proveedor }}{{ c.numeroCaso ? ' · caso ' + c.numeroCaso : '' }}</span
                >
                <span class="text-xs text-muted-foreground">
                  reportado el {{ c.fechaReporte | date: 'd MMM yyyy' }} · {{ c.diasFuera }}
                  {{ c.diasFuera === 1 ? 'día' : 'días' }}
                  {{
                    c.etapa === 'ENVIADO'
                      ? 'con el proveedor'
                      : c.etapa === 'REPORTADO'
                        ? 'esperando al proveedor'
                        : c.fechaEnvio
                          ? 'fuera'
                          : 'hasta que lo atendieron'
                  }}
                </span>
              </div>
              @if (c.etapa !== 'CERRADO') {
                <ol class="mt-3 flex flex-wrap gap-1.5 text-xs">
                  <li
                    class="rounded-full bg-emerald-100 px-2 py-0.5 text-emerald-800 dark:bg-emerald-950 dark:text-emerald-300"
                  >
                    Reportado
                  </li>
                  <li
                    class="rounded-full px-2 py-0.5"
                    [class]="
                      c.etapa === 'ENVIADO'
                        ? 'bg-emerald-100 text-emerald-800 dark:bg-emerald-950 dark:text-emerald-300'
                        : 'bg-muted text-muted-foreground'
                    "
                  >
                    {{
                      c.etapa === 'ENVIADO'
                        ? 'Se lo llevó el proveedor · ' + (c.fechaEnvio | date: 'd MMM')
                        : 'En uso hasta que lo atiendan'
                    }}
                  </li>
                  <li class="rounded-full bg-muted px-2 py-0.5 text-muted-foreground">Atendido</li>
                </ol>
              }
              <dl class="mt-3 grid gap-2 text-sm sm:grid-cols-2">
                <div class="rounded-lg bg-muted/40 p-3">
                  <dt
                    class="text-[11px] font-medium tracking-wider text-muted-foreground uppercase"
                  >
                    Falla reportada
                  </dt>
                  <dd class="mt-0.5 whitespace-pre-line">{{ c.falla }}</dd>
                </div>
                @if (c.etapa === 'CERRADO') {
                  <div class="rounded-lg bg-muted/40 p-3">
                    <dt
                      class="text-[11px] font-medium tracking-wider text-muted-foreground uppercase"
                    >
                      Resultado · {{ c.fechaDevolucion | date: 'd MMM yyyy' }}
                    </dt>
                    <dd class="mt-0.5 whitespace-pre-line">
                      {{ c.detalleResultado ?? textoCaso(c) }}
                      @if (c.equipoReemplazo) {
                        <br /><span class="text-muted-foreground">Equipo nuevo: </span>
                        <a
                          class="font-mono font-medium text-primary hover:underline"
                          nxVer="equipo" [nxVerId]="c.equipoReemplazo"
                          >{{ c.equipoReemplazo }}</a
                        >
                      }
                    </dd>
                  </div>
                } @else if (c.contacto) {
                  <div class="rounded-lg bg-muted/40 p-3">
                    <dt
                      class="text-[11px] font-medium tracking-wider text-muted-foreground uppercase"
                    >
                      Contacto del proveedor
                    </dt>
                    <dd class="mt-0.5">{{ c.contacto }}</dd>
                  </div>
                }
              </dl>
              <!-- El formato de garantía del proveedor: se sube al cerrar o después, aunque el caso ya esté cerrado -->
              @if (c.tieneFormato || puedeGestionar()) {
                <div class="mt-3 flex flex-wrap items-center gap-2 text-sm">
                  @if (c.tieneFormato) {
                    <button
                      hlmBtn
                      size="sm"
                      variant="outline"
                      type="button"
                      (click)="verFormato(c)"
                    >
                      <ng-icon name="lucideFileText" />Ver formato de garantía
                    </button>
                  } @else if (c.etapa === 'CERRADO') {
                    <span class="text-xs font-medium text-amber-700 dark:text-amber-400"
                      >Falta el formato de garantía</span
                    >
                  }
                  @if (puedeGestionar()) {
                    <button
                      hlmBtn
                      size="sm"
                      variant="ghost"
                      type="button"
                      [disabled]="subiendoFormato() === c.id"
                      (click)="selectorFormato.click()"
                    >
                      <ng-icon name="lucideUpload" />{{
                        subiendoFormato() === c.id
                          ? 'Subiendo...'
                          : c.tieneFormato
                            ? 'Cambiar formato'
                            : 'Subir formato (PDF)'
                      }}
                    </button>
                    <input
                      #selectorFormato
                      type="file"
                      accept="application/pdf"
                      class="hidden"
                      (change)="elegirFormato(c, $event)"
                    />
                  }
                </div>
              }
              @if (c.etapa !== 'CERRADO' && puedeGestionar()) {
                <div class="mt-3 flex flex-wrap gap-2">
                  @if (c.etapa === 'REPORTADO') {
                    <button
                      hlmBtn
                      size="sm"
                      variant="outline"
                      hlmTooltip="El proveedor se llevó el equipo: pasa a En reparación (sigue asignado) y desde esa fecha se cuentan los días fuera"
                      (click)="abrirDialogo('enviar', c)"
                    >
                      <ng-icon name="lucideTruck" />Se lo llevó el proveedor
                    </button>
                  }
                  <button
                    hlmBtn
                    size="sm"
                    [hlmTooltip]="
                      c.etapa === 'REPORTADO'
                        ? 'Su técnico vino y lo atendió aquí: indica si lo reparó, lo reemplazó por uno nuevo o rechazó la garantía'
                        : 'El equipo volvió: indica si lo repararon, lo reemplazaron por uno nuevo o rechazaron la garantía'
                    "
                    (click)="abrirDialogo('cerrar', c)"
                  >
                    <ng-icon name="lucidePackageCheck" />{{
                      c.etapa === 'REPORTADO'
                        ? 'Su técnico lo atendió aquí'
                        : 'El proveedor lo devolvió'
                    }}
                  </button>
                </div>
                <p class="mt-2 text-xs text-muted-foreground">
                  {{
                    c.etapa === 'REPORTADO'
                      ? 'El usuario sigue usando el equipo. Si el técnico del proveedor viene y lo atiende, pulsa "Su técnico lo atendió aquí"; si se lo lleva, pulsa "Se lo llevó el proveedor".'
                      : 'Siguiente paso: cuando el proveedor lo devuelva, pulsa "El proveedor lo devolvió" e indica qué hizo.'
                  }}
                </p>
              }
            </li>
          }
        </ul>
      </section>
    }

    <hlm-dialog [state]="dialogo() ? 'open' : 'closed'" (closed)="dialogo.set(null)">
      <hlm-dialog-content
        *hlmDialogPortal="let ctx"
        class="max-h-[90vh] overflow-y-auto sm:max-w-lg"
      >
        @switch (dialogo()) {
          @case ('abrir') {
            <form class="space-y-4" (ngSubmit)="abrirCaso()">
              <hlm-dialog-header>
                <h3 hlmDialogTitle>Enviar a garantía</h3>
                <p hlmDialogDescription>
                  El usuario sigue usando el equipo hasta que el técnico del proveedor lo atienda.
                  Si el proveedor se lo lleva, lo indicas después y recién pasa a "En reparación".
                </p>
              </hlm-dialog-header>
              @if (propuesta(); as p) {
                @if (p.garantiaHasta) {
                  <p
                    class="flex items-center gap-2 rounded-lg px-3 py-2 text-sm"
                    [class]="
                      p.garantiaVigente
                        ? 'bg-emerald-50 text-emerald-800 dark:bg-emerald-950/40 dark:text-emerald-300'
                        : 'bg-red-50 text-red-800 dark:bg-red-950/40 dark:text-red-300'
                    "
                  >
                    <ng-icon
                      [name]="p.garantiaVigente ? 'lucideCircleCheck' : 'lucideCircleAlert'"
                    />
                    Garantía {{ p.garantiaVigente ? 'vigente' : 'vencida' }}
                    {{ p.garantiaVigente ? 'hasta' : 'el' }}
                    {{ p.garantiaHasta | date: 'dd/MM/yyyy'
                    }}{{ p.compra ? ' · según la compra ' + p.compra : '' }}
                  </p>
                } @else {
                  <p class="rounded-lg bg-muted/50 px-3 py-2 text-sm text-muted-foreground">
                    El equipo no tiene registrada una compra con garantía: revisa que la cubra.
                  </p>
                }
              }
              <div class="grid gap-4 sm:grid-cols-2">
                <div class="space-y-1.5">
                  <label hlmLabel for="g-proveedor">Proveedor</label>
                  <input
                    hlmInput
                    id="g-proveedor"
                    name="proveedor"
                    class="w-full"
                    maxlength="255"
                    [(ngModel)]="proveedor"
                  />
                  @if (errores()['proveedor']) {
                    <p class="text-sm text-destructive">{{ errores()['proveedor'] }}</p>
                  }
                </div>
                <div class="space-y-1.5">
                  <label hlmLabel for="g-caso">N° de caso del proveedor</label>
                  <input
                    hlmInput
                    id="g-caso"
                    name="numeroCaso"
                    class="w-full"
                    maxlength="100"
                    placeholder="Si ya te lo dieron"
                    [(ngModel)]="numeroCaso"
                  />
                </div>
                <div class="space-y-1.5">
                  <label hlmLabel for="g-contacto">Contacto del proveedor</label>
                  <input
                    hlmInput
                    id="g-contacto"
                    name="contacto"
                    class="w-full"
                    maxlength="255"
                    [(ngModel)]="contacto"
                  />
                </div>
                <div class="space-y-1.5">
                  <label hlmLabel for="g-fecha">Fecha de reporte</label>
                  <input
                    hlmInput
                    id="g-fecha"
                    name="fechaReporte"
                    type="date"
                    class="w-full"
                    [max]="hoy"
                    [(ngModel)]="fecha"
                  />
                  @if (errores()['fechaReporte']) {
                    <p class="text-sm text-destructive">{{ errores()['fechaReporte'] }}</p>
                  }
                </div>
              </div>
              <div class="space-y-1.5">
                <label hlmLabel for="g-falla">Falla reportada</label>
                <textarea
                  hlmInput
                  id="g-falla"
                  name="falla"
                  rows="3"
                  maxlength="2000"
                  class="min-h-20 w-full py-2"
                  placeholder="Qué tiene el equipo y qué se probó"
                  [(ngModel)]="falla"
                ></textarea>
                @if (errores()['falla']) {
                  <p class="text-sm text-destructive">{{ errores()['falla'] }}</p>
                }
              </div>
              @if (errores()['general']) {
                <p class="text-sm text-destructive">{{ errores()['general'] }}</p>
              }
              <hlm-dialog-footer>
                <button hlmBtn type="button" variant="outline" (click)="dialogo.set(null)">
                  Cancelar
                </button>
                <button hlmBtn type="submit" [disabled]="guardando()">
                  {{ guardando() ? 'Guardando...' : 'Abrir caso' }}
                </button>
              </hlm-dialog-footer>
            </form>
          }
          @case ('enviar') {
            <form class="space-y-4" (ngSubmit)="enviar()">
              <hlm-dialog-header>
                <h3 hlmDialogTitle>El proveedor se llevó el equipo</h3>
                <p hlmDialogDescription>
                  Pasa a "En reparación" (sigue asignado a su persona) y desde esta fecha se cuentan
                  los días que está fuera.
                </p>
              </hlm-dialog-header>
              <div class="grid gap-4 sm:grid-cols-2">
                <div class="space-y-1.5">
                  <label hlmLabel for="g-envio">Fecha de envío</label>
                  <input
                    hlmInput
                    id="g-envio"
                    name="fechaEnvio"
                    type="date"
                    class="w-full"
                    [max]="hoy"
                    [(ngModel)]="fecha"
                  />
                  @if (errores()['fechaEnvio']) {
                    <p class="text-sm text-destructive">{{ errores()['fechaEnvio'] }}</p>
                  }
                </div>
                <div class="space-y-1.5">
                  <label hlmLabel for="g-caso-envio">N° de caso del proveedor</label>
                  <input
                    hlmInput
                    id="g-caso-envio"
                    name="numeroCaso"
                    class="w-full"
                    maxlength="100"
                    [(ngModel)]="numeroCaso"
                  />
                </div>
              </div>
              <hlm-dialog-footer>
                <button hlmBtn type="button" variant="outline" (click)="dialogo.set(null)">
                  Cancelar
                </button>
                <button hlmBtn type="submit" [disabled]="guardando()">
                  {{ guardando() ? 'Guardando...' : 'Guardar' }}
                </button>
              </hlm-dialog-footer>
            </form>
          }
          @case ('cerrar') {
            <form class="space-y-4" (ngSubmit)="cerrar()">
              <hlm-dialog-header>
                <h3 hlmDialogTitle>
                  {{
                    casoActual()?.etapa === 'REPORTADO'
                      ? 'El técnico del proveedor lo atendió'
                      : 'El proveedor devolvió el equipo'
                  }}
                </h3>
                <p hlmDialogDescription>¿Qué hizo el proveedor con el equipo?</p>
              </hlm-dialog-header>
              <div class="grid gap-2">
                @for (r of resultados; track r.valor) {
                  <label
                    class="flex cursor-pointer items-start gap-3 rounded-lg border p-3"
                    [class.border-primary]="resultado() === r.valor"
                  >
                    <input
                      type="radio"
                      name="resultado"
                      class="mt-1 accent-primary"
                      [value]="r.valor"
                      [checked]="resultado() === r.valor"
                      (change)="resultado.set(r.valor)"
                    />
                    <span
                      ><span class="block text-sm font-medium">{{ r.titulo }}</span
                      ><span class="block text-xs text-muted-foreground">{{ r.ayuda }}</span></span
                    >
                  </label>
                }
                @if (errores()['resultado']) {
                  <p class="text-sm text-destructive">{{ errores()['resultado'] }}</p>
                }
              </div>
              @if (resultado() === 'REEMPLAZADO') {
                <div class="space-y-1.5">
                  <label hlmLabel for="g-serie">N° de serie del equipo nuevo</label>
                  <input
                    hlmInput
                    id="g-serie"
                    name="numeroSerieNuevo"
                    class="w-full"
                    maxlength="255"
                    [(ngModel)]="serieNueva"
                  />
                  @if (errores()['numeroSerieNuevo'] || errores()['numeroSerie']) {
                    <p class="text-sm text-destructive">
                      {{ errores()['numeroSerieNuevo'] ?? errores()['numeroSerie'] }}
                    </p>
                  } @else {
                    <p class="text-xs text-muted-foreground">
                      Se registra con los mismos datos y la siguiente etiqueta. Si este estaba
                      asignado, se devuelve con su acta y luego asignas el nuevo a la misma persona.
                    </p>
                  }
                </div>
              }
              <div class="space-y-1.5">
                <label hlmLabel for="g-devolucion">Fecha de devolución</label>
                <input
                  hlmInput
                  id="g-devolucion"
                  name="fechaDevolucion"
                  type="date"
                  class="w-full sm:w-48"
                  [max]="hoy"
                  [(ngModel)]="fecha"
                />
                @if (errores()['fechaDevolucion']) {
                  <p class="text-sm text-destructive">{{ errores()['fechaDevolucion'] }}</p>
                }
              </div>
              <div class="space-y-1.5">
                <label hlmLabel for="g-detalle">Detalle</label>
                <textarea
                  hlmInput
                  id="g-detalle"
                  name="detalle"
                  rows="2"
                  maxlength="2000"
                  class="min-h-16 w-full py-2"
                  placeholder="Qué le hicieron o por qué lo rechazaron"
                  [(ngModel)]="detalle"
                ></textarea>
              </div>
              <div class="space-y-1.5">
                <label hlmLabel for="g-formato">Formato de garantía (PDF, opcional)</label>
                <input
                  hlmInput
                  id="g-formato"
                  type="file"
                  accept="application/pdf"
                  class="w-full py-1.5"
                  (change)="formatoAlCerrar.set($any($event.target).files?.[0] ?? null)"
                />
                <p class="text-xs text-muted-foreground">
                  El que entrega el proveedor. Si aún no lo tienes, lo subes después desde el caso.
                </p>
              </div>
              <hlm-dialog-footer>
                <button hlmBtn type="button" variant="outline" (click)="dialogo.set(null)">
                  Cancelar
                </button>
                <button hlmBtn type="submit" [disabled]="guardando()">
                  {{ guardando() ? 'Guardando...' : 'Cerrar caso' }}
                </button>
              </hlm-dialog-footer>
            </form>
          }
        }
      </hlm-dialog-content>
    </hlm-dialog>

    <nx-visor-documento
      [url]="formatoAbierto()?.url ?? null"
      [titulo]="formatoAbierto()?.titulo ?? null"
      (cerrar)="formatoAbierto.set(null)"
    />
  `,
})
export class GarantiasEquipo implements OnInit {
  readonly etiqueta = input.required<string>();
  /** Quien puede cambiar el estado del equipo: abre, envía y cierra casos */
  readonly puedeGestionar = input(false);
  /** Cada vez que sube, abre el formulario "Enviar a garantía" (el botón de la ficha) */
  readonly pedirApertura = input(0);
  /** El caso cambió el estado del equipo: la ficha se vuelve a cargar */
  readonly cambio = output<void>();

  private readonly http = inject(ApiService);
  private readonly router = inject(Router);

  protected readonly resultados = RESULTADOS;
  protected readonly clase = claseCaso;
  protected readonly textoCaso = etiquetaCaso;
  protected hoy = hoy();

  readonly casos = signal<CasoGarantia[]>([]);
  readonly propuesta = signal<PropuestaGarantia | null>(null);
  readonly dialogo = signal<Dialogo | null>(null);
  readonly casoActual = signal<CasoGarantia | null>(null);
  readonly guardando = signal(false);
  readonly errores = signal<Record<string, string>>({});

  readonly proveedor = signal('');
  readonly contacto = signal('');
  readonly numeroCaso = signal('');
  readonly falla = signal('');
  readonly fecha = signal(hoy());
  readonly resultado = signal<string | null>(null);
  readonly serieNueva = signal('');
  readonly detalle = signal('');
  /** El PDF del formato elegido al cerrar: se sube apenas se cierra el caso */
  readonly formatoAlCerrar = signal<File | null>(null);
  /** El caso cuyo formato se está subiendo */
  readonly subiendoFormato = signal<number | null>(null);
  readonly formatoAbierto = signal<{ url: string; titulo: string } | null>(null);
  private readonly apiUrl = inject(CONFIGURACION).apiUrl;

  constructor() {
    effect(() => {
      if (this.pedirApertura() > 0 && this.puedeGestionar()) {
        void this.abrirApertura();
      }
    });
  }

  private get url(): string {
    return `/api/inventario/equipos/${encodeURIComponent(this.etiqueta())}/garantias`;
  }

  async ngOnInit(): Promise<void> {
    await this.cargar();
  }

  /** ¿Tiene un caso abierto? (la ficha no ofrece abrir otro) */
  tieneAbierto(): boolean {
    return this.casos().some((c) => c.etapa !== 'CERRADO');
  }

  private async cargar(): Promise<void> {
    try {
      this.casos.set(await this.http.get<CasoGarantia[]>(this.url));
    } catch (error) {
      avisos.error(error);
    }
  }

  private limpiar(): void {
    this.errores.set({});
    this.hoy = hoy();
    this.fecha.set(this.hoy);
  }

  async abrirApertura(): Promise<void> {
    // Con un caso abierto no se abre otro (aunque se llegue con ?garantia=1 de un enlace viejo)
    await this.cargar();
    if (this.tieneAbierto()) {
      avisos.error(
        'Este equipo ya tiene un caso de garantía abierto: ciérralo cuando el proveedor lo devuelva.',
      );
      return;
    }
    this.limpiar();
    this.proveedor.set('');
    this.contacto.set('');
    this.numeroCaso.set('');
    this.falla.set('');
    this.propuesta.set(null);
    this.dialogo.set('abrir');
    try {
      const p = await this.http.get<PropuestaGarantia>(`${this.url}/propuesta`);
      this.propuesta.set(p);
      this.proveedor.update((actual) => actual || p.proveedor || '');
      this.contacto.update((actual) => actual || p.contacto || '');
    } catch {
      this.propuesta.set(null);
    }
  }

  abrirDialogo(dialogo: Dialogo, caso: CasoGarantia): void {
    this.limpiar();
    this.casoActual.set(caso);
    this.numeroCaso.set(caso.numeroCaso ?? '');
    this.resultado.set(null);
    this.serieNueva.set('');
    this.detalle.set('');
    this.formatoAlCerrar.set(null);
    this.dialogo.set(dialogo);
  }

  async abrirCaso(): Promise<void> {
    await this.guardar(async () => {
      await this.http.post<CasoGarantia>(this.url, {
        proveedor: this.proveedor(),
        contacto: this.contacto() || null,
        numeroCaso: this.numeroCaso() || null,
        falla: this.falla(),
        fechaReporte: this.fecha() || null,
      });
      avisos.exito('Caso de garantía abierto: el equipo quedó en reparación.');
    });
  }

  async enviar(): Promise<void> {
    await this.guardar(async () => {
      await this.http.post<CasoGarantia>(
        `/api/inventario/garantias/${this.casoActual()!.id}/enviar`,
        {
          fechaEnvio: this.fecha() || null,
          numeroCaso: this.numeroCaso() || null,
        },
      );
      avisos.exito('Marcado como enviado al proveedor.');
    });
  }

  verFormato(caso: CasoGarantia): void {
    this.formatoAbierto.set({
      url: `${this.apiUrl}/api/inventario/garantias/${caso.id}/formato`,
      titulo: `Formato de garantía · ${caso.proveedor}${caso.numeroCaso ? ' · caso ' + caso.numeroCaso : ''}`,
    });
  }

  async elegirFormato(caso: CasoGarantia, evento: Event): Promise<void> {
    const entrada = evento.target as HTMLInputElement;
    const archivo = entrada.files?.[0];
    entrada.value = '';
    if (!archivo) {
      return;
    }
    this.subiendoFormato.set(caso.id);
    try {
      await this.subirFormato(caso.id, archivo);
      avisos.exito('Formato de garantía guardado.');
      await this.cargar();
    } catch (error) {
      avisos.error(this.errorDeArchivo(error));
    } finally {
      this.subiendoFormato.set(null);
    }
  }

  private subirFormato(casoId: number, archivo: File): Promise<CasoGarantia> {
    const datos = new FormData();
    datos.append('archivo', archivo);
    return this.http.post<CasoGarantia>(`/api/inventario/garantias/${casoId}/formato`, datos);
  }

  /** El motivo exacto (no es PDF, pesa mucho) viene en el campo "archivo" */
  private errorDeArchivo(error: unknown): ErrorApi {
    const api = ErrorApi.desde(error);
    return api.errores['archivo'] ? new ErrorApi(api.estado, api.errores['archivo']) : api;
  }

  async cerrar(): Promise<void> {
    await this.guardar(async () => {
      const cierre = await this.http.post<CierreGarantia>(
        `/api/inventario/garantias/${this.casoActual()!.id}/cerrar`,
        {
          resultado: this.resultado(),
          fechaDevolucion: this.fecha() || null,
          detalle: this.detalle() || null,
          numeroSerieNuevo: this.resultado() === 'REEMPLAZADO' ? this.serieNueva() : null,
        },
      );
      // El caso ya quedó cerrado: si el PDF no sube, se avisa y se sube después desde el caso
      const formato = this.formatoAlCerrar();
      if (formato) {
        await this.subirFormato(cierre.caso.id, formato).catch((error) =>
          avisos.error(this.errorDeArchivo(error)),
        );
      }
      if (cierre.equipoNuevo && cierre.personaId) {
        avisos.exito(
          `Se registró ${cierre.equipoNuevo}. Asígnaselo a la misma persona para generar su acta.`,
        );
        await this.router.navigate(['/inventario/asignaciones/nueva'], {
          queryParams: {
            equipo: cierre.equipoNuevo,
            persona: cierre.personaBusqueda,
            personaId: cierre.personaId,
            tipo: 'CAMBIO_EQUIPO',
          },
        });
      } else if (cierre.equipoNuevo) {
        avisos.exito(`Se registró ${cierre.equipoNuevo} como disponible.`);
        await this.router.navigate(['/inventario/equipos', cierre.equipoNuevo]);
      } else {
        avisos.exito('Caso de garantía cerrado.');
      }
    });
  }

  /** Guarda, vuelve a cargar los casos y avisa a la ficha (el equipo cambió de estado) */
  private async guardar(accion: () => Promise<void>): Promise<void> {
    this.errores.set({});
    this.guardando.set(true);
    try {
      await accion();
      this.dialogo.set(null);
      await this.cargar();
      this.cambio.emit();
    } catch (error) {
      const api = ErrorApi.desde(error);
      if (api.estado === 422 && Object.keys(api.errores).length) {
        this.errores.set(api.errores);
        if (api.errores['general'] && this.dialogo() !== 'abrir') {
          avisos.error(api);
        }
      } else {
        avisos.error(api);
      }
    } finally {
      this.guardando.set(false);
    }
  }
}
