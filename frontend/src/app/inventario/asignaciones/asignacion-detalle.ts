import { DatePipe, DecimalPipe } from '@angular/common';
import { Component, OnInit, inject, input, signal } from '@angular/core';
import { RouterLink } from '@angular/router';
import { HlmButtonImports } from '@spartan-ng/helm/button';
import { ApiService, ErrorApi } from '../../nucleo/api.service';
import { avisos } from '../../nucleo/avisos';
import { SesionService } from '../../nucleo/sesion.service';
import { ESTADOS_ACTA, MOTIVOS_DEVOLUCION, TIPOS_ASIGNACION } from './asignaciones.modelo';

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
  equipo: { id: number | null; etiqueta: string | null; tipo: string | null; fabricante: string | null; modelo: string | null; numeroSerie: string | null; estado: string | null; enPapelera: boolean };
  persona: { id: number | null; nombre: string | null; tipoDocumento: string | null; numeroDocumento: string | null; correo: string | null; empresa: string | null; sede: string | null; cargo: string | null };
  actas: { id: number; codigo: string; tipo: string; estado: string; version: number; creadaEn: string }[];
}

/** Ficha de una asignación: equipo, persona, fechas y sus actas (show de v1). */
@Component({
  selector: 'nx-asignacion-detalle',
  imports: [RouterLink, DatePipe, DecimalPipe, HlmButtonImports],
  template: `
    @if (noEncontrada()) {
      <div class="rounded-xl border bg-card p-10 shadow-xs text-center">
        <p class="font-semibold">La asignación no existe.</p>
        <a hlmBtn variant="outline" class="mt-4" routerLink="/inventario/asignaciones">Volver a asignaciones</a>
      </div>
    } @else if (asignacion(); as a) {
      <div class="flex flex-col gap-4">
        <div class="flex flex-col gap-3 md:flex-row md:items-start md:justify-between">
          <div>
            <a routerLink="/inventario/asignaciones" class="inline-flex w-fit items-center gap-1.5 text-sm text-muted-foreground hover:text-foreground"><svg class="size-3.5" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="m12 19-7-7 7-7"/><path d="M19 12H5"/></svg> Asignaciones</a>
            <h1 class="mt-1 text-2xl font-bold tracking-tight">
              <span class="font-mono">{{ a.equipo.etiqueta ?? 'Equipo eliminado' }}</span> → {{ a.persona.nombre ?? 'Persona eliminada' }}
            </h1>
            <p class="text-muted-foreground">
              {{ tipos[a.tipoAsignacion ?? ''] ?? a.tipoAsignacion }} ·
              @if (a.fechaDevolucion) { devuelta el {{ a.fechaDevolucion | date: 'dd/MM/yyyy HH:mm' }} } @else { vigente }
              @if (a.eliminadaEn) { · <span class="text-destructive">en la papelera</span> }
            </p>
          </div>
          @if (!a.fechaDevolucion && !a.eliminadaEn && a.tipoAsignacion !== 'VENTA' && sesion.puede('inventario.asignaciones.devolver')) {
            <a hlmBtn [routerLink]="['/inventario/asignaciones', a.id, 'devolver']">Registrar devolución</a>
          }
        </div>

        <div class="grid gap-4 lg:grid-cols-3">
          <section class="rounded-xl border bg-card p-5 shadow-xs">
            <h2 class="mb-3 font-semibold">Equipo</h2>
            <dl class="space-y-1 text-sm">
              <div><dt class="inline text-muted-foreground">Etiqueta: </dt>
                <dd class="inline font-mono">
                  @if (a.equipo.etiqueta && !a.equipo.enPapelera) { <a class="hover:underline" [routerLink]="['/inventario/equipos', a.equipo.etiqueta]">{{ a.equipo.etiqueta }}</a> } @else { {{ a.equipo.etiqueta ?? '—' }} }
                </dd></div>
              <div><dt class="inline text-muted-foreground">Equipo: </dt><dd class="inline">{{ a.equipo.fabricante }} {{ a.equipo.modelo }} ({{ a.equipo.tipo ?? '—' }})</dd></div>
              <div><dt class="inline text-muted-foreground">Serie: </dt><dd class="inline">{{ a.equipo.numeroSerie ?? '—' }}</dd></div>
              <div><dt class="inline text-muted-foreground">Estado actual: </dt><dd class="inline">{{ a.equipo.estado ?? '—' }}</dd></div>
            </dl>
          </section>
          <section class="rounded-xl border bg-card p-5 shadow-xs">
            <h2 class="mb-3 font-semibold">Persona</h2>
            <dl class="space-y-1 text-sm">
              <div><dt class="inline text-muted-foreground">Nombre: </dt><dd class="inline">{{ a.persona.nombre ?? '—' }}</dd></div>
              <div><dt class="inline text-muted-foreground">{{ a.persona.tipoDocumento ?? 'DNI' }}: </dt><dd class="inline">{{ a.persona.numeroDocumento ?? '—' }}</dd></div>
              <div><dt class="inline text-muted-foreground">Cargo: </dt><dd class="inline">{{ a.persona.cargo ?? '—' }}</dd></div>
              <div><dt class="inline text-muted-foreground">Empresa: </dt><dd class="inline">{{ a.persona.empresa ?? '—' }}</dd></div>
              <div><dt class="inline text-muted-foreground">Sede: </dt><dd class="inline">{{ a.persona.sede ?? '—' }}</dd></div>
            </dl>
          </section>
          <section class="rounded-xl border bg-card p-5 shadow-xs">
            <h2 class="mb-3 font-semibold">Asignación</h2>
            <dl class="space-y-1 text-sm">
              <div><dt class="inline text-muted-foreground">Entregado: </dt><dd class="inline">{{ a.fechaAsignacion | date: 'dd/MM/yyyy HH:mm' }} por {{ a.entregadoPor ?? '—' }}</dd></div>
              @if (a.fechaDevolucionEstimada) {
                <div><dt class="inline text-muted-foreground">Devolución estimada: </dt><dd class="inline">{{ a.fechaDevolucionEstimada | date: 'dd/MM/yyyy' }}</dd></div>
              }
              @if (a.fechaDevolucion) {
                <div><dt class="inline text-muted-foreground">Devuelto: </dt><dd class="inline">{{ a.fechaDevolucion | date: 'dd/MM/yyyy HH:mm' }} a {{ a.recibidoPor ?? '—' }}</dd></div>
                <div><dt class="inline text-muted-foreground">Motivo: </dt><dd class="inline">{{ motivos[a.motivoDevolucion ?? ''] ?? a.motivoDevolucion }}</dd></div>
              }
              @if (a.precioReposicion !== null) {
                <div><dt class="inline text-muted-foreground">Reposición: </dt><dd class="inline">{{ a.monedaReposicion === 'USD' ? 'US$' : 'S/' }} {{ a.precioReposicion | number: '1.2-2' }}</dd></div>
              }
              @if (a.observaciones) {
                <div><dt class="text-muted-foreground">Observaciones:</dt><dd class="whitespace-pre-line">{{ a.observaciones }}</dd></div>
              }
            </dl>
          </section>

          <section class="rounded-xl border bg-card p-5 shadow-xs lg:col-span-3">
            <h2 class="mb-3 font-semibold">Actas</h2>
            <ul class="divide-y">
              @for (acta of a.actas; track acta.id) {
                <li class="flex flex-wrap items-center justify-between gap-2 py-2 text-sm">
                  <a class="font-mono font-semibold hover:underline" [routerLink]="['/inventario/actas', acta.id]">{{ acta.codigo }}</a>
                  <span class="text-muted-foreground">{{ acta.tipo }} · v{{ acta.version }} · {{ acta.creadaEn | date: 'dd/MM/yyyy' }}</span>
                  <span class="rounded-full px-2 py-0.5 text-xs font-semibold" [class]="estadosActa[acta.estado]?.clase">{{ estadosActa[acta.estado]?.nombre ?? acta.estado }}</span>
                </li>
              } @empty {
                <li class="py-2 text-sm text-muted-foreground">Sin actas.</li>
              }
            </ul>
          </section>
        </div>
      </div>
    } @else {
      <p class="text-muted-foreground">Cargando...</p>
    }
  `,
})
export class AsignacionDetalle implements OnInit {
  readonly id = input.required<string>();

  private readonly http = inject(ApiService);
  protected readonly sesion = inject(SesionService);

  protected readonly tipos = TIPOS_ASIGNACION;
  protected readonly motivos = MOTIVOS_DEVOLUCION;
  protected readonly estadosActa = ESTADOS_ACTA;
  readonly asignacion = signal<DetalleAsignacion | null>(null);
  readonly noEncontrada = signal(false);

  async ngOnInit(): Promise<void> {
    try {
      this.asignacion.set(await this.http.get<DetalleAsignacion>(`/api/inventario/asignaciones/${this.id()}`));
    } catch (error) {
      ErrorApi.desde(error).estado === 404 ? this.noEncontrada.set(true) : avisos.error(error);
    }
  }
}
