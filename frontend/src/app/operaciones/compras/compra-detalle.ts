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

/** Para los chips de estado: asignado a alguien o, si no, su estado */
function categoriaDeEquipo(item: { asignadoA: string | null; estado: string | null }): string {
  return item.asignadoA ? 'ASIGNADOS' : (item.estado ?? 'SIN_ESTADO');
}

/** El valor que más se repite (el de referencia del modelo) y cuántos tienen otro */
export function valorDeReferencia<V>(valores: V[]): { valor: V | null; distintos: number } {
  const cuenta = new Map<V, number>();
  for (const valor of valores) {
    cuenta.set(valor, (cuenta.get(valor) ?? 0) + 1);
  }
  let valor: V | null = null;
  let veces = 0;
  for (const [candidato, n] of cuenta) {
    if (n > veces) {
      valor = candidato;
      veces = n;
    }
  }
  return { valor, distintos: valores.length - veces };
}

/**
 * Los equipos de la compra por modelo (los de más equipos primero), con la empresa, el precio y la garantía que tiene la
 * mayoría: van en la cabecera del modelo y en cada fila solo se muestra lo que es distinto.
 */
export function agruparPorModelo<
  T extends { equipo: string | null; tipoActivo: string | null; empresa: string | null; garantiaMeses: number | null },
