import { Component, OnInit, computed, inject, input, signal } from '@angular/core';
import { ApiService } from '../../../nucleo/api.service';
import { EstadoTicketInsignia, PrioridadTicketInsignia } from '../../../soporte/tickets/piezas';
import {
  API_TICKETS,
  Comentario,
  DetalleTicket,
  fechaHora,
} from '../../../soporte/tickets/tickets.modelo';
import { EstadoVista, mensajeDeVista } from '../estado-vista';
import { Ver } from '../ver.directive';

/** Vista rápida de un ticket: qué pasa, en qué estado está, quién lo atiende y cómo va */
@Component({
  selector: 'nx-vista-ticket',
  imports: [EstadoVista, Ver, EstadoTicketInsignia, PrioridadTicketInsignia],
  template: `
    @if (detalle(); as d) {
      <div class="space-y-5">
        <div class="pr-6">
          <p class="text-xs font-medium text-muted-foreground">
            Ticket <span class="font-mono">{{ d.ticket.codigo }}</span>
          </p>
          <h2 class="text-lg font-semibold">{{ d.ticket.titulo }}</h2>
          <div class="mt-1 flex flex-wrap items-center gap-3">
            <nx-estado-ticket [estado]="d.ticket.estado" [etiqueta]="d.ticket.estadoEtiqueta" />
            <nx-prioridad-ticket
              [prioridad]="d.ticket.prioridad"
              [etiqueta]="d.ticket.prioridadEtiqueta"
            />
          </div>
        </div>

        <dl class="grid grid-cols-2 gap-x-4 gap-y-3 text-sm sm:grid-cols-3">
          <div>
            <dt class="text-xs text-muted-foreground">Reportado por</dt>
            <dd class="font-medium">{{ d.ticket.creador ?? '—' }}</dd>
          </div>
          <div>
            <dt class="text-xs text-muted-foreground">Atiende</dt>
            <dd class="font-medium">{{ d.ticket.asignado ?? 'Sin asignar' }}</dd>
          </div>
          <div>
            <dt class="text-xs text-muted-foreground">Sede</dt>
            <dd class="font-medium">{{ d.ticket.sede ?? '—' }}</dd>
          </div>
          <div>
            <dt class="text-xs text-muted-foreground">Categoría</dt>
            <dd class="font-medium">
              {{ unir(d.ticket.grupoEtiqueta, d.ticket.categoria) || '—' }}
            </dd>
          </div>
          <div>
            <dt class="text-xs text-muted-foreground">Creado</dt>
            <dd class="font-medium">{{ fecha(d.ticket.creadoEn) }}</dd>
          </div>
          <div>
            <dt class="text-xs text-muted-foreground">Último cambio</dt>
            <dd class="font-medium">{{ fecha(d.ticket.actualizadoEn) }}</dd>
          </div>
          @if (d.ticket.equipo; as eq) {
            <div class="col-span-2 sm:col-span-3">
              <dt class="text-xs text-muted-foreground">Equipo</dt>
              <dd class="font-medium">
                <a
                  class="font-mono text-primary hover:underline"
                  nxVer="equipo"
                  [nxVerId]="eq.etiqueta"
                  >{{ eq.etiqueta }}</a
                >
                @if (unir(eq.tipo, eq.modelo); as queEs) {
                  <span class="text-xs font-normal text-muted-foreground"> · {{ queEs }}</span>
                }
              </dd>
            </div>
          }
        </dl>

        <div>
          <p class="mb-1 text-xs text-muted-foreground">Descripción</p>
          <p class="line-clamp-5 text-sm whitespace-pre-line">{{ d.ticket.descripcion }}</p>
        </div>

        @if (d.ticket.solucion) {
          <div
            class="rounded-md border border-emerald-200 bg-emerald-50/60 px-3 py-2 dark:border-emerald-900 dark:bg-emerald-950/30"
          >
            <p class="mb-1 text-xs font-medium text-emerald-700 dark:text-emerald-300">
              Solución{{ d.ticket.resueltoEn ? ' · ' + fecha(d.ticket.resueltoEn) : '' }}
            </p>
            @if (d.ticket.problema) {
              <p class="line-clamp-2 text-sm">
                <span class="text-muted-foreground">Problema:</span> {{ d.ticket.problema }}
              </p>
            }
            <p class="line-clamp-4 text-sm whitespace-pre-line">{{ d.ticket.solucion }}</p>
          </div>
        } @else if (ultimaRespuesta(); as r) {
          <div>
            <p class="mb-1 text-xs text-muted-foreground">
              Última respuesta · {{ r.autor ?? '—' }} · {{ fecha(r.creadoEn) }}
            </p>
            <p class="line-clamp-4 rounded-md border px-3 py-2 text-sm whitespace-pre-line">
              {{ r.cuerpo }}
            </p>
          </div>
        }
      </div>
    } @else {
      <nx-estado-vista [error]="error()" />
    }
  `,
})
export class VistaTicket implements OnInit {
  private readonly http = inject(ApiService);
  protected readonly fecha = fechaHora;

  /** El id del ticket */
  readonly id = input.required<string>();

  protected readonly detalle = signal<DetalleTicket | null>(null);
  protected readonly error = signal<string | null>(null);

  /** El último mensaje visible para todos (sin notas internas) que tiene texto */
  protected readonly ultimaRespuesta = computed<Comentario | null>(() => {
    const publicos = (this.detalle()?.comentarios ?? []).filter(
      (comentario) => !comentario.esInterno && !!comentario.cuerpo?.trim(),
    );

    return publicos.length > 0 ? publicos[publicos.length - 1] : null;
  });

  async ngOnInit(): Promise<void> {
    try {
      this.detalle.set(
        await this.http.get<DetalleTicket>(`${API_TICKETS}/${encodeURIComponent(this.id())}`),
      );
    } catch (error) {
      this.error.set(mensajeDeVista(error));
    }
  }

  /** Une los datos que hay ("Soporte técnico · Impresora"), sin dejar separadores sueltos */
  protected unir(...partes: (string | null | undefined)[]): string {
    return partes.filter((parte) => !!parte).join(' · ');
  }
}
