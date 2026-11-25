import { DatePipe, DecimalPipe } from '@angular/common';
import { Component, OnInit, computed, inject, input, signal } from '@angular/core';
import { RouterLink } from '@angular/router';
import { HlmButtonImports } from '@spartan-ng/helm/button';
import { HlmInputImports } from '@spartan-ng/helm/input';
import { NgIcon, provideIcons } from '@ng-icons/core';
import {
  lucideBox,
  lucideCalendarClock,
  lucideCircleCheck,
  lucideFileText,
  lucideKeyRound,
  lucideLaptop,
  lucideMonitor,
  lucidePencil,
  lucidePhone,
  lucidePrinter,
  lucideRouter,
  lucideShieldCheck,
  lucideShoppingCart,
  lucideSmartphone,
  lucideTablet,
  lucideTriangleAlert,
  lucideUser,
  lucideWrench,
} from '@ng-icons/lucide';
import { enCelular } from '../../compartido/listado';
import { Paginacion } from '../../compartido/paginacion';
import { VisorDocumento, nombreDeDocumento } from '../../compartido/visor-documento';
import { Ver } from '../../compartido/vista-rapida/ver.directive';
import { ApiService, ErrorApi } from '../../nucleo/api.service';
import { avisos } from '../../nucleo/avisos';
import { SesionService } from '../../nucleo/sesion.service';
import { API_COMPRAS, simboloMoneda } from './compras';

interface ItemDetalle {
  equipoId: number | null;
  etiqueta: string | null;
  equipo: string | null;
  numeroSerie: string | null;
  empresa: string | null;
  precioCompraSoles: number | null;
  precioCompraDolares: number | null;
  precioAlquilerSoles: number | null;
  precioAlquilerDolares: number | null;
  garantiaMeses: number | null;
  observaciones: string | null;
  /** Cómo está hoy el equipo */
  tipoActivo: string | null;
  estado: string | null;
  asignadoA: string | null;
  reclamosGarantia: number;
  reclamoAbierto: boolean;
}

interface DetalleCompra {
  id: number;
  numeroDocumento: string;
  tipoCompra: string;
  fechaCompra: string;
  proveedor: string;
  proveedorContacto: string | null;
  proveedorTelefono: string | null;
  moneda: string;
  subtotal: number | null;
  igv: number | null;
  total: number | null;
  condicionesGarantia: string | null;
  documentos: string[];
  items: ItemDetalle[];
  creadoPor: string | null;
  creadoEn: string | null;
}

type EstadoGarantia = 'vigente' | 'por_vencer' | 'vencida';

/** Días que faltan para que venza la garantía de la compra para decir "por vencer" */
const DIAS_POR_VENCER = 60;

const CAMPOS_PRECIO = [
  'precioCompraSoles',
  'precioCompraDolares',
  'precioAlquilerSoles',
  'precioAlquilerDolares',
] as const;

/** Cómo se lee el estado de un equipo */
const ESTADOS_EQUIPO: Record<string, { texto: string; clase: string }> = {
  DISPONIBLE: {
    texto: 'Disponible',
    clase: 'bg-emerald-100 text-emerald-700 dark:bg-emerald-950 dark:text-emerald-300',
  },
  ASIGNADO: { texto: 'En uso', clase: 'bg-sky-100 text-sky-700 dark:bg-sky-950 dark:text-sky-300' },
  RESERVADO: {
    texto: 'Reservado',
    clase: 'bg-violet-100 text-violet-700 dark:bg-violet-950 dark:text-violet-300',
  },
  EN_MANTENIMIENTO: {
    texto: 'En mantenimiento',
    clase: 'bg-amber-100 text-amber-800 dark:bg-amber-950 dark:text-amber-300',
  },
  EN_REPARACION: {
    texto: 'En reparación',
    clase: 'bg-amber-100 text-amber-800 dark:bg-amber-950 dark:text-amber-300',
  },
  INOPERATIVO: {
    texto: 'Inoperativo',
    clase: 'bg-red-100 text-red-700 dark:bg-red-950 dark:text-red-300',
  },
  INACTIVO: {
    texto: 'De baja',
    clase: 'bg-slate-200 text-slate-700 dark:bg-slate-800 dark:text-slate-300',
  },
};

