import { Component, OnInit, inject, input, signal } from '@angular/core';
import { DatePipe } from '@angular/common';
import { ApiService } from '../../../nucleo/api.service';
import {
  ESTADOS_ACTA,
  MOTIVOS_DEVOLUCION,
  TIPOS_ASIGNACION,
} from '../../../inventario/asignaciones/asignaciones.modelo';
import { EstadoVista, mensajeDeVista } from '../estado-vista';
import { Ver } from '../ver.directive';

/** Lo que usa la vista de GET /api/inventario/asignaciones/{id} */
interface DetalleAsignacion {
  id: number;
  fechaAsignacion: string;
  fechaDevolucionEstimada: string | null;
  fechaDevolucion: string | null;
  tipoAsignacion: string | null;
  motivoDevolucion: string | null;
  observaciones: string | null;
  eliminadaEn: string | null;
  equipo: {
    etiqueta: string | null;
    tipo: string | null;
    fabricante: string | null;
    modelo: string | null;
  };
  persona: {
    id: number | null;
    nombre: string | null;
    empresa: string | null;
    sede: string | null;
    cargo: string | null;
  };
  actas: {
    id: number;
    codigo: string;
    tipo: string;
    estado: string;
    version: number;
    creadaEn: string;
  }[];
}

/** Vista rápida de una asignación: qué equipo, a quién, desde cuándo y cómo va su acta */
@Component({
  selector: 'nx-vista-asignacion',
  imports: [DatePipe, EstadoVista, Ver],
  template: `
    @if (asignacion(); as a) {
      <div class="space-y-5">
        <div class="pr-6">
          <p class="text-xs font-medium text-muted-foreground">Asignación</p>
          <h2 class="flex flex-wrap items-center gap-2 text-lg font-semibold">
            <span>#{{ a.id }}</span>
            <span class="rounded-full bg-muted px-2 py-0.5 text-xs font-medium">{{
              tipos[a.tipoAsignacion ?? ''] ?? a.tipoAsignacion ?? 'Sin tipo'
            }}</span>
            @if (a.fechaDevolucion) {
              <span
                class="rounded-full bg-zinc-200 px-2 py-0.5 text-xs font-medium text-zinc-700 dark:bg-zinc-800 dark:text-zinc-300"
                >Devuelta</span
              >
            } @else {
              <span
                class="rounded-full bg-emerald-100 px-2 py-0.5 text-xs font-medium text-emerald-800 dark:bg-emerald-950 dark:text-emerald-300"
                >Vigente</span
              >
            }
            @if (a.eliminadaEn) {
              <span
                class="rounded-full bg-red-100 px-2 py-0.5 text-xs font-medium text-red-800 dark:bg-red-950 dark:text-red-300"
                >Eliminada</span
              >
            }
          </h2>
          <p class="text-sm text-muted-foreground">
            {{ unir(a.persona.empresa, a.persona.sede) || 'Sin empresa ni sede' }}
          </p>
        </div>

        <dl class="grid grid-cols-2 gap-x-4 gap-y-3 text-sm sm:grid-cols-3">
          <div class="col-span-2 sm:col-span-3">
            <dt class="text-xs text-muted-foreground">Persona</dt>
            <dd class="font-medium">
              @if (a.persona.id) {
                <a class="text-primary hover:underline" nxVer="persona" [nxVerId]="a.persona.id">{{
                  a.persona.nombre ?? 'Sin nombre'
                }}</a>
              } @else {
                {{ a.persona.nombre ?? '—' }}
              }
            </dd>
            @if (a.persona.cargo) {
              <dd class="text-xs text-muted-foreground">{{ a.persona.cargo }}</dd>
            }
          </div>
          <div class="col-span-2 sm:col-span-3">
            <dt class="text-xs text-muted-foreground">Equipo</dt>
            <dd class="font-medium">
              @if (a.equipo.etiqueta) {
                <a
                  class="font-mono text-primary hover:underline"
                  nxVer="equipo"
                  [nxVerId]="a.equipo.etiqueta"
                  >{{ a.equipo.etiqueta }}</a
                >
              } @else {
                —
              }
              <span class="text-xs font-normal text-muted-foreground">
                ·
                {{
                  unir(a.equipo.tipo, a.equipo.fabricante, a.equipo.modelo) || 'Sin tipo ni modelo'
                }}</span
              >
            </dd>
          </div>
          <div>
            <dt class="text-xs text-muted-foreground">Asignado</dt>
            <dd class="font-medium">{{ a.fechaAsignacion | date: 'dd/MM/yyyy' }}</dd>
          </div>
          @if (a.fechaDevolucion) {
            <div>
              <dt class="text-xs text-muted-foreground">Devuelto</dt>
              <dd class="font-medium">{{ a.fechaDevolucion | date: 'dd/MM/yyyy' }}</dd>
              @if (a.motivoDevolucion) {
                <dd class="text-xs text-muted-foreground">
                  {{ motivos[a.motivoDevolucion] ?? a.motivoDevolucion }}
                </dd>
              }
            </div>
          } @else if (a.fechaDevolucionEstimada) {
            <div>
              <dt class="text-xs text-muted-foreground">Devolución estimada</dt>
              <dd class="font-medium">{{ a.fechaDevolucionEstimada | date: 'dd/MM/yyyy' }}</dd>
            </div>
          }
        </dl>

        <div>
          <p class="mb-1.5 text-xs text-muted-foreground">Actas ({{ a.actas.length }})</p>
          @if (a.actas.length > 0) {
            <ul class="divide-y rounded-md border">
              @for (acta of a.actas; track acta.id) {
                <li class="flex items-center justify-between gap-3 px-3 py-2 text-sm">
                  <span class="min-w-0 truncate">
                    <a
                      class="font-mono font-medium text-primary hover:underline"
                      nxVer="acta"
                      [nxVerId]="acta.id"
                      >{{ acta.codigo }}</a
                    >
                    <span class="text-muted-foreground">
                      · {{ acta.creadaEn | date: 'dd/MM/yyyy' }}</span
                    >
                  </span>
                  <span
                    class="shrink-0 rounded-full px-2 py-0.5 text-xs font-medium"
                    [class]="estadosActa[acta.estado]?.clase ?? 'bg-muted'"
                  >
                    {{ estadosActa[acta.estado]?.nombre ?? acta.estado }}
                  </span>
                </li>
              }
            </ul>
          } @else {
            <p class="text-sm text-muted-foreground">Esta asignación no tiene actas.</p>
          }
        </div>

        @if (a.observaciones) {
          <div>
            <p class="mb-1 text-xs text-muted-foreground">Observaciones</p>
            <p class="text-sm whitespace-pre-line">{{ a.observaciones }}</p>
          </div>
        }
      </div>
    } @else {
      <nx-estado-vista [error]="error()" />
    }
  `,
})
export class VistaAsignacion implements OnInit {
  private readonly http = inject(ApiService);
  protected readonly tipos = TIPOS_ASIGNACION;
  protected readonly motivos = MOTIVOS_DEVOLUCION;
  protected readonly estadosActa = ESTADOS_ACTA;

  /** El id de la asignación */
  readonly id = input.required<string>();

  protected readonly asignacion = signal<DetalleAsignacion | null>(null);
  protected readonly error = signal<string | null>(null);

  /** Une los datos que hay ("Laptop · Lenovo · T14"), sin dejar separadores sueltos */
  protected unir(...partes: (string | null | undefined)[]): string {
    return partes.filter((parte) => !!parte).join(' · ');
  }

  async ngOnInit(): Promise<void> {
    try {
      this.asignacion.set(
        await this.http.get<DetalleAsignacion>(
          `/api/inventario/asignaciones/${encodeURIComponent(this.id())}`,
        ),
      );
    } catch (error) {
      this.error.set(mensajeDeVista(error));
    }
  }
}
