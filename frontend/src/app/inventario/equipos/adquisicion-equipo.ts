import { DatePipe, DecimalPipe } from '@angular/common';
import { Component, OnInit, inject, input, signal } from '@angular/core';
import { RouterLink } from '@angular/router';
import { ApiService } from '../../nucleo/api.service';
import { SesionService } from '../../nucleo/sesion.service';

interface Adquisicion {
  compra: {
    id: number;
    tipo: string;
    numeroDocumento: string;
    fecha: string;
    proveedor: string;
    moneda: string;
    precio: number | null;
    garantiaMeses: number | null;
    garantiaHasta: string | null;
    garantiaVigente: boolean;
    observaciones: string | null;
  } | null;
  ultimoMantenimiento: string | null;
  licencias: { software: string; licenciaId: number | null; tipo: string | null; fechaVencimiento: string | null; vigencia: string | null }[];
}

/** "Adquisición y mantenimiento" de la ficha (ComprasMantenimiento de v1), con las licencias que usa el equipo. */
@Component({
  selector: 'nx-adquisicion-equipo',
  imports: [DatePipe, DecimalPipe, RouterLink],
  template: `
    <section class="rounded-xl border bg-card p-5 shadow-xs">
      <h2 class="mb-3 font-semibold">Adquisición y mantenimiento</h2>
      @if (datos(); as d) {
        @if (d.compra; as c) {
          <dl class="grid grid-cols-2 gap-2 text-sm">
            <div><dt class="text-xs text-muted-foreground uppercase">Modalidad</dt><dd>{{ c.tipo === 'ALQUILER' ? 'Alquiler' : 'Compra' }}</dd></div>
            <div>
              <dt class="text-xs text-muted-foreground uppercase">N° documento</dt>
              <dd>
                @if (puedeVerCompras()) {
                  <a class="text-primary hover:underline" [routerLink]="['/operaciones/compras', c.id]">{{ c.numeroDocumento }}</a>
                } @else {
                  {{ c.numeroDocumento }}
                }
              </dd>
            </div>
            <div><dt class="text-xs text-muted-foreground uppercase">{{ c.tipo === 'ALQUILER' ? 'Fecha de alquiler' : 'Fecha de compra' }}</dt><dd>{{ c.fecha | date: 'dd/MM/yyyy' }}</dd></div>
            <div><dt class="text-xs text-muted-foreground uppercase">Proveedor</dt><dd>{{ c.proveedor }}</dd></div>
            <div><dt class="text-xs text-muted-foreground uppercase">Precio</dt><dd>{{ c.precio === null ? '—' : (c.moneda === 'USD' ? 'US$ ' : 'S/ ') + (c.precio | number: '1.2-2') }}</dd></div>
            <div>
              <dt class="text-xs text-muted-foreground uppercase">Garantía</dt>
              <dd>
                @if (c.garantiaHasta) {
                  Hasta {{ c.garantiaHasta | date: 'dd/MM/yyyy' }}
                  <span class="ml-1 rounded-full px-1.5 text-xs font-semibold" [class]="c.garantiaVigente ? 'bg-emerald-100 text-emerald-700' : 'bg-red-100 text-red-700'">
                    {{ c.garantiaVigente ? 'Vigente' : 'Vencida' }}
                  </span>
                } @else {
                  —
                }
              </dd>
            </div>
            @if (c.observaciones) {
              <div class="col-span-2"><dt class="text-xs text-muted-foreground uppercase">Observaciones</dt><dd>{{ c.observaciones }}</dd></div>
            }
          </dl>
        } @else {
          <p class="text-sm text-muted-foreground">Este equipo no está vinculado a ninguna compra ni alquiler.</p>
        }
        <p class="mt-3 text-sm"><span class="text-muted-foreground">Último mantenimiento:</span> {{ d.ultimoMantenimiento ? (d.ultimoMantenimiento | date: 'dd/MM/yyyy') : 'Sin registro' }}</p>

        @if (d.licencias.length > 0) {
          <h3 class="mt-4 mb-1 text-sm font-semibold">Licencias</h3>
          <ul class="space-y-1 text-sm">
            @for (l of d.licencias; track $index) {
              <li class="flex justify-between gap-2">
                <span>{{ l.software }}</span>
                @if (l.licenciaId) {
                  <span class="text-xs" [class]="l.vigencia === 'vencida' ? 'text-destructive' : 'text-muted-foreground'">
                    {{ l.tipo ?? 'Licencia' }}{{ l.fechaVencimiento ? ' · vence ' + (l.fechaVencimiento | date: 'dd/MM/yyyy') : '' }}
                  </span>
                } @else {
                  <span class="text-xs text-amber-700 dark:text-amber-400">Sin licencia asignada</span>
                }
              </li>
            }
          </ul>
        }
      } @else {
        <div class="h-20 animate-pulse rounded-md bg-muted"></div>
      }
    </section>
  `,
})
export class AdquisicionEquipo implements OnInit {
  readonly etiqueta = input.required<string>();

  private readonly http = inject(ApiService);
  private readonly sesion = inject(SesionService);
  readonly datos = signal<Adquisicion | null>(null);

  puedeVerCompras(): boolean {
    return this.sesion.puede('operaciones.compras.ver-detalles');
  }

  async ngOnInit(): Promise<void> {
    try {
      this.datos.set(await this.http.get<Adquisicion>(`/api/inventario/equipos/${encodeURIComponent(this.etiqueta())}/adquisicion`));
    } catch {
      this.datos.set({ compra: null, ultimoMantenimiento: null, licencias: [] });
    }
  }
}
