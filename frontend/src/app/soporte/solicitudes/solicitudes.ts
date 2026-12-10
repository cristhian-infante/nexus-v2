import { DatePipe } from '@angular/common';
import { Component, computed, effect, inject, input, signal, untracked } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { RouterLink } from '@angular/router';
import { NgIcon, provideIcons } from '@ng-icons/core';
import {
  lucideCheck,
  lucideCircle,
  lucideCircleCheck,
  lucideCircleCheckBig,
  lucideClipboardCheck,
  lucideClipboardList,
  lucideClock,
  lucideFileText,
  lucideHand,
  lucideHourglass,
  lucideInfo,
  lucideList,
  lucidePlus,
  lucideSettings2,
  lucideTriangleAlert,
  lucideX,
} from '@ng-icons/lucide';
import { HlmButtonImports } from '@spartan-ng/helm/button';
import { HlmDialogImports } from '@spartan-ng/helm/dialog';
import { HlmPopoverImports } from '@spartan-ng/helm/popover';
import { HlmLabelImports } from '@spartan-ng/helm/label';
import { HlmTextareaImports } from '@spartan-ng/helm/textarea';
import { HlmInputImports } from '@spartan-ng/helm/input';
import { HlmTableImports } from '@spartan-ng/helm/table';
import { FiltroMultiple } from '../../compartido/filtro-multiple';
import { PanelFiltros } from '../../compartido/panel-filtros';
import { ListadoServidor } from '../../compartido/listado';
import { OrdenColumna } from '../../compartido/orden-columna';
import { Paginacion } from '../../compartido/paginacion';
import { ApiService, ErrorApi, Pagina } from '../../nucleo/api.service';
import { avisos } from '../../nucleo/avisos';
import { SesionService } from '../../nucleo/sesion.service';
import { EstadoSolicitudInsignia } from './estado-solicitud';
import {
  API_SOLICITUDES,
  Bandeja,
  FilaSolicitud,
  MINUTOS_ESPERA_LARGA,
  Vista,
  fechaCorta,
  mismaPersona,
  pasosAvance,
  textoAvance,
  textoEspera,
} from './solicitudes.modelo';
import { conMarca } from '../../nucleo/marca';
import { conservarEnUrl } from '../../compartido/listado-en-url';

interface Tarjeta {
  clave: Vista;
  titulo: string;
  valor: number;
  /** Debajo del título: qué cuenta, en pocas palabras */
  ayuda: string;
  /** Lo urgente, en rojo en vez de la ayuda ("2 hace más de 2 días") */
  alerta?: string;
  /** Qué muestra la tarjeta, explicado (el botón ⓘ) */
  explicacion: string;
  icono: string;
  color: string;
}

/** Qué dice la tabla vacía en cada bandeja */
const SIN_SOLICITUDES: Record<Vista, string> = {
  por_aprobar: 'No tienes solicitudes por aprobar.',
  mias: 'No tienes solicitudes en curso.',
  completadas: 'No hay solicitudes completadas.',
  esperan: 'Ninguna solicitud espera aprobación.',
  sin_aprobador: 'Todas las solicitudes tienen quién las apruebe.',
  ti: 'No hay solicitudes aprobadas esperando a TI.',
  en_atencion: 'Ninguna solicitud está en atención.',
  todas: 'No hay solicitudes.',
};

/**
 * Bandeja de solicitudes (Index de v1). Cada tarjeta es una bandeja: te toca aprobar, mis solicitudes y completadas
 * para todos; para TI además las que esperan aprobación, las que no tienen aprobador, por atender, en atención y
 * todas. La vista viaja en la URL (?vista=...) para que los avisos y enlaces lleguen a la correcta. La lista de
 * Microsoft se importa desde Carga inicial.
 */