>(items: T[], precio: (item: T) => number | null) {
  const porModelo = new Map<string, T[]>();
  for (const item of items) {
    const modelo = item.equipo ?? item.tipoActivo ?? 'Sin modelo';
    porModelo.set(modelo, [...(porModelo.get(modelo) ?? []), item]);
  }
  return [...porModelo]
    .map(([modelo, deModelo]) => {
      const empresa = valorDeReferencia(deModelo.map((i) => i.empresa));
      const conPrecio = valorDeReferencia(deModelo.map(precio));
      const garantia = valorDeReferencia(deModelo.map((i) => i.garantiaMeses));
      const distintos = deModelo.filter(
        (i) => i.empresa !== empresa.valor || precio(i) !== conPrecio.valor || i.garantiaMeses !== garantia.valor,
      ).length;
      return { modelo, tipoActivo: deModelo[0].tipoActivo, items: deModelo, empresa, precio: conPrecio, garantia, distintos };
    })
    .sort((a, b) => b.items.length - a.items.length || a.modelo.localeCompare(b.modelo));
}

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
            <!-- Con varios documentos, cada uno a mano aquí (se previsualizan sin abrir otra pestaña) -->
            @if (c.documentos.length > 1) {
              <div class="mt-2.5 flex flex-wrap gap-2">
                @for (d of c.documentos; track d) {
                  <button
                    type="button"
                    class="inline-flex max-w-full items-center gap-1.5 rounded-md border px-2.5 py-1 text-xs transition hover:border-primary/40 hover:bg-muted/50"
                    [title]="d"
                    (click)="documentoAbierto.set(d)"
                  >
                    <ng-icon name="lucideFileText" size="14" class="shrink-0 text-primary" />
                    <span class="truncate">{{ nombreDocumento(d) }}</span>
                  </button>
                }
              </div>
            }
          </div>
          <div class="flex shrink-0 gap-2">
            @if (c.documentos.length === 1) {
              <button
                hlmBtn
                variant="outline"
                size="sm"
                [title]="nombreDocumento(c.documentos[0])"
                (click)="documentoAbierto.set(c.documentos[0])"
              >
                <ng-icon name="lucideFileText" class="mr-1.5" /> Ver documento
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
          <!-- Montos: el total con su desglose y si los equipos suman el subtotal -->
          <section class="rounded-xl border bg-card p-5 shadow-xs">
            <p class="text-xs text-muted-foreground">
              Total {{ c.tipoCompra === 'ALQUILER' ? 'del alquiler' : 'pagado' }}
            </p>
            <p class="mt-0.5 text-3xl font-bold tracking-tight tabular-nums">
              {{ simbolo(c.moneda) }} {{ c.total ?? 0 | number: '1.2-2' }}
            </p>
            <p class="mt-2 text-sm text-muted-foreground">
              Subtotal
              <span class="font-medium text-foreground tabular-nums"
                >{{ simbolo(c.moneda) }} {{ c.subtotal ?? 0 | number: '1.2-2' }}</span
              >
              · IGV{{ porcentajeIgv() ? ' ' + porcentajeIgv() + ' %' : '' }}
              <span class="font-medium text-foreground tabular-nums"
                >{{ simbolo(c.moneda) }} {{ c.igv ?? 0 | number: '1.2-2' }}</span
              >
            </p>
            @if (cuadra()) {
              <p class="mt-3 flex items-center gap-1.5 text-xs text-emerald-700 dark:text-emerald-400">
                <ng-icon name="lucideCircleCheck" size="14" /> Los equipos cuadran con el subtotal
              </p>
            } @else {
              <p
                class="mt-3 flex flex-wrap items-center gap-x-1.5 gap-y-1 rounded-lg bg-amber-50 px-3 py-2 text-sm text-amber-800 dark:bg-amber-950 dark:text-amber-300"
              >
                <ng-icon name="lucideTriangleAlert" size="15" class="shrink-0" />
                Los equipos suman {{ simbolo(c.moneda) }} {{ diferencia().monto | number: '1.2-2' }}
                {{ diferencia().faltan ? 'menos' : 'más' }} que el subtotal.
                @if (sesion.puede('operaciones.compras.editar')) {
                  <a class="font-medium underline" [routerLink]="['/operaciones/compras', c.id, 'editar']"
                    >Corregir</a
                  >
                }
              </p>
            }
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

        <!-- Equipos: por modelo, con lo que comparten en su cabecera; cada fila solo con lo que cambia -->
        <section class="overflow-hidden rounded-xl border bg-card shadow-xs">
          <div class="flex flex-wrap items-center gap-3 border-b px-5 py-3">
            <h2 class="font-semibold">
              Equipos
              <span class="font-normal text-muted-foreground tabular-nums"
                >({{ filtrados().length === c.items.length ? c.items.length : filtrados().length + ' de ' + c.items.length }})</span
              >
            </h2>
            @if (estadosConEquipos().length > 1) {
              <div class="flex flex-wrap gap-1.5" role="group" aria-label="Filtrar por estado">
                @for (e of estadosConEquipos(); track e.valor) {
                  <button
                    type="button"
                    class="rounded-full border px-2.5 py-0.5 text-xs transition"
                    [class]="
                      filtroEstado() === e.valor
                        ? 'border-primary bg-primary/10 font-medium text-primary'
                        : 'text-muted-foreground hover:text-foreground'
                    "
                    [attr.aria-pressed]="filtroEstado() === e.valor"
                    (click)="filtroEstado.set(e.valor)"
                  >
                    {{ e.texto }} <span class="tabular-nums">{{ e.cantidad }}</span>
                  </button>
                }
              </div>
            }
            @if (c.items.length > porGrupo) {
              <input
                hlmInput
                class="w-full sm:ml-auto sm:max-w-56"
                placeholder="Buscar equipo…"
                aria-label="Buscar por etiqueta, serie, modelo, empresa o persona"
                [value]="busqueda()"
                (input)="busqueda.set($any($event.target).value)"
              />
            }
          </div>
          @for (g of grupos(); track g.modelo) {
            <div [class.border-t]="!$first">
              <button
                type="button"
                class="flex w-full flex-wrap items-center gap-x-3 gap-y-1 bg-muted/40 px-5 py-2.5 text-left text-sm hover:bg-muted/70"
                [attr.aria-expanded]="!plegado(g.modelo)"
                (click)="alternarGrupo(g.modelo)"
              >
                <span class="flex min-w-0 items-center gap-2">
                  <svg
                    class="size-4 shrink-0 text-muted-foreground transition"
                    [class.-rotate-90]="plegado(g.modelo)"
                    viewBox="0 0 24 24"
                    fill="none"
                    stroke="currentColor"
                    stroke-width="2"
                    stroke-linecap="round"
                    stroke-linejoin="round"
                    aria-hidden="true"
                  >
                    <path d="m6 9 6 6 6-6" />
                  </svg>
                  <ng-icon [name]="icono(g.tipoActivo)" size="16" class="shrink-0 text-muted-foreground" />
                  <span class="truncate font-medium">{{ g.modelo }}</span>
                  <span class="shrink-0 text-muted-foreground"
                    >· {{ g.visibles.length }} {{ g.visibles.length === 1 ? 'equipo' : 'equipos' }}</span
                  >
                </span>
                <span class="text-xs text-muted-foreground sm:ml-auto">
                  {{ g.empresa.valor ?? 'Sin empresa' }} ·
                  {{ g.precio.valor !== null ? simbolo(c.moneda) + ' ' + (g.precio.valor | number: '1.2-2') + ' c/u' : 'sin precio' }}
                  ·
                  {{ g.garantia.valor ? g.garantia.valor + (g.garantia.valor === 1 ? ' mes' : ' meses') : 'sin garantía' }}
                  @if (g.distintos) {
                    <span class="text-amber-700 dark:text-amber-400"
                      >· {{ g.distintos }} {{ g.distintos === 1 ? 'distinto' : 'distintos' }}</span
                    >
                  }
                </span>
              </button>
              @if (!plegado(g.modelo)) {
                <div
                  class="hidden grid-cols-[minmax(0,1.3fr)_minmax(0,1.3fr)_8rem_7rem] gap-4 border-t px-5 py-1.5 text-xs text-muted-foreground sm:grid"
                >
                  <span>Equipo</span><span>Asignado a</span><span class="text-right">Precio</span
                  ><span class="text-right">Garantía</span>
                </div>
                <ul class="divide-y border-t">
                  @for (i of mostrados(g); track $index) {
                    <li
                      class="grid grid-cols-[minmax(0,1fr)_auto] gap-x-4 gap-y-1 px-5 py-2.5 text-sm sm:grid-cols-[minmax(0,1.3fr)_minmax(0,1.3fr)_8rem_7rem] sm:items-center"
                    >
                      <div class="min-w-0">
                        @if (i.etiqueta) {
                          <a
                            class="font-mono font-semibold text-primary hover:underline"
                            nxVer="equipo"
                            [nxVerId]="i.etiqueta"
                            >{{ i.etiqueta }}</a
                          >
                        }
                        @if (i.numeroSerie) {
                          <span class="ml-2 font-mono text-xs text-muted-foreground">{{ i.numeroSerie }}</span>
                        }
                        @if (i.empresa !== g.empresa.valor) {
                          <p class="text-xs text-amber-700 dark:text-amber-400">{{ i.empresa ?? 'Sin empresa' }}</p>
                        }
                        @if (i.observaciones) {
                          <p class="text-xs whitespace-normal text-muted-foreground italic">{{ i.observaciones }}</p>
                        }
                      </div>
                      <div class="flex min-w-0 flex-wrap items-center gap-1.5 max-sm:col-start-1">
                        @if (i.asignadoA) {
                          <span class="inline-flex min-w-0 items-center gap-1">
                            <ng-icon name="lucideUser" size="13" class="shrink-0 text-muted-foreground" />
                            <span class="truncate">{{ i.asignadoA }}</span>
                          </span>
                        } @else {
                          <span class="text-muted-foreground"
                            >Sin asignar{{ i.estado && estados[i.estado] ? ' · ' + estados[i.estado].texto : '' }}</span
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
                            >{{ i.reclamosGarantia }} {{ i.reclamosGarantia === 1 ? 'reclamo' : 'reclamos' }}</span
                          >
                        }
                      </div>
                      <div class="text-right max-sm:col-start-2 max-sm:row-start-1">
                        @if (precio(i) === g.precio.valor) {
                          <span class="text-muted-foreground max-sm:hidden" title="Igual que el resto del modelo">=</span>
                        } @else if (precio(i); as p) {
                          <p class="font-medium text-amber-700 tabular-nums dark:text-amber-400">
                            {{ simbolo(c.moneda) }} {{ p | number: '1.2-2' }}
                          </p>
                          @if (conIgv(p); as conImpuesto) {
                            <p class="text-[11px] text-muted-foreground tabular-nums">
                              con IGV {{ simbolo(c.moneda) }} {{ conImpuesto | number: '1.2-2' }}
                            </p>
                          }
                        } @else {
                          <span class="text-amber-700 dark:text-amber-400">Sin precio</span>
                        }
                      </div>
                      <div class="text-right max-sm:col-start-2">
                        @if (i.garantiaMeses === g.garantia.valor) {
                          <span class="text-muted-foreground max-sm:hidden" title="Igual que el resto del modelo">=</span>
                        } @else if (i.garantiaMeses) {
                          <p class="text-amber-700 dark:text-amber-400">
                            {{ i.garantiaMeses }} {{ i.garantiaMeses === 1 ? 'mes' : 'meses' }}
                          </p>
                          <p class="text-[11px] text-muted-foreground">
                            {{ vencida(c.fechaCompra, i.garantiaMeses) ? 'venció' : 'hasta' }}
                            {{ vence(c.fechaCompra, i.garantiaMeses) | date: 'dd/MM/yyyy' }}
                          </p>
                        } @else {
                          <span class="text-amber-700 dark:text-amber-400">Sin garantía</span>
                        }
                      </div>
                    </li>
                  }
                </ul>
                @if (g.visibles.length > mostrados(g).length) {
                  <button
                    type="button"
                    class="w-full border-t px-5 py-2 text-sm font-medium text-primary hover:bg-muted/50"
                    (click)="verTodos(g.modelo)"
                  >
                    Ver los {{ g.visibles.length - mostrados(g).length }} restantes
                  </button>
                }
              }
            </div>
          } @empty {
            <p class="px-5 py-8 text-center text-sm text-muted-foreground">
              {{
                c.items.length
                  ? 'Ningún equipo coincide con la búsqueda o el filtro.'
                  : 'La compra no tiene equipos.'
              }}
            </p>
          }
        </section>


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

  /** Cuánto les falta (o sobra) a los equipos para sumar el subtotal */
  readonly diferencia = computed(() => {
    const resta = Math.round((Number(this.compra()?.subtotal ?? 0) - this.sumaEquipos()) * 100) / 100;
    return { monto: Math.abs(resta), faltan: resta > 0 };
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

  // ── Equipos de la compra: ya llegan todos; se agrupan por modelo, se buscan y se filtran por estado aquí
  /** Equipos que se ven de cada modelo antes de "Ver los restantes" */
  protected readonly porGrupo = 10;
  readonly busqueda = signal('');
  readonly filtroEstado = signal<string>('TODOS');
  /** Modelos abiertos (empiezan plegados) y modelos con todos sus equipos a la vista */
  private readonly abiertos = signal(new Set<string>());
  private readonly completos = signal(new Set<string>());

  /** Los chips de estado: todos, asignados a alguien y cada estado de los que no lo están (solo los que hay) */
  readonly estadosConEquipos = computed(() => {
    const items = this.compra()?.items ?? [];
    const cuenta = new Map<string, number>();
    for (const item of items) {
      cuenta.set(categoriaDeEquipo(item), (cuenta.get(categoriaDeEquipo(item)) ?? 0) + 1);
    }
    const chips = [{ valor: 'TODOS', texto: 'Todos', cantidad: items.length }];
    for (const [valor, cantidad] of [...cuenta].sort((a, b) => b[1] - a[1])) {
      chips.push({ valor, texto: valor === 'ASIGNADOS' ? 'Asignados' : (ESTADOS_EQUIPO[valor]?.texto ?? 'Sin estado'), cantidad });
    }
    return chips;
  });

  readonly filtrados = computed(() => {
    const texto = this.busqueda().trim().toLowerCase();
    const estado = this.filtroEstado();
    return (this.compra()?.items ?? []).filter(
      (i) =>
        (estado === 'TODOS' || categoriaDeEquipo(i) === estado) &&
        (!texto ||
          [i.etiqueta, i.numeroSerie, i.equipo, i.empresa, i.observaciones, i.asignadoA].some((valor) =>
            valor?.toLowerCase().includes(texto),
          )),
    );
  });

  /** Los modelos con lo que comparten (de todos sus equipos) y los equipos suyos que pasan el filtro */
  readonly grupos = computed(() => {
    const visibles = new Set(this.filtrados());
    return agruparPorModelo(this.compra()?.items ?? [], (i) => this.precio(i))
      .map((g) => ({ ...g, visibles: g.items.filter((i) => visibles.has(i)) }))
      .filter((g) => g.visibles.length > 0);
  });

  /** Plegado salvo que se abra; al buscar, todos abiertos para ver lo encontrado */
  plegado(modelo: string): boolean {
    return !this.busqueda().trim() && !this.abiertos().has(modelo);
  }

  alternarGrupo(modelo: string): void {
    this.abiertos.update((abiertos) => {
      const nuevos = new Set(abiertos);
      nuevos.has(modelo) ? nuevos.delete(modelo) : nuevos.add(modelo);
      return nuevos;
    });
  }

  mostrados<T>(grupo: { modelo: string; visibles: T[] }): T[] {
    return this.completos().has(grupo.modelo) ? grupo.visibles : grupo.visibles.slice(0, this.porGrupo);
  }

  verTodos(modelo: string): void {
    this.completos.update((completos) => new Set(completos).add(modelo));
  }

  async ngOnInit(): Promise<void> {
    try {
      this.compra.set(await this.http.get<DetalleCompra>(`${API_COMPRAS}/${this.id()}`));
    } catch (error) {
      ErrorApi.desde(error).estado === 404 ? this.noEncontrada.set(true) : avisos.error(error);
    }
  }
}