/** La fecha de compra (yyyy-mm-dd) más unos meses */
function sumarMeses(fecha: string, meses: number): Date {
  const [anio, mes, dia] = fecha.slice(0, 10).split('-').map(Number);
  return new Date(anio, mes - 1 + meses, dia);
}

/** El ícono del equipo según su tipo de activo */
function iconoDeTipo(tipo: string | null): string {
  const t = (tipo ?? '').toLowerCase();
  if (t.includes('laptop') || t.includes('notebook')) {
    return 'lucideLaptop';
  }
  if (t.includes('smartphone') || t.includes('celular')) {
    return 'lucideSmartphone';
  }
  if (t.includes('tablet')) {
    return 'lucideTablet';
  }
  if (t.includes('impresora')) {
    return 'lucidePrinter';
  }
  if (t.includes('monitor') || t === 'pc' || t.includes('computadora')) {
    return 'lucideMonitor';
  }
  if (t.includes('módem') || t.includes('modem') || t.includes('router')) {
    return 'lucideRouter';
  }
  return 'lucideBox';
}

/**
 * Ficha de una compra: el proveedor y la orden arriba, los montos con su desglose, la garantía con su vencimiento y
 * cada equipo con cómo está hoy (en uso por quién, disponible, en reparación…), y los documentos.
 */