@Component({
  selector: 'nx-solicitudes',
  imports: [
    DatePipe,
    FormsModule,
    RouterLink,
    NgIcon,
    HlmButtonImports,
    HlmDialogImports,
    HlmPopoverImports,
    HlmInputImports,
    HlmLabelImports,
    HlmTableImports,
    HlmTextareaImports,
    FiltroMultiple,
    PanelFiltros,
    Paginacion,
    EstadoSolicitudInsignia,
    OrdenColumna,
  ],
  providers: [
    provideIcons({
      lucideCheck,
      lucideCircle,
      lucideCircleCheck,
      lucideCircleCheckBig,
      lucideClipboardCheck,
      lucideClipboardList,
      lucideClock,
      lucideFileText,
      lucideHand,
      lucideHourglass,
      lucideInfo,
      lucideList,
      lucidePlus,
      lucideSettings2,
      lucideTriangleAlert,
      lucideX,
    }),
  ],
  template: `
    <div class="flex flex-col gap-5">
      <div class="flex flex-col gap-3 md:flex-row md:items-end md:justify-between">
        <div>
          <h1 class="text-2xl font-bold tracking-tight">Solicitudes de accesos y equipos</h1>
          <p class="text-sm text-muted-foreground">
            Correo, SIGA, SAP, cuentas de IA y equipos. Aprueba el gerente de quien pide según
            RR.HH. (antes el primer filtro, si el área lo tiene); luego atiende TI.
          </p>
        </div>
        <div class="flex items-center gap-2">
          @if (sesion.puede('soporte.solicitudes.configurar')) {
            <a hlmBtn variant="outline" routerLink="/soporte/solicitudes/areas"
              ><ng-icon name="lucideSettings2" class="mr-1.5" /> Áreas y aprobadores</a
            >
          }
          @if (sesion.puede('soporte.solicitudes.crear')) {
            <a hlmBtn class="nx-fab" routerLink="/soporte/solicitudes/nueva"
              ><ng-icon name="lucidePlus" /><span>Nueva solicitud</span></a
            >
          }
        </div>
      </div>

      @if (bandeja(); as b) {
        <div
          class="grid grid-cols-2 gap-3"
          [class]="b.esTi ? 'md:grid-cols-4' : 'sm:grid-cols-3 lg:max-w-3xl'"
        >
          @for (t of tarjetas(); track t.clave) {
            <div class="relative min-w-0">
              <a
                [routerLink]="[]"
                [queryParams]="{ vista: t.clave }"
                class="flex h-full w-full items-center gap-3 rounded-xl border bg-card p-4 shadow-xs transition"
                [class]="
                  b.vista === t.clave
                    ? 'border-primary ring-2 ring-primary/15'
                    : 'hover:border-primary/40 hover:shadow-sm'
                "
                [attr.aria-current]="b.vista === t.clave ? 'page' : null"
              >
                <span
                  class="flex size-10 shrink-0 items-center justify-center rounded-lg"
                  [class]="t.color"
                  ><ng-icon [name]="t.icono" size="20"
                /></span>
                <span class="min-w-0 pr-5">
                  <span class="flex flex-col sm:flex-row sm:items-baseline sm:gap-2">
                    <span class="text-2xl leading-none font-bold tabular-nums">{{ t.valor }}</span>
                    <span
                      class="mt-1 text-xs leading-tight font-medium sm:mt-0 sm:truncate sm:text-sm"
                      >{{ t.titulo }}</span
                    >
                  </span>
                  @if (t.alerta) {
                    <span
                      class="mt-1 block truncate text-xs font-medium text-red-600 dark:text-red-400"
                      >{{ t.alerta }}</span
                    >
                  } @else {
                    <span class="mt-1 hidden truncate text-xs text-muted-foreground sm:block">{{
                      t.ayuda
                    }}</span>
                  }
                </span>
              </a>
              <hlm-popover sideOffset="6" align="end" class="absolute top-1.5 right-1.5">
                <button
                  hlmPopoverTrigger
                  type="button"
                  class="grid size-6 place-items-center rounded-full text-muted-foreground transition hover:bg-muted hover:text-foreground"
                  [attr.aria-label]="'Qué es ' + t.titulo"
                >
                  <ng-icon name="lucideInfo" size="14" />
                </button>
                <hlm-popover-content class="w-64 p-3 text-sm" *hlmPopoverPortal="let ctx">
                  <p class="font-semibold">{{ t.titulo }}</p>
                  <p class="mt-1 text-muted-foreground">{{ t.explicacion }}</p>
                </hlm-popover-content>
              </hlm-popover>
            </div>
          }
        </div>
      }

      @if (acotado(); as a) {
        <div
          class="flex flex-wrap items-center gap-2 rounded-lg border border-sky-200 bg-sky-50 px-3 py-2 text-sm text-sky-900 dark:border-sky-900 dark:bg-sky-950/40 dark:text-sky-200"
        >
          <span class="font-medium">Mostrando:</span> {{ a.etiqueta }}
          <button
            type="button"
            class="ml-auto text-xs font-medium underline-offset-2 hover:underline"
            (click)="sinAcotar.set(true)"
          >
            Quitar
          </button>
        </div>
      }
      <div class="flex flex-col gap-2 sm:flex-row sm:items-center">
        <input
          hlmInput
          class="w-full sm:max-w-md"
          placeholder="Buscar por código (SOL-12), persona o quién la pidió..."
          [value]="listado.busqueda()"
          (input)="listado.buscar($any($event.target).value)"
        />
        <nx-panel-filtros>
          <nx-filtro-multiple
            titulo="Estado"
            [opciones]="opcionesEstado()"
            [seleccion]="estados()"
            (seleccionChange)="filtrarEstados($event)"
          />
        </nx-panel-filtros>
      </div>

      <div hlmTableContainer class="rounded-xl border">
        <table hlmTable>
          <thead hlmTHead>
            <tr hlmTr>
              <th hlmTh nxOrden="persona" [listado]="listado">Solicitud</th>
              <th hlmTh nxOrden="estado" [listado]="listado">Avance</th>
              <th hlmTh nxOrden="enviada" [listado]="listado" class="w-28">Enviada</th>
              @if (hayParaAprobar()) {
                <th hlmTh class="w-px"><span class="sr-only">Aprobar o rechazar</span></th>
              }
            </tr>
          </thead>
          <tbody hlmTBody>
            @for (s of filas(); track s.id) {
              <tr hlmTr>
                <td hlmTd>
                  <a
                    [routerLink]="['/soporte/solicitudes', s.id]"
                    class="group flex max-w-[30rem] items-center gap-3"
                  >
                    <span
                      class="flex size-9 shrink-0 items-center justify-center rounded-lg bg-primary/10 text-primary"
                      ><ng-icon name="lucideFileText" size="18"
                    /></span>
                    <div class="min-w-0">
                      <div
                        class="truncate font-medium group-hover:text-primary"
                        [title]="s.resumen"
                      >
                        {{ s.resumen }}
                      </div>
                      <div
                        class="mt-0.5 flex min-w-0 items-center gap-1.5 text-xs text-muted-foreground"
                      >
                        <span
                          class="shrink-0 rounded bg-muted px-1.5 py-px font-mono text-[11px] font-medium whitespace-nowrap text-foreground/80"
                          >{{ s.codigo }}</span
                        >
                        <span class="truncate">
                          para <span class="text-foreground/80">{{ s.personaNombre }}</span>
                          @if (s.solicitante && !mismaPersona(s.solicitante, s.personaNombre)) {
                            · pidió {{ s.solicitante }}
                          }
                          @if (s.area) {
                            · {{ s.area }}
                          }
                        </span>
                      </div>
                    </div>
                  </a>
                </td>
                <td hlmTd>
                  @let pasos = pasosAvance(s);
                  @let falta = textoAvance(s);
                  @if (pasos.length) {
                    <div
                      class="flex items-center gap-1 text-[11px]"
                      [attr.aria-label]="'Estado: ' + s.estadoEtiqueta"
                    >
                      @for (p of pasos; track p.nombre; let ultimo = $last) {
                        <span
                          class="inline-flex items-center gap-1 whitespace-nowrap"
                          [class]="
                            p.estado === 'hecho'
                              ? 'text-emerald-600'
                              : p.estado === 'actual'
                                ? p.nombre === 'TI'
                                  ? 'font-semibold text-primary'
                                  : 'font-semibold text-amber-600'
                                : 'text-muted-foreground'
                          "
                        >
                          <ng-icon
                            [name]="
                              p.estado === 'hecho'
                                ? 'lucideCircleCheck'
                                : p.estado === 'actual'
                                  ? 'lucideClock'
                                  : 'lucideCircle'
                            "
                            size="13"
                          />
                          {{ p.nombre }}
                        </span>
                        @if (!ultimo) {
                          <span
                            class="h-px w-3 shrink-0"
                            [class]="p.estado === 'hecho' ? 'bg-emerald-500/60' : 'bg-border'"
                          ></span>
                        }
                      }
                    </div>
                    <div class="mt-1 truncate text-sm">
                      @if (falta.quien) {
                        Espera a <span class="font-medium">{{ falta.quien }}</span>
                        <span class="ml-1 text-muted-foreground">{{ falta.texto }}</span>
                      } @else {
                        <span [class]="s.estado === 'completada' ? 'text-muted-foreground' : ''">{{
                          falta.texto
                        }}</span>
                      }
                      @if (s.esperaDesde && s.minutosEspera !== null) {
                        <span
                          class="ml-1.5 text-xs"
                          [class]="
                            s.minutosEspera >= esperaLarga
                              ? 'font-semibold text-red-600 dark:text-red-400'
                              : 'text-muted-foreground'
                          "
                          [title]="
                            'Espera desde el ' +
                            (s.esperaDesde | date: 'dd/MM/yyyy HH:mm') +
                            ' (en horario de oficina)'
                          "
                          >· {{ textoEspera(s.minutosEspera) }}</span
                        >
                      }
                    </div>
                  } @else {
                    <nx-estado-solicitud [estado]="s.estado" [etiqueta]="s.estadoEtiqueta" />
                    @if (falta.texto) {
                      <div class="mt-1 text-xs text-muted-foreground">{{ falta.texto }}</div>
                    }
                  }
                </td>
                <td
                  hlmTd
                  class="text-xs whitespace-nowrap text-muted-foreground"
                  [title]="s.creadaEn | date: 'dd/MM/yyyy HH:mm'"
                >
                  {{ fechaCorta(s.creadaEn) }}
                </td>
                @if (hayParaAprobar()) {
                  <td hlmTd class="text-right">
                    @if (s.puedoAprobar) {
                      <div class="flex justify-end gap-1.5">
                        <button
                          hlmBtn
                          size="icon-sm"
                          variant="outline"
                          [attr.aria-label]="'Rechazar ' + s.codigo"
                          title="Rechazar"
                          (click)="abrir('rechazar', s)"
                        >
                          <ng-icon name="lucideX" />
                        </button>
                        <button
                          hlmBtn
                          size="icon-sm"
                          class="bg-emerald-600 text-white hover:bg-emerald-700"
                          [attr.aria-label]="'Aprobar ' + s.codigo"
                          title="Aprobar"
                          (click)="abrir('aprobar', s)"
                        >
                          <ng-icon name="lucideCheck" />
                        </button>
                      </div>
                    }
                  </td>
                }
              </tr>
            } @empty {
              <tr hlmTr>
                <td
                  hlmTd
                  [attr.colspan]="hayParaAprobar() ? 4 : 3"
                  class="py-8 text-center text-muted-foreground"
                  [attr.aria-busy]="listado.cargando()"
                >
                  {{
                    listado.cargando() ? 'Cargando...' : sinSolicitudes[bandeja()?.vista ?? 'todas']
                  }}
                </td>
              </tr>
            }
          </tbody>
        </table>
      </div>
      @if (bandeja()) {
        <nx-paginacion
          [pagina]="listado.pagina()"
          [ultimaPagina]="listado.ultimaPagina()"
          [total]="listado.total()"
          (cambiar)="listado.irA($event)"
        />
      }
    </div>

    <!-- Aprobar o rechazar sin abrir la solicitud -->
    <hlm-dialog [state]="dialogo() ? 'open' : 'closed'" (closed)="cerrarDialogo()">
      <hlm-dialog-content *hlmDialogPortal="let ctx" class="sm:max-w-lg">
        @if (dialogo(); as d) {
          <form class="space-y-4" (ngSubmit)="confirmar()">
            <hlm-dialog-header>
              <h3 hlmDialogTitle>
                {{ d.accion === 'aprobar' ? 'Aprobar' : 'Rechazar' }} {{ d.fila.codigo }}
              </h3>
              <p hlmDialogDescription>
                {{ d.fila.resumen }} para {{ d.fila.personaNombre }}.
                {{
                  d.accion === 'aprobar'
                    ? siguientePaso(d.fila)
                    : 'Quien la pidió verá el motivo: dile qué corregir o por qué no procede.'
                }}
              </p>
            </hlm-dialog-header>
            <div class="grid gap-1.5">
              <label hlmLabel for="texto-bandeja">{{
                d.accion === 'aprobar' ? 'Comentario (opcional)' : 'Motivo'
              }}</label>
              <textarea
                hlmTextarea
                id="texto-bandeja"
                name="texto"
                class="w-full"
                rows="3"
                maxlength="1000"
                [disabled]="ocupado()"
                [(ngModel)]="texto"
              ></textarea>
              @if (errorDialogo()) {
                <p class="text-sm text-destructive">{{ errorDialogo() }}</p>
              }
            </div>
            <hlm-dialog-footer>
              <button
                hlmBtn
                type="button"
                variant="outline"
                [disabled]="ocupado()"
                (click)="cerrarDialogo()"
              >
                Volver
              </button>
              @if (d.accion === 'aprobar') {
                <button
                  hlmBtn
                  type="submit"
                  class="bg-emerald-600 text-white hover:bg-emerald-700"
                  [disabled]="ocupado()"
                >
                  {{ ocupado() ? 'Guardando...' : 'Aprobar' }}
                </button>
              } @else {
                <button
                  hlmBtn
                  type="submit"
                  variant="destructive"
                  [disabled]="ocupado() || texto.trim().length < 5"
                >
                  {{ ocupado() ? 'Guardando...' : 'Rechazar solicitud' }}
                </button>
              }
            </hlm-dialog-footer>
          </form>
        }
      </hlm-dialog-content>
    </hlm-dialog>
  `,
})
export class Solicitudes {
  /** De la URL: ?vista=mias|por_aprobar|ti|todas (sin ella, el servidor elige la que corresponde) */
  readonly vista = input<string>();
  /** Desde los indicadores del dashboard: ?area=, ?dias= y ?etiqueta= (lo que se muestra arriba para poder quitarlo) */
  readonly areaPedida = input<string | undefined>(undefined, { alias: 'area' });
  readonly diasPedidos = input<string | undefined>(undefined, { alias: 'dias' });
  readonly etiquetaPedida = input<string | undefined>(undefined, { alias: 'etiqueta' });
  /** Se quitó el filtro del dashboard */
  readonly sinAcotar = signal(false);
  readonly acotado = computed(() =>
    !this.sinAcotar() && (this.areaPedida() || this.diasPedidos())
      ? {
          area: this.areaPedida(),
          dias: this.diasPedidos(),
          etiqueta: this.etiquetaPedida() ?? 'Desde el dashboard',
        }
      : null,
  );

