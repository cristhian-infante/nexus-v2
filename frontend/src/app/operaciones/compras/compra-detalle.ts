import { DatePipe, DecimalPipe } from '@angular/common';
import { Component, OnInit, computed, inject, input, signal } from '@angular/core';
import { RouterLink } from '@angular/router';
import { HlmButtonImports } from '@spartan-ng/helm/button';
import { HlmInputImports } from '@spartan-ng/helm/input';
import { NgIcon, provideIcons } from '@ng-icons/core';
import { lucideFileText } from '@ng-icons/lucide';
import { HlmTableImports } from '@spartan-ng/helm/table';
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

const COLUMNAS: { campo: keyof ItemDetalle; nombre: string }[] = [
  { campo: 'precioCompraSoles', nombre: 'Compra S/' },
  { campo: 'precioCompraDolares', nombre: 'Compra US$' },
  { campo: 'precioAlquilerSoles', nombre: 'Alquiler S/' },
  { campo: 'precioAlquilerDolares', nombre: 'Alquiler US$' },
];

/** Ficha de una compra: montos, proveedor, equipos (solo las columnas de precio con datos) y documentos. */
@Component({
  selector: 'nx-compra-detalle',
  imports: [RouterLink, Ver, DatePipe, DecimalPipe, NgIcon, HlmButtonImports, HlmInputImports, HlmTableImports, Paginacion, VisorDocumento],
  providers: [provideIcons({ lucideFileText })],
  template: `
    <a routerLink="/operaciones/compras" class="inline-flex w-fit items-center gap-1.5 text-sm text-muted-foreground hover:text-foreground max-md:hidden"><svg class="size-3.5" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="m12 19-7-7 7-7"/><path d="M19 12H5"/></svg> <span>Compras</span></a>
    @if (noEncontrada()) {
      <p class="mt-4 rounded-lg border p-6 text-center">La compra no existe.</p>
    } @else if (compra(); as c) {
      <div class="mt-2 flex flex-col gap-6">
        <div class="flex flex-wrap items-start justify-between gap-2">
          <div class="min-w-0">
            <div class="flex flex-wrap items-center gap-2">
              <h1 class="font-mono text-2xl font-bold tracking-tight">{{ c.numeroDocumento }}</h1>
              <span class="rounded-full px-2.5 py-0.5 text-xs font-semibold"
                [class]="c.tipoCompra === 'ALQUILER' ? 'bg-violet-100 text-violet-800 dark:bg-violet-950 dark:text-violet-300' : 'bg-sky-100 text-sky-800 dark:bg-sky-950 dark:text-sky-300'">
                {{ c.tipoCompra === 'ALQUILER' ? 'Alquiler' : 'Compra' }}
              </span>
            </div>
            <p class="mt-1 text-sm text-muted-foreground">{{ c.fechaCompra | date: 'dd/MM/yyyy' }} · registrada por {{ c.creadoPor ?? '—' }}</p>
          </div>
          @if (sesion.puede('operaciones.compras.editar')) {
            <a hlmBtn variant="outline" [routerLink]="['/operaciones/compras', c.id, 'editar']">Editar</a>
          }
        </div>
        <div class="grid grid-cols-2 gap-3 md:grid-cols-4">
          <div class="rounded-xl border bg-card p-4 shadow-xs"><p class="text-xs text-muted-foreground">Moneda</p><p class="mt-1 text-lg font-semibold">{{ c.moneda === 'USD' ? 'Dólares (US$)' : 'Soles (S/)' }}</p></div>
          <div class="rounded-xl border bg-card p-4 shadow-xs"><p class="text-xs text-muted-foreground">Subtotal</p><p class="mt-1 text-lg font-semibold tabular-nums">{{ simbolo(c.moneda) }} {{ c.subtotal ?? 0 | number: '1.2-2' }}</p></div>
          <div class="rounded-xl border bg-card p-4 shadow-xs"><p class="text-xs text-muted-foreground">IGV</p><p class="mt-1 text-lg font-semibold tabular-nums">{{ simbolo(c.moneda) }} {{ c.igv ?? 0 | number: '1.2-2' }}</p></div>
          <div class="rounded-xl bg-primary p-4 text-primary-foreground shadow-sm"><p class="text-xs opacity-80">Total</p><p class="mt-1 text-xl font-bold tabular-nums sm:text-2xl">{{ simbolo(c.moneda) }} {{ c.total ?? 0 | number: '1.2-2' }}</p></div>
        </div>
        <div class="grid gap-4 md:grid-cols-2">
          <section class="rounded-xl border bg-card p-5 shadow-xs text-sm">
            <h2 class="mb-2 font-semibold">Proveedor</h2>
            <p>{{ c.proveedor }}</p>
            <p class="text-muted-foreground">{{ c.proveedorContacto ?? '' }} {{ c.proveedorTelefono ? '· ' + c.proveedorTelefono : '' }}</p>
          </section>
          <section class="rounded-xl border bg-card p-5 shadow-xs text-sm">
            <h2 class="mb-2 font-semibold">Condiciones de garantía</h2>
            <p class="whitespace-pre-line">{{ c.condicionesGarantia ?? 'Sin condiciones registradas.' }}</p>
          </section>
        </div>
        <!-- Equipos de la compra: buscador y de a 10 (en el celular se agregan al bajar) -->
        <section class="flex flex-col gap-3">
          <div class="flex flex-wrap items-center justify-between gap-2">
            <h2 class="font-semibold">
              Equipos <span class="font-normal text-muted-foreground tabular-nums">({{ busqueda() ? filtrados().length + ' de ' + c.items.length : c.items.length }})</span>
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
        <div hlmTableContainer class="rounded-xl border">
          <table hlmTable>
            <thead hlmTHead>
              <tr hlmTr>
                <th hlmTh>Equipo</th><th hlmTh>Serie</th><th hlmTh>Empresa</th>
                @for (col of columnas(); track col.campo) {
                  <th hlmTh class="text-right">{{ col.nombre }}</th>
                }
                <th hlmTh class="text-right">Garantía</th><th hlmTh>Observaciones</th>
              </tr>
            </thead>
            <tbody hlmTBody>
              @for (i of visibles(); track $index) {
                <tr hlmTr>
                  <td hlmTd>
                    @if (i.etiqueta) {
                      <a class="font-mono font-semibold hover:underline" nxVer="equipo" [nxVerId]="i.etiqueta">{{ i.etiqueta }}</a>
                    }
                    <div class="text-xs text-muted-foreground">{{ i.equipo ?? '—' }}</div>
                  </td>
                  <td hlmTd class="font-mono text-sm">{{ i.numeroSerie ?? '—' }}</td>
                  <td hlmTd>{{ i.empresa ?? '—' }}</td>
                  @for (col of columnas(); track col.campo) {
                    <td hlmTd class="text-right tabular-nums">{{ i[col.campo] === null ? '—' : ($any(i[col.campo]) | number: '1.2-2') }}</td>
                  }
                  <td hlmTd class="text-right">{{ i.garantiaMeses !== null ? i.garantiaMeses + ' meses' : '—' }}</td>
                  <td hlmTd class="whitespace-normal">{{ i.observaciones ?? '' }}</td>
                </tr>
              } @empty {
                <tr hlmTr>
                  <td hlmTd [attr.colspan]="columnas().length + 5" class="py-8 text-center text-muted-foreground">
                    {{ busqueda() ? 'Ningún equipo coincide con la búsqueda.' : 'La compra no tiene equipos.' }}
                  </td>
                </tr>
              }
            </tbody>
          </table>
        </div>
        @if (filtrados().length > porPagina) {
          <nx-paginacion [pagina]="pagina()" [ultimaPagina]="ultimaPagina()" [total]="filtrados().length" (cambiar)="irA($event)" />
        }
        </section>
        @if (c.documentos.length > 0) {
          <section class="rounded-xl border bg-card p-5 shadow-xs">
            <h2 class="mb-3 font-semibold">Documentos</h2>
            <!-- Se previsualizan aquí, sin abrir otra pestaña -->
            <ul class="grid gap-2 sm:grid-cols-2">
              @for (d of c.documentos; track d) {
                <li>
                  <button
                    type="button"
                    class="flex w-full items-center gap-3 rounded-lg border px-3 py-2.5 text-left text-sm transition hover:border-primary/40 hover:bg-muted/50"
                    [title]="d"
                    (click)="documentoAbierto.set(d)"
                  >
                    <span class="grid size-9 shrink-0 place-items-center rounded-md bg-primary/10 text-primary"><ng-icon name="lucideFileText" size="18" /></span>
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
      <div class="mt-4 flex flex-col gap-6">
        <div class="h-24 animate-pulse rounded-xl bg-muted"></div>
        <div class="grid grid-cols-2 gap-3 md:grid-cols-4">
          <div class="h-20 animate-pulse rounded-xl bg-muted"></div>
          <div class="h-20 animate-pulse rounded-xl bg-muted"></div>
          <div class="h-20 animate-pulse rounded-xl bg-muted"></div>
          <div class="h-20 animate-pulse rounded-xl bg-muted"></div>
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
  readonly compra = signal<DetalleCompra | null>(null);
  readonly noEncontrada = signal(false);
  /** El documento abierto en el visor */
  readonly documentoAbierto = signal<string | null>(null);
  protected readonly nombreDocumento = nombreDeDocumento;

  // ── Equipos de la compra: ya llegan todos; se buscan y paginan aquí
  protected readonly porPagina = 10;
  readonly busqueda = signal('');
  readonly pagina = signal(1);
  readonly filtrados = computed(() => {
    const texto = this.busqueda().trim().toLowerCase();
    const items = this.compra()?.items ?? [];

    return texto
      ? items.filter((i) => [i.etiqueta, i.numeroSerie, i.equipo, i.empresa, i.observaciones].some((valor) => valor?.toLowerCase().includes(texto)))
      : items;
  });
  readonly ultimaPagina = computed(() => Math.max(1, Math.ceil(this.filtrados().length / this.porPagina)));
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

  /** Solo las columnas de precio que tienen algún valor */
  readonly columnas = computed(() => COLUMNAS.filter((col) => (this.compra()?.items ?? []).some((i) => i[col.campo] !== null)));

  async ngOnInit(): Promise<void> {
    try {
      this.compra.set(await this.http.get<DetalleCompra>(`${API_COMPRAS}/${this.id()}`));
    } catch (error) {
      ErrorApi.desde(error).estado === 404 ? this.noEncontrada.set(true) : avisos.error(error);
    }
  }
}
