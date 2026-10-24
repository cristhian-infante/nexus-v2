import { DatePipe } from '@angular/common';
import { Component, OnInit, inject, input, signal } from '@angular/core';
import { RouterLink } from '@angular/router';
import { NgIcon, provideIcons } from '@ng-icons/core';
import { lucideArrowLeft, lucideBox, lucideCamera, lucideCpu, lucideHash, lucideHeadphones, lucideKeyboard, lucideLaptop, lucideLayers, lucideMemoryStick, lucideMonitor, lucideMouse, lucidePalette, lucidePrinter, lucideRouter, lucideServer, lucideSmartphone, lucideTablet, lucideTv } from '@ng-icons/lucide';
import { ESTADOS, EstadoEquipo, iconoDelTipo } from '../../inventario/equipos/equipos.modelo';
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
  imports: [RouterLink, DatePipe, NgIcon],
  providers: [provideIcons({ lucideArrowLeft, lucideBox, lucideCamera, lucideCpu, lucideHash, lucideHeadphones, lucideKeyboard, lucideLaptop, lucideLayers, lucideMemoryStick, lucideMonitor, lucideMouse, lucidePalette, lucidePrinter, lucideRouter, lucideServer, lucideSmartphone, lucideTablet, lucideTv })],
  template: `
    <a routerLink="/" class="mb-4 flex w-fit items-center gap-1.5 text-sm text-muted-foreground hover:text-foreground max-md:hidden">
      <ng-icon name="lucideArrowLeft" size="14" />
      Mi panel
    </a>
    @if (error(); as e) {
      <div class="rounded-xl border bg-card p-10 text-center shadow-xs">
        <p class="font-semibold">{{ e }}</p>
      </div>
    } @else if (equipo(); as e) {
      <div class="flex flex-col gap-6">
        <!-- Cabecera -->
        <div class="overflow-hidden rounded-2xl border bg-card shadow-xs">
          <div class="flex items-start gap-4 p-5 md:p-6">
            <span class="grid size-14 shrink-0 place-items-center rounded-2xl bg-primary/10 text-primary">
              <ng-icon [name]="iconoDelTipo(e.tipo)" size="28" />
            </span>
            <div class="min-w-0">
              <p class="text-xs font-semibold tracking-wider text-primary uppercase">Mi equipo</p>
              <div class="flex flex-wrap items-center gap-2.5">
                <h1 class="font-mono text-2xl font-bold tracking-tight">{{ e.etiqueta }}</h1>
                <span class="rounded-full px-2.5 py-0.5 text-xs font-semibold" [class]="estados[e.estado].clase">{{ estados[e.estado].nombre }}</span>
              </div>
              <p class="mt-0.5 text-muted-foreground">{{ e.fabricante }} {{ e.modelo }}{{ e.tipo ? ' · ' + e.tipo : '' }}</p>
            </div>
          </div>
          <dl class="grid grid-cols-2 border-t bg-muted/30 text-sm md:grid-cols-3">
            <div class="border-r border-b p-4 md:border-b-0">
              <dt class="flex items-center gap-1.5 text-xs text-muted-foreground"><ng-icon name="lucideHash" size="12" />N° de serie</dt>
              <dd class="mt-1 truncate font-mono font-medium">{{ e.numeroSerie ?? '—' }}</dd>
            </div>
            <div class="border-b p-4 md:border-r md:border-b-0">
              <dt class="flex items-center gap-1.5 text-xs text-muted-foreground"><ng-icon name="lucideMonitor" size="12" />Nombre del PC</dt>
              <dd class="mt-1 truncate font-medium">{{ e.nombrePc ?? '—' }}</dd>
            </div>
            <div class="col-span-2 p-4 md:col-span-1">
              <dt class="flex items-center gap-1.5 text-xs text-muted-foreground"><ng-icon name="lucideLayers" size="12" />Sistema operativo</dt>
              <dd class="mt-1 truncate font-medium">{{ e.sistemaOperativo ?? '—' }}</dd>
            </div>
          </dl>
        </div>

        <div class="grid gap-6 lg:grid-cols-2">
          <section class="rounded-xl border bg-card p-5 shadow-xs">
            <h2 class="mb-4 font-semibold">Características</h2>
            <dl class="grid grid-cols-2 gap-3 text-sm">
              <div class="rounded-lg bg-muted/50 p-3">
                <dt class="flex items-center gap-1.5 text-xs text-muted-foreground"><ng-icon name="lucideCpu" size="14" />Procesador</dt>
                <dd class="mt-1 font-medium">{{ e.cpu ?? '—' }}</dd>
              </div>
              <div class="rounded-lg bg-muted/50 p-3">
                <dt class="flex items-center gap-1.5 text-xs text-muted-foreground"><ng-icon name="lucideMemoryStick" size="14" />Memoria RAM</dt>
                <dd class="mt-1 font-medium">{{ e.ramGb ? e.ramGb + ' GB' : '—' }}</dd>
              </div>
              <div class="col-span-2 rounded-lg bg-muted/50 p-3">
                <dt class="flex items-center gap-1.5 text-xs text-muted-foreground"><ng-icon name="lucidePalette" size="14" />Color</dt>
                <dd class="mt-1 font-medium">{{ e.color ?? '—' }}</dd>
              </div>
            </dl>
          </section>

          <section class="rounded-xl border bg-card p-5 shadow-xs">
            <h2 class="mb-4 font-semibold">Mis asignaciones de este equipo</h2>
            <ol class="relative ml-2 border-l">
              @for (a of e.asignaciones; track a.id) {
                <li class="mb-5 ml-5 last:mb-0">
                  <span class="absolute -left-[5px] mt-1.5 size-2.5 rounded-full ring-4 ring-card" [class]="a.hasta ? 'bg-muted-foreground/40' : 'bg-primary'"></span>
                  <p class="text-sm font-medium">{{ a.hasta ? 'Asignado' : 'Lo tienes desde' }} {{ a.desde | date: "d 'de' MMMM 'de' yyyy" }}</p>
                  <p class="text-xs text-muted-foreground">{{ a.hasta ? 'Devuelto el ' + (a.hasta | date: 'dd/MM/yyyy') : 'Vigente' }}{{ a.tipo ? ' · ' + a.tipo : '' }}</p>
                </li>
              } @empty {
                <li class="ml-5 text-sm text-muted-foreground">Sin asignaciones registradas.</li>
              }
            </ol>
          </section>

          @if (e.evidencias.length > 0) {
            <section class="rounded-xl border bg-card p-5 shadow-xs lg:col-span-2">
              <h2 class="mb-4 flex items-center gap-2 font-semibold"><ng-icon name="lucideCamera" class="text-muted-foreground" />Fotos del equipo</h2>
              <div class="grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-5">
                @for (f of e.evidencias; track f.id) {
                  <figure class="overflow-hidden rounded-lg border bg-muted/30">
                    <img [src]="imagen(f.id)" [alt]="f.categoria" loading="lazy" class="aspect-square w-full object-cover" />
                    <figcaption class="truncate px-2 py-1.5 text-xs text-muted-foreground">{{ f.categoria }} · {{ f.tipoEvento }}</figcaption>
                  </figure>
                }
              </div>
            </section>
          }
        </div>
      </div>
    } @else {
      <div class="flex flex-col gap-6">
        <div class="h-44 animate-pulse rounded-2xl bg-muted"></div>
        <div class="grid gap-6 lg:grid-cols-2">
          <div class="h-40 animate-pulse rounded-xl bg-muted"></div>
          <div class="h-40 animate-pulse rounded-xl bg-muted"></div>
        </div>
      </div>
    }
  `,
})
export class MiEquipo implements OnInit {
  readonly etiqueta = input.required<string>();

  private readonly http = inject(ApiService);
  private readonly apiUrl = inject(CONFIGURACION).apiUrl;
  protected readonly estados = ESTADOS;
  protected readonly iconoDelTipo = iconoDelTipo;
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