  private readonly http = inject(ApiService);
  protected readonly sesion = inject(SesionService);
  protected readonly pasosAvance = pasosAvance;
  protected readonly textoAvance = textoAvance;
  protected readonly fechaCorta = fechaCorta;
  protected readonly mismaPersona = mismaPersona;
  protected readonly textoEspera = textoEspera;
  protected readonly esperaLarga = MINUTOS_ESPERA_LARGA;

  readonly bandeja = signal<Bandeja | null>(null);
  readonly estados = signal<string[]>([]);

  /** Búsqueda, página y orden; la bandeja completa (vista, contadores, estados) queda en bandeja() */
  readonly listado: ListadoServidor<FilaSolicitud> = new ListadoServidor<FilaSolicitud>(
    (busqueda, pagina, orden) => this.traer(busqueda, pagina, orden),
  );
  readonly filas = this.listado.filas;
  readonly opcionesEstado = computed(() => this.bandeja()?.estados ?? []);
  protected readonly sinSolicitudes = SIN_SOLICITUDES;

  /** Una tarjeta por bandeja: las de todos y, para TI, una por cada paso de la atención */
  readonly tarjetas = computed<Tarjeta[]>(() => {
    const b = this.bandeja();
    if (!b) {
      return [];
    }
    const r = b.resumen;
    const teTocaAprobar: Tarjeta = {
      clave: 'por_aprobar',
      titulo: 'Te toca aprobar',
      valor: r.porAprobar,
      ayuda: 'Esperan tu decisión',
      explicacion:
        'Solicitudes en las que eres el primer filtro, el jefe o el gerente que debe aprobar ahora. Apruébalas o recházalas desde la lista.',
      icono: 'lucideClipboardCheck',
      color: 'text-amber-600 bg-amber-500/10',
    };
    const mias: Tarjeta = {
      clave: 'mias',
      titulo: 'Mis solicitudes',
      valor: r.miasActivas,
      ayuda: 'Las que pediste, en curso',
      explicacion:
        'Las solicitudes que pediste y aún no terminan: en aprobación, esperando a TI o en atención.',
      icono: 'lucideFileText',
      color: 'text-sky-600 bg-sky-500/10',
    };
    const completadas: Tarjeta = {
      clave: 'completadas',
      titulo: 'Completadas',
      valor: r.completadas,
      ayuda: b.esTi ? 'Este mes' : 'Las tuyas ya atendidas',
      explicacion: b.esTi
        ? 'Solicitudes que TI completó este mes: los accesos y equipos pedidos ya se entregaron.'
        : 'Tus solicitudes que TI ya completó: los accesos y equipos pedidos ya están listos.',
      icono: 'lucideCircleCheckBig',
      color: 'text-emerald-600 bg-emerald-500/10',
    };
    if (!b.esTi) {
      return [teTocaAprobar, mias, completadas];
    }

    const atrasadas = r.esperanAtrasadas ?? 0;
    const enAtencionMias = r.enAtencionMias ?? 0;
    return [
      teTocaAprobar,
      {
        clave: 'esperan',
        titulo: 'Esperan aprobación',
        valor: r.esperanAprobacion ?? 0,
        ayuda: 'En el filtro, el jefe o el gerente',
        alerta: atrasadas ? `${atrasadas} hace más de 2 días` : undefined,
        explicacion: conMarca(
          'Todas las solicitudes que esperan a su primer filtro, jefe o gerente. En rojo, las que llevan 2 días de oficina o más: Nexus ya le recuerda al aprobador cada día.',
        ),
        icono: 'lucideHourglass',
        color: 'text-orange-600 bg-orange-500/10',
      },
      {
        clave: 'sin_aprobador',
        titulo: 'Sin aprobador',
        valor: r.sinAprobador ?? 0,
        ayuda: 'Elige su área para enviarlas',
        explicacion:
          'Solicitudes que llegaron sin quién las apruebe (por ejemplo, importadas de la lista de Microsoft). Ábrelas y elige su área: se envían a su primer filtro, jefe y gerente.',
        icono: 'lucideTriangleAlert',
        color: 'text-rose-600 bg-rose-500/10',
      },
      {
        clave: 'ti',
        titulo: 'Por atender',
        valor: r.tiSinTomar ?? 0,
        ayuda: 'Aprobadas, nadie las tomó',
        explicacion:
          'Solicitudes ya aprobadas que esperan a TI. Ábrelas y pulsa "Tomarla yo" o asígnalas a un técnico.',
        icono: 'lucideClipboardList',
        color: 'text-indigo-600 bg-indigo-500/10',
      },
      {
        clave: 'en_atencion',
        titulo: 'En atención',
        valor: r.tiEnAtencion ?? 0,
        ayuda: enAtencionMias
          ? enAtencionMias === 1
            ? '1 la atiendes tú'
            : `${enAtencionMias} las atiendes tú`
          : 'Un técnico las está atendiendo',
        explicacion:
          'Solicitudes que un técnico tomó y está atendiendo. Se completan al marcar su última tarea.',
        icono: 'lucideHand',
        color: 'text-violet-600 bg-violet-500/10',
      },
      completadas,
      mias,
      {
        clave: 'todas',
        titulo: 'Todas',
        valor: r.todas ?? 0,
        ayuda: 'Cualquier estado',
        explicacion:
          'Todas las solicitudes, en cualquier estado. Usa el buscador y el filtro de estado para encontrar una.',
        icono: 'lucideList',
        color: 'text-slate-600 bg-slate-500/10',
      },
    ];
  });

