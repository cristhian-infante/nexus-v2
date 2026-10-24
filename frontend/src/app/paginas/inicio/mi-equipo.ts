import { DatePipe } from '@angular/common';
import { Component, OnInit, inject, input, signal } from '@angular/core';
import { RouterLink } from '@angular/router';
import { HlmButtonImports } from '@spartan-ng/helm/button';
import { ESTADOS, EstadoEquipo } from '../../inventario/equipos/equipos.modelo';
import { ApiService, ErrorApi } from '../../nucleo/api.service';
import { CONFIGURACION } from '../../nucleo/configuracion';

interface EquipoDelEmpleado {
  id: number;
  etiqueta: string;
  estado: EstadoEquipo;
  tipo: string | null;
  fabricante: string | null;
  modelo: string | null;
  numeroSerie: string | null;
  color: string | null;
  nombrePc: string | null;
  sistemaOperativo: string | null;
  cpu: string | null;
  ramGb: number | null;
  asignaciones: { id: number; desde: string; hasta: string | null; tipo: string | null }[];
  evidencias: { id: number; categoria: string; tipoEvento: string; notas: string | null }[];
}

/** Ficha de un equipo desde "Mis equipos" (dashboard/show de v1): solo lo que le toca al empleado. */
@Component({
  selector: 'nx-mi-equipo',
  imports: [RouterLink, DatePipe, HlmButtonImports],
  template: `
    <a routerLink="/" class="inline-flex w-fit items-center gap-1.5 text-sm text-muted-foreground hover:text-foreground max-md:hidden"><svg class="size-3.5" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="m12 19-7-7 7-7"/><path d="M19 12H5"/></svg> <span>Mi panel</span></a>
    @if (error(); as e) {
      <p class="mt-4 rounded-lg border p-6 text-center">{{ e }}</p>
    } @else if (equipo(); as e) {
      <div class="mt-2 flex flex-col gap-4">
        <div class="flex flex-wrap items-center gap-3">
          <h1 class="font-mono text-2xl font-bold">{{ e.etiqueta }}</h1>
          <span class="rounded-full px-2.5 py-0.5 text-xs font-semibold" [class]="estados[e.estado].clase">{{ estados[e.estado].nombre }}</span>
        </div>
        <section class="grid gap-2 rounded-lg border p-4 text-sm sm:grid-cols-2">
          <p><span class="text-muted-foreground">Equipo:</span> {{ e.fabricante }} {{ e.modelo }} ({{ e.tipo ?? '—' }})</p>
          <p><span class="text-muted-foreground">Serie:</span> {{ e.numeroSerie ?? '—' }}</p>
          <p><span class="text-muted-foreground">Nombre del PC:</span> {{ e.nombrePc ?? '—' }}</p>
          <p><span class="text-muted-foreground">Sistema operativo:</span> {{ e.sistemaOperativo ?? '—' }}</p>
          <p><span class="text-muted-foreground">Procesador:</span> {{ e.cpu ?? '—' }}</p>
          <p><span class="text-muted-foreground">Memoria:</span> {{ e.ramGb ? e.ramGb + ' GB' : '—' }}</p>
        </section>
        <section class="rounded-xl border bg-card p-5 shadow-xs">
          <h2 class="mb-2 font-semibold">Mis asignaciones de este equipo</h2>
          @for (a of e.asignaciones; track a.id) {
            <p class="text-sm">{{ a.desde | date: 'dd/MM/yyyy' }} – {{ a.hasta ? (a.hasta | date: 'dd/MM/yyyy') : 'vigente' }}</p>
          }
        </section>
        @if (e.evidencias.length > 0) {
          <section class="rounded-xl border bg-card p-5 shadow-xs">
            <h2 class="mb-2 font-semibold">Fotos</h2>
            <div class="grid grid-cols-2 gap-3 sm:grid-cols-4">
              @for (f of e.evidencias; track f.id) {
                <figure class="overflow-hidden rounded-md border">
                  <img [src]="imagen(f.id)" [alt]="f.categoria" loading="lazy" class="aspect-square w-full object-cover" />
                  <figcaption class="p-1 text-xs text-muted-foreground">{{ f.categoria }} · {{ f.tipoEvento }}</figcaption>
                </figure>
              }
            </div>
          </section>
        }
      </div>
    } @else {
      <p class="mt-4 text-muted-foreground">Cargando...</p>
    }
  `,
})
export class MiEquipo implements OnInit {
  readonly etiqueta = input.required<string>();

  private readonly http = inject(ApiService);
  private readonly apiUrl = inject(CONFIGURACION).apiUrl;
  protected readonly estados = ESTADOS;
  readonly equipo = signal<EquipoDelEmpleado | null>(null);
  readonly error = signal<string | null>(null);

  async ngOnInit(): Promise<void> {
    try {
      this.equipo.set(await this.http.get<EquipoDelEmpleado>(`/api/panel/equipos/${encodeURIComponent(this.etiqueta())}`));
    } catch (error) {
      const e = ErrorApi.desde(error);
      this.error.set(e.estado === 403 ? 'No tienes acceso a este equipo.' : e.message);
    }
  }

  imagen(id: number): string {
    return `${this.apiUrl}/api/panel/equipos/${encodeURIComponent(this.etiqueta())}/evidencias/${id}/imagen`;
  }
}