@Component({
  selector: 'nx-compra-detalle',
  imports: [
    RouterLink,
    Ver,
    DatePipe,
    DecimalPipe,
    NgIcon,
    HlmButtonImports,
    HlmInputImports,
    Paginacion,
    VisorDocumento,
  ],
  providers: [
    provideIcons({
      lucideBox,
      lucideCalendarClock,
      lucideCircleCheck,
      lucideFileText,
      lucideKeyRound,
      lucideLaptop,
      lucideMonitor,
      lucidePencil,
      lucidePhone,
      lucidePrinter,
      lucideRouter,
      lucideShieldCheck,
      lucideShoppingCart,
      lucideSmartphone,
      lucideTablet,
      lucideTriangleAlert,
      lucideUser,
      lucideWrench,
    }),
  ],
  template: `
    <a
      routerLink="/operaciones/compras"
      class="inline-flex w-fit items-center gap-1.5 text-sm text-muted-foreground hover:text-foreground max-md:hidden"
      ><svg
        class="size-3.5"
        viewBox="0 0 24 24"
        fill="none"
        stroke="currentColor"
        stroke-width="2"
        stroke-linecap="round"
        stroke-linejoin="round"
        aria-hidden="true"
      >
        <path d="m12 19-7-7 7-7" />
        <path d="M19 12H5" /></svg
      ><span>Compras</span></a
    >
    @if (noEncontrada()) {
      <p class="mt-4 rounded-lg border p-6 text-center">La compra no existe.</p>
    } @else if (compra(); as c) {
      <div class="mt-2 flex flex-col gap-4">
        <!-- Encabezado: la orden, el proveedor y si la garantía sigue -->
        <div class="flex flex-wrap items-start gap-4 rounded-xl border bg-card p-5 shadow-xs">
          <span
            class="grid size-12 shrink-0 place-items-center rounded-xl"
            [class]="
              c.tipoCompra === 'ALQUILER'
                ? 'bg-violet-100 text-violet-700 dark:bg-violet-950 dark:text-violet-300'
                : 'bg-primary/10 text-primary'
            "
          >
            <ng-icon
              [name]="c.tipoCompra === 'ALQUILER' ? 'lucideKeyRound' : 'lucideShoppingCart'"
              size="24"
            />
          </span>
          <div class="min-w-0 flex-1">
            <div class="flex flex-wrap items-center gap-2">
              <span class="font-mono text-sm font-semibold">{{ c.numeroDocumento }}</span>
              <span
                class="rounded-full px-2.5 py-0.5 text-xs font-semibold"
                [class]="
                  c.tipoCompra === 'ALQUILER'
                    ? 'bg-violet-100 text-violet-800 dark:bg-violet-950 dark:text-violet-300'
                    : 'bg-sky-100 text-sky-800 dark:bg-sky-950 dark:text-sky-300'
                "
              >
                {{ c.tipoCompra === 'ALQUILER' ? 'Alquiler' : 'Compra' }}
              </span>
              @if (garantia(); as g) {
                <span
                  class="inline-flex items-center gap-1 rounded-full px-2.5 py-0.5 text-xs font-semibold"
                  [class]="claseGarantia[g.estado]"
                >
                  <ng-icon
                    [name]="
                      g.estado === 'vencida'
                        ? 'lucideCalendarClock'
                        : g.estado === 'por_vencer'
                          ? 'lucideTriangleAlert'
                          : 'lucideShieldCheck'
                    "
                    size="13"
                  />
                  {{
                    g.estado === 'vigente'
                      ? 'Garantía vigente'
                      : g.estado === 'por_vencer'
                        ? 'Garantía por vencer'
                        : 'Garantía vencida'
                  }}
                </span>
              }
            </div>
            <h1 class="mt-1.5 truncate text-xl leading-tight font-bold tracking-tight sm:text-2xl">
              {{ c.proveedor }}
            </h1>
            <p class="mt-0.5 text-sm text-muted-foreground">
              {{ c.fechaCompra | date: "d 'de' MMMM 'de' y" }} · {{ c.items.length }}
              {{ c.items.length === 1 ? 'equipo' : 'equipos' }}
              @if (c.proveedorContacto || c.proveedorTelefono) {
                · <ng-icon name="lucidePhone" size="12" class="align-[-1px]" />
                {{ c.proveedorContacto ?? '' }}
                {{
                  c.proveedorTelefono ? (c.proveedorContacto ? '· ' : '') + c.proveedorTelefono : ''
                }}
              }
              · registrada por {{ c.creadoPor ?? '—' }}
            </p>
          </div>
          <div class="flex shrink-0 gap-2">
            @if (c.documentos.length) {
              <button
                hlmBtn
                variant="outline"
                size="sm"
                (click)="documentoAbierto.set(c.documentos[0])"
              >
                <ng-icon name="lucideFileText" class="mr-1.5" /> Ver
                {{ c.documentos.length === 1 ? 'documento' : 'OC' }}
              </button>
            }
            @if (sesion.puede('operaciones.compras.editar')) {
              <a
                hlmBtn
                variant="outline"
                size="sm"
                [routerLink]="['/operaciones/compras', c.id, 'editar']"
                ><ng-icon name="lucidePencil" class="mr-1.5" /> Editar</a
              >
            }
          </div>
        </div>

        <div class="grid gap-4 lg:grid-cols-[minmax(0,1.4fr)_minmax(0,1fr)]">
          <!-- Montos: el total con su desglose -->
          <section class="rounded-xl border bg-card p-5 shadow-xs">
            <p class="text-xs text-muted-foreground">
              Total {{ c.tipoCompra === 'ALQUILER' ? 'del alquiler' : 'pagado' }}
            </p>
            <p class="mt-0.5 text-3xl font-bold tracking-tight tabular-nums">
              {{ simbolo(c.moneda) }} {{ c.total ?? 0 | number: '1.2-2' }}
            </p>
            <div class="mt-4 flex h-2.5 overflow-hidden rounded-full bg-muted" aria-hidden="true">
              <div class="h-full bg-primary" [style.width.%]="partes().subtotal"></div>
              <div class="h-full bg-amber-400" [style.width.%]="partes().igv"></div>
            </div>
            <div class="mt-2.5 flex flex-wrap items-center gap-x-5 gap-y-1.5 text-sm">
              <span class="flex items-center gap-1.5"
                ><span class="size-2.5 rounded-sm bg-primary"></span
                ><span class="text-muted-foreground">Subtotal</span>
                <span class="font-medium tabular-nums"
                  >{{ simbolo(c.moneda) }} {{ c.subtotal ?? 0 | number: '1.2-2' }}</span
                ></span
              >
              <span class="flex items-center gap-1.5"
                ><span class="size-2.5 rounded-sm bg-amber-400"></span
                ><span class="text-muted-foreground"
                  >IGV{{ porcentajeIgv() ? ' ' + porcentajeIgv() + '%' : '' }}</span
                >
                <span class="font-medium tabular-nums"
                  >{{ simbolo(c.moneda) }} {{ c.igv ?? 0 | number: '1.2-2' }}</span
                ></span
              >
              <span
                class="ml-auto flex items-center gap-1 text-xs"
                [class]="
                  cuadra()
                    ? 'text-emerald-700 dark:text-emerald-400'
                    : 'text-amber-700 dark:text-amber-400'
                "
              >
                <ng-icon
                  [name]="cuadra() ? 'lucideCircleCheck' : 'lucideTriangleAlert'"
                  size="14"
                />
                {{
                  cuadra()
                    ? 'Los equipos cuadran con el subtotal'
                    : 'Equipos: ' +
                      simbolo(c.moneda) +
                      ' ' +
                      (sumaEquipos() | number: '1.2-2') +
                      ' de ' +
                      simbolo(c.moneda) +
                      ' ' +
                      (c.subtotal ?? 0 | number: '1.2-2')
                }}
              </span>
            </div>
          </section>

          <!-- Garantía: hasta cuándo, cuánto queda y sus condiciones -->
          <section class="rounded-xl border bg-card p-5 shadow-xs">
            <p class="text-xs text-muted-foreground">Garantía</p>
            @if (garantia(); as g) {
              <p class="mt-0.5 text-lg font-semibold">
                {{ g.estado === 'vencida' ? 'Venció el' : 'Vence el' }}
                {{ g.vence | date: 'dd/MM/yyyy' }}
              </p>
              <div class="mt-3 h-2 overflow-hidden rounded-full bg-muted" aria-hidden="true">
                <div
                  class="h-full rounded-full"
                  [class]="
                    g.estado === 'vencida'
                      ? 'bg-slate-400'
                      : g.estado === 'por_vencer'
                        ? 'bg-amber-500'
                        : 'bg-emerald-500'
                  "
                  [style.width.%]="g.restante"
                ></div>
              </div>
              <p class="mt-2 text-xs text-muted-foreground">
                {{ g.texto }}
                @if (g.distintas) {
                  · la que vence antes de sus equipos
                }
              </p>
            } @else {
              <p class="mt-0.5 text-lg font-semibold text-muted-foreground">
                Sin garantía registrada
              </p>
            }
            <p
              class="mt-3 border-t pt-3 text-sm whitespace-pre-line"
              [class]="c.condicionesGarantia ? '' : 'text-muted-foreground'"
            >
              {{ c.condicionesGarantia ?? 'Sin condiciones registradas.' }}
            </p>
          </section>
        </div>

        <!-- Equipos: cada uno con cómo está hoy -->
        <section class="overflow-hidden rounded-xl border bg-card shadow-xs">
          <div class="flex flex-wrap items-center justify-between gap-2 border-b px-5 py-3">
            <h2 class="font-semibold">
              Equipos
              <span class="font-normal text-muted-foreground tabular-nums"
                >({{
                  busqueda() ? filtrados().length + ' de ' + c.items.length : c.items.length
                }})</span
              >
            </h2>
            @if (c.items.length > porPagina) {
              <input
                hlmInput
                class="w-full sm:max-w-xs"
                placeholder="Buscar etiqueta, serie, modelo o empresa..."
                [value]="busqueda()"
                (input)="buscar($any($event.target).value)"
              />
            }
          </div>
          <ul class="divide-y">
            @for (i of visibles(); track $index) {
              <li class="flex flex-wrap items-center gap-x-4 gap-y-2 px-5 py-3">
                <span
                  class="grid size-10 shrink-0 place-items-center rounded-lg bg-muted text-muted-foreground"
                  ><ng-icon [name]="icono(i.tipoActivo)" size="20"
                /></span>
                <div class="min-w-48 flex-1">
                  @if (i.etiqueta) {
                    <a
                      class="font-mono text-sm font-semibold text-primary hover:underline"
                      nxVer="equipo"
                      [nxVerId]="i.etiqueta"
                      >{{ i.etiqueta }}</a
                    >
                  }
                  <p class="text-xs text-muted-foreground">
                    {{ i.equipo ?? i.tipoActivo ?? '—' }}
                    @if (i.numeroSerie) {
                      · serie <span class="font-mono">{{ i.numeroSerie }}</span>
                    }
                  </p>
                  @if (i.observaciones) {
                    <p class="mt-0.5 text-xs whitespace-normal text-muted-foreground italic">
                      {{ i.observaciones }}
                    </p>
                  }
                </div>
                <div class="flex flex-wrap items-center gap-1.5">
                  @if (i.empresa) {
                    <span class="rounded-md bg-muted px-2 py-0.5 text-xs">{{ i.empresa }}</span>
                  }
                  @if (i.asignadoA) {
                    <span
                      class="inline-flex items-center gap-1 rounded-md bg-sky-100 px-2 py-0.5 text-xs text-sky-700 dark:bg-sky-950 dark:text-sky-300"
                    >
                      <ng-icon name="lucideUser" size="12" /> {{ i.asignadoA }}
                    </span>
                  } @else if (i.estado && estados[i.estado]) {
                    <span
                      class="rounded-md px-2 py-0.5 text-xs"
                      [class]="estados[i.estado].clase"
                      >{{ estados[i.estado].texto }}</span
                    >
                  }
                  @if (i.reclamoAbierto) {
                    <span
                      class="inline-flex items-center gap-1 rounded-md bg-amber-100 px-2 py-0.5 text-xs text-amber-800 dark:bg-amber-950 dark:text-amber-300"
                    >
                      <ng-icon name="lucideWrench" size="12" /> En garantía
                    </span>
                  } @else if (i.reclamosGarantia) {
                    <span class="rounded-md bg-muted px-2 py-0.5 text-xs text-muted-foreground"
                      >{{ i.reclamosGarantia }}
                      {{ i.reclamosGarantia === 1 ? 'reclamo' : 'reclamos' }}</span
                    >
                  }
                </div>
                <div class="w-32 text-right">
                  @if (precio(i); as p) {
                    <p class="text-sm font-semibold tabular-nums">
                      {{ simbolo(c.moneda) }} {{ p | number: '1.2-2' }}
                    </p>
                    @if (conIgv(p); as conImpuesto) {
                      <p class="text-[11px] text-muted-foreground tabular-nums">
                        con IGV {{ simbolo(c.moneda) }} {{ conImpuesto | number: '1.2-2' }}
                      </p>
                    }
                  } @else {
                    <p class="text-sm text-muted-foreground">—</p>
                  }
                </div>
                <div class="w-28 text-right">
                  @if (i.garantiaMeses) {
                    <p class="text-sm">
                      {{ i.garantiaMeses }} {{ i.garantiaMeses === 1 ? 'mes' : 'meses' }}
                    </p>
                    <p
                      class="text-[11px]"
                      [class]="
                        vencida(c.fechaCompra, i.garantiaMeses)
                          ? 'text-muted-foreground'
                          : 'text-emerald-700 dark:text-emerald-400'
                      "
                    >
                      {{ vencida(c.fechaCompra, i.garantiaMeses) ? 'venció' : 'hasta' }}
                      {{ vence(c.fechaCompra, i.garantiaMeses) | date: 'dd/MM/yyyy' }}
                    </p>
                  } @else {
                    <p class="text-sm text-muted-foreground">Sin garantía</p>
                  }
                </div>
              </li>
            } @empty {
              <li class="px-5 py-8 text-center text-sm text-muted-foreground">
                {{
                  busqueda()
                    ? 'Ningún equipo coincide con la búsqueda.'
                    : 'La compra no tiene equipos.'
                }}
              </li>
            }
          </ul>
          @if (filtrados().length > porPagina) {
            <div class="border-t px-5 py-2">
              <nx-paginacion
                [pagina]="pagina()"
                [ultimaPagina]="ultimaPagina()"
                [total]="filtrados().length"
                (cambiar)="irA($event)"
              />
            </div>
          }
        </section>

        @if (c.documentos.length > 0) {
          <section class="rounded-xl border bg-card p-5 shadow-xs">
            <h2 class="mb-3 font-semibold">Documentos</h2>
            <!-- Se previsualizan aquí, sin abrir otra pestaña -->
            <ul class="grid gap-2 sm:grid-cols-2 lg:grid-cols-3">
              @for (d of c.documentos; track d) {
                <li>
                  <button
                    type="button"
                    class="flex w-full items-center gap-3 rounded-lg border px-3 py-2.5 text-left text-sm transition hover:border-primary/40 hover:bg-muted/50"
                    [title]="d"
                    (click)="documentoAbierto.set(d)"
                  >
                    <span
                      class="grid size-9 shrink-0 place-items-center rounded-md bg-primary/10 text-primary"
                      ><ng-icon name="lucideFileText" size="18"
                    /></span>
                    <span class="min-w-0">
                      <span class="block truncate font-medium">{{ nombreDocumento(d) }}</span>
                      <span class="block text-xs text-muted-foreground">Ver documento</span>
                    </span>
                  </button>
                </li>
              }
            </ul>
          </section>
        }
        <nx-visor-documento [url]="documentoAbierto()" (cerrar)="documentoAbierto.set(null)" />
      </div>
    } @else {
      <div class="mt-4 flex flex-col gap-4">
        <div class="h-28 animate-pulse rounded-xl bg-muted"></div>
        <div class="grid gap-4 lg:grid-cols-[minmax(0,1.4fr)_minmax(0,1fr)]">
          <div class="h-36 animate-pulse rounded-xl bg-muted"></div>
          <div class="h-36 animate-pulse rounded-xl bg-muted"></div>
        </div>
        <div class="h-48 animate-pulse rounded-xl bg-muted"></div>
      </div>
    }
  `,
})
export class CompraDetalle implements OnInit {
  readonly id = input.required<string>();