  private pedidoActual = 0;

  constructor() {
    // Búsqueda, página, orden y filtros en la dirección: al recargar o compartir el enlace se ve lo mismo
    conservarEnUrl(this.listado);

    // Al cambiar de bandeja (?vista=) se vuelve a la página 1
    effect(() => {
      this.vista();
      this.acotado();
      untracked(() => this.listado.cargar(1));
    });
  }

  /** Alguna fila le toca aprobarla a quien mira: aparece la columna para aprobar o rechazar */
  readonly hayParaAprobar = computed(() => this.filas().some((s) => s.puedoAprobar));

  readonly dialogo = signal<{ accion: 'aprobar' | 'rechazar'; fila: FilaSolicitud } | null>(null);
  readonly ocupado = signal(false);
  readonly errorDialogo = signal<string | null>(null);
  texto = '';

  abrir(accion: 'aprobar' | 'rechazar', fila: FilaSolicitud): void {
    this.texto = '';
    this.errorDialogo.set(null);
    this.dialogo.set({ accion, fila });
  }

  cerrarDialogo(): void {
    if (!this.ocupado()) {
      this.dialogo.set(null);
    }
  }

  /** Qué pasa al aprobar, según el paso en que está */
  siguientePaso(fila: FilaSolicitud): string {
    if (fila.estado === 'pend_filtro') {
      return `Después la revisará ${fila.jefe ? 'el jefe del área' : 'el gerente'}.`;
    }
    return fila.estado === 'pend_jefe'
      ? 'Después la revisará el gerente.'
      : 'Al aprobarla pasa a TI.';
  }

