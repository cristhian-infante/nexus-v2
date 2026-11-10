import { DatePipe } from '@angular/common';
import { Component, OnInit, inject, input, signal } from '@angular/core';
import { RouterLink } from '@angular/router';
import { NgIcon, provideIcons } from '@ng-icons/core';
import { lucideArrowLeft, lucideBox, lucideCopy, lucideWrench, lucideCamera, lucideCpu, lucideHash, lucideHeadphones, lucideKeyboard, lucideLaptop, lucideLayers, lucideMemoryStick, lucideMonitor, lucideMouse, lucidePalette, lucidePrinter, lucideRouter, lucideServer, lucideSmartphone, lucideTablet, lucideTv } from '@ng-icons/lucide';
import { ESTADOS, EstadoEquipo, iconoDelTipo } from '../../inventario/equipos/equipos.modelo';
import { avisos } from '../../nucleo/avisos';
import { nombreDelEquipo, tipoEnPalabras } from './mis-equipos';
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
  /** LAP, PC, TLF… (el ícono si el modelo no tiene foto) */
  abreviaturaTipo: string | null;
  /** La foto de su modelo (ruta de la API) */
  imagen: string | null;
}

/** Ficha de un equipo desde "Mis equipos" (dashboard/show de v1): solo lo que le toca al empleado. */
@Component({
  selector: 'nx-mi-equipo',
  imports: [RouterLink, DatePipe, NgIcon],
  providers: [provideIcons({ lucideArrowLeft, lucideBox, lucideCopy, lucideWrench, lucideCamera, lucideCpu, lucideHash, lucideHeadphones, lucideKeyboard, lucideLaptop, lucideLayers, lucideMemoryStick, lucideMonitor, lucideMouse, lucidePalette, lucidePrinter, lucideRouter, lucideServer, lucideSmartphone, lucideTablet, lucideTv })],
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
          <div class="flex flex-col gap-5 p-5 sm:flex-row sm:items-center md:p-6">
            <!-- La foto de su modelo (o el ícono de su tipo) -->
            <div class="relative grid size-32 shrink-0 place-items-center overflow-hidden rounded-2xl bg-muted/50 max-sm:mx-auto sm:size-36">
              @if (e.imagen && !sinFoto()) {
                <img [src]="apiUrl + e.imagen" [alt]="nombre(e)" class="absolute inset-0 h-full w-full object-contain p-3" (error)="sinFoto.set(true)" />
              } @else {
                <ng-icon [name]="iconoDelTipo(e.tipo)" size="56" class="text-muted-foreground/60" />
              }
            </div>
            <div class="min-w-0 flex-1 max-sm:text-center">
              <p class="text-sm text-muted-foreground">{{ tipoEnPalabras(e) }}</p>
              <h1 class="text-2xl leading-tight font-bold tracking-tight md:text-3xl">{{ nombre(e) }}</h1>
              <div class="mt-2 flex flex-wrap items-center gap-2 max-sm:justify-center">
                <span class="rounded-full px-2.5 py-0.5 text-xs font-semibold" [class]="estados[e.estado].clase">{{ estados[e.estado].nombre }}</span>
                <button
                  type="button"
                  class="inline-flex items-center gap-1.5 rounded-full border px-2.5 py-0.5 text-xs text-muted-foreground transition hover:bg-muted hover:text-foreground"
                  title="Es la etiqueta pegada en el equipo. Cópiala si TI te la pide."
                  (click)="copiar(e.etiqueta)"
                >
                  Etiqueta <span class="font-mono font-semibold text-foreground">{{ e.etiqueta }}</span>
                  <ng-icon name="lucideCopy" size="12" />
                </button>
              </div>
            </div>
            <a
              routerLink="/soporte/tickets/nuevo"
              [queryParams]="{ equipo: e.etiqueta }"
              class="inline-flex shrink-0 items-center justify-center gap-2 rounded-full bg-primary px-4 py-2 text-sm font-medium text-primary-foreground shadow-sm transition hover:bg-primary/90"
            >
              <ng-icon name="lucideWrench" size="16" /> Tiene un problema
            </a>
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
  protected readonly apiUrl = inject(CONFIGURACION).apiUrl;
  protected readonly estados = ESTADOS;
  protected readonly iconoDelTipo = iconoDelTipo;
  protected readonly nombre = nombreDelEquipo;
  protected readonly tipoEnPalabras = tipoEnPalabras;
  /** La foto del modelo no cargó: se muestra el ícono */
  readonly sinFoto = signal(false);

  async copiar(etiqueta: string): Promise<void> {
    try {
      await navigator.clipboard.writeText(etiqueta);
      avisos.exito(`Etiqueta ${etiqueta} copiada.`);
    } catch {
      avisos.error(`No se pudo copiar. La etiqueta es ${etiqueta}.`);
    }
  }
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