  private readonly http = inject(ApiService);
  protected readonly sesion = inject(SesionService);
  protected readonly simbolo = simboloMoneda;
  protected readonly estados = ESTADOS_EQUIPO;
  protected readonly icono = iconoDeTipo;
  protected readonly claseGarantia: Record<EstadoGarantia, string> = {
    vigente: 'bg-emerald-100 text-emerald-700 dark:bg-emerald-950 dark:text-emerald-300',
    por_vencer: 'bg-amber-100 text-amber-800 dark:bg-amber-950 dark:text-amber-300',
    vencida: 'bg-slate-200 text-slate-700 dark:bg-slate-800 dark:text-slate-300',
  };
  readonly compra = signal<DetalleCompra | null>(null);
  readonly noEncontrada = signal(false);
  /** El documento abierto en el visor */
  readonly documentoAbierto = signal<string | null>(null);
  protected readonly nombreDocumento = nombreDeDocumento;

  /** El precio que vale para el equipo (la columna que tiene valor según el tipo y la moneda) */
  precio(item: ItemDetalle): number | null {
    for (const campo of CAMPOS_PRECIO) {
      if (item[campo] !== null) {
        return Number(item[campo]);
      }
    }
    return null;
  }

  readonly sumaEquipos = computed(
    () =>
      Math.round(
        (this.compra()?.items ?? []).reduce(
          (suma, item) => suma + (this.precio(item) ?? 0) * 100,
          0,
        ),
      ) / 100,
  );
  /** Los precios de los equipos (sin IGV) suman el subtotal */
  readonly cuadra = computed(
    () => Math.abs(this.sumaEquipos() - Number(this.compra()?.subtotal ?? 0)) < 0.005,
  );