  /** Aprueba o rechaza y recarga la bandeja (la fila sale de "Por aprobar") */
  async confirmar(): Promise<void> {
    const d = this.dialogo();
    if (!d) {
      return;
    }
    this.ocupado.set(true);
    this.errorDialogo.set(null);
    try {
      const cuerpo =
        d.accion === 'aprobar'
          ? { comentario: this.texto.trim() || null }
          : { motivo: this.texto.trim() };
      await this.http.post(`${API_SOLICITUDES}/${d.fila.id}/${d.accion}`, cuerpo);
      avisos.exito(
        `${d.accion === 'aprobar' ? 'Aprobaste' : 'Rechazaste'} la solicitud ${d.fila.codigo}.`,
      );
      this.ocupado.set(false);
      this.dialogo.set(null);
      await this.listado.cargar(this.listado.pagina());
    } catch (error) {
      const errorApi = ErrorApi.desde(error);
      if (errorApi.estado === 422) {
        this.errorDialogo.set(Object.values(errorApi.errores)[0] ?? errorApi.message);
      } else {
        avisos.error(errorApi);
      }
    } finally {
      this.ocupado.set(false);
    }
  }

  filtrarEstados(estados: string[]): void {
    this.estados.set(estados);
    this.listado.cargar(1);
  }