  /** Qué parte del total es subtotal y qué parte IGV (para la barra) */
  readonly partes = computed(() => {
    const c = this.compra();
    const total = Number(c?.total ?? 0);
    if (!c || total <= 0) {
      return { subtotal: 0, igv: 0 };
    }
    return {
      subtotal: (Number(c.subtotal ?? 0) / total) * 100,
      igv: (Number(c.igv ?? 0) / total) * 100,
    };
  });

  /** El IGV como porcentaje redondo del subtotal (18), si lo es */
  readonly porcentajeIgv = computed(() => {
    const c = this.compra();
    const subtotal = Number(c?.subtotal ?? 0);
    if (!c || subtotal <= 0 || !c.igv) {
      return null;
    }
    const porcentaje = Math.round((Number(c.igv) / subtotal) * 100);
    return Math.abs((subtotal * porcentaje) / 100 - Number(c.igv)) < 0.01 ? porcentaje : null;
  });

  /** El precio con IGV, como referencia (null si la compra no tiene IGV) */
  conIgv(precio: number): number | null {
    const c = this.compra();
    const subtotal = Number(c?.subtotal ?? 0);
    if (!c || subtotal <= 0 || !c.igv) {
      return null;
    }
    return Math.round(precio * (Number(c.total ?? 0) / subtotal) * 100) / 100;
  }