  /**
   * Trae la bandeja y guarda vista, contadores y estados; al listado le devuelve su página. Si falla,
   * avisa y la tabla se queda con lo último que tenía.
   */
  private async traer(
    busqueda: string,
    pagina: number,
    orden: string,
  ): Promise<Pagina<FilaSolicitud>> {
    const pedido = ++this.pedidoActual;
    try {
      // Varios estados: se repite el parámetro (?estado=a&estado=b)
      const estados = this.estados();
      const consulta = new URLSearchParams();
      for (const estado of estados) {
        consulta.append('estado', estado);
      }
      const ruta = estados.length ? `${API_SOLICITUDES}?${consulta}` : API_SOLICITUDES;
      const acotado = this.acotado();
      const bandeja = await this.http.get<Bandeja>(ruta, {
        vista: this.vista() ?? this.bandeja()?.vista,
        busqueda,
        pagina,
        orden,
        area: acotado?.area,
        dias: acotado?.dias,
      });
      // Si llegó otro pedido mientras tanto, la bandeja de este ya no vale (el listado también lo descarta)
      if (pedido === this.pedidoActual) {
        this.bandeja.set(bandeja);
      }

      return bandeja.solicitudes;
    } catch (error) {
      avisos.error(error);

      return (
        this.bandeja()?.solicitudes ?? {
          datos: [],
          pagina: 1,
          porPagina: 0,
          total: 0,
          ultimaPagina: 1,
        }
      );
    }
  }
}