  vence(fechaCompra: string, meses: number): Date {
    return sumarMeses(fechaCompra, meses);
  }

  vencida(fechaCompra: string, meses: number): boolean {
    return sumarMeses(fechaCompra, meses).getTime() < Date.now();
  }

  /**
   * La garantía de la compra: la que vence antes entre sus equipos (si todos tienen la misma, esa), con cuánto queda
   * y si está vigente, por vencer (menos de 60 días) o vencida.
   */
  readonly garantia = computed(() => {
    const c = this.compra();
    const meses = (c?.items ?? []).map((i) => i.garantiaMeses).filter((m): m is number => !!m);
    if (!c || meses.length === 0) {
      return null;
    }
    const menor = Math.min(...meses);
    const inicio = sumarMeses(c.fechaCompra, 0).getTime();
    const vence = sumarMeses(c.fechaCompra, menor);
    const dias = Math.ceil((vence.getTime() - Date.now()) / 86_400_000);
    const estado: EstadoGarantia =
      dias < 0 ? 'vencida' : dias <= DIAS_POR_VENCER ? 'por_vencer' : 'vigente';
    const restante = Math.max(
      0,
      Math.min(100, ((vence.getTime() - Date.now()) / (vence.getTime() - inicio)) * 100),
    );
    const texto =
      estado === 'vencida'
        ? `Venció hace ${-dias === 1 ? '1 día' : -dias < 60 ? -dias + ' días' : Math.floor(-dias / 30) + ' meses'}`
        : dias < 60
          ? `Quedan ${dias === 1 ? '1 día' : dias + ' días'}`
          : `Quedan ${Math.floor(dias / 30)} meses de ${menor}`;

    return { estado, vence, restante, texto, distintas: new Set(meses).size > 1 };
  });

  // ── Equipos de la compra: ya llegan todos; se buscan y paginan aquí
  protected readonly porPagina = 10;
  readonly busqueda = signal('');
  readonly pagina = signal(1);
  readonly filtrados = computed(() => {
    const texto = this.busqueda().trim().toLowerCase();
    const items = this.compra()?.items ?? [];

    return texto
      ? items.filter((i) =>
          [i.etiqueta, i.numeroSerie, i.equipo, i.empresa, i.observaciones, i.asignadoA].some(
            (valor) => valor?.toLowerCase().includes(texto),
          ),
        )
      : items;
  });
  readonly ultimaPagina = computed(() =>
    Math.max(1, Math.ceil(this.filtrados().length / this.porPagina)),
  );
  /** En la computadora, la página elegida; en el celular, todas hasta la actual (se agregan al bajar) */
  readonly visibles = computed(() => {
    const hasta = this.pagina() * this.porPagina;

    return this.filtrados().slice(enCelular() ? 0 : hasta - this.porPagina, hasta);
  });

  buscar(texto: string): void {
    this.busqueda.set(texto);
    this.pagina.set(1);
  }

  irA(pagina: number): void {
    if (pagina >= 1 && pagina <= this.ultimaPagina()) {
      this.pagina.set(pagina);
    }
  }

  async ngOnInit(): Promise<void> {
    try {
      this.compra.set(await this.http.get<DetalleCompra>(`${API_COMPRAS}/${this.id()}`));
    } catch (error) {
      ErrorApi.desde(error).estado === 404 ? this.noEncontrada.set(true) : avisos.error(error);
    }
  }
}
