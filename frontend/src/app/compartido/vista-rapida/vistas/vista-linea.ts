import { Component, OnInit, computed, inject, input, signal } from '@angular/core';
import { DatePipe, DecimalPipe } from '@angular/common';
import { ApiService } from '../../../nucleo/api.service';
import { CONFIGURACION } from '../../../nucleo/configuracion';
import { diasHasta } from '../../../inventario/catalogos/contratos-linea';
import { simboloMoneda } from '../../../inventario/catalogos/planes-linea';
import {
  ESTADOS_LINEA,
  HistorialLinea,
  Linea,
  MOTIVOS_DEVOLUCION_LINEA,
  numeroLegible,
} from '../../../inventario/lineas/lineas.modelo';
import { EstadoVista, mensajeDeVista } from '../estado-vista';
import { Ver } from '../ver.directive';

/** Cuántos movimientos del historial se muestran */
const MOVIMIENTOS_VISIBLES = 5;

/** Vista rápida de una línea móvil: su número, operador y plan, quién la tiene y en qué equipo está */
@Component({
  selector: 'nx-vista-linea',
  imports: [DatePipe, DecimalPipe, EstadoVista, Ver],
  template: `
    @if (linea(); as l) {
      <div class="space-y-5">
        <div class="flex items-start gap-4 pr-6">
          @if (l.operadorLogoUrl) {
            <img
              [src]="apiUrl + l.operadorLogoUrl"
              [alt]="'Logo de ' + l.operador"
              class="h-12 w-20 shrink-0 rounded-lg border bg-white object-contain p-1"
            />
          }
          <div class="min-w-0 flex-1">
            <p class="text-xs font-medium text-muted-foreground">Línea</p>
            <h2 class="flex flex-wrap items-center gap-2 text-lg font-semibold">
              <span class="font-mono">{{ numeroLegible(l.numero) }}</span>
              <span
                class="rounded-full px-2 py-0.5 text-xs font-medium"
                [class]="estados[l.estado].clase"
                >{{ estados[l.estado].nombre }}</span
              >
            </h2>
            <p class="text-sm text-muted-foreground">{{ unir(l.operador, l.plan) }}</p>
          </div>
        </div>

        <dl class="grid grid-cols-2 gap-x-4 gap-y-3 text-sm sm:grid-cols-3">
          <div>
            <dt class="text-xs text-muted-foreground">Cargo fijo</dt>
            <dd class="font-medium tabular-nums">
              {{ simbolo(l.moneda) }} {{ l.cargo | number: '1.2-2' }}
            </dd>
            @if (l.aplicaDescuento) {
              <dd class="text-xs text-muted-foreground">Con descuento</dd>
            }
          </div>
          <div>
            <dt class="text-xs text-muted-foreground">Empresa</dt>
            <dd class="font-medium">{{ l.empresa ?? '—' }}</dd>
          </div>
          <div>
            <dt class="text-xs text-muted-foreground">Chip (ICCID)</dt>
            <dd class="font-mono font-medium break-all">{{ l.iccid ?? '—' }}</dd>
          </div>
          <div class="col-span-2">
            <dt class="text-xs text-muted-foreground">Asignada a</dt>
            <dd class="font-medium">
              @if (l.personaId && l.persona) {
                <a class="text-primary hover:underline" nxVer="persona" [nxVerId]="l.personaId">{{
                  l.persona
                }}</a>
              } @else {
                {{ l.persona ?? 'Nadie' }}
              }
            </dd>
          </div>
          <div>
            <dt class="text-xs text-muted-foreground">Equipo</dt>
            <dd class="font-medium">
              @if (l.equipo) {
                <a
                  class="font-mono text-primary hover:underline"
                  nxVer="equipo"
                  [nxVerId]="l.equipo"
                  >{{ l.equipo }}</a
                >
              } @else {
                Solo chip
              }
            </dd>
          </div>
          @if (l.contrato) {
            <div>
              <dt class="text-xs text-muted-foreground">Contrato</dt>
              <dd class="font-medium">{{ l.contrato }}</dd>
              <dd
                class="text-xs"
                [class]="vencido() ? 'text-destructive' : 'text-muted-foreground'"
              >
                {{
                  l.venceContrato
                    ? (vencido() ? 'Venció ' : 'Vence ') + (l.venceContrato | date: 'dd/MM/yyyy')
                    : 'Sin fecha de fin'
                }}
              </dd>
            </div>
          }
          @if (l.fechaActivacion) {
            <div>
              <dt class="text-xs text-muted-foreground">Activación</dt>
              <dd class="font-medium">{{ l.fechaActivacion | date: 'dd/MM/yyyy' }}</dd>
            </div>
          }
        </dl>

        @if (l.observaciones) {
          <div>
            <p class="mb-1 text-xs text-muted-foreground">Observaciones</p>
            <p class="text-sm whitespace-pre-line">{{ l.observaciones }}</p>
          </div>
        }

        <div>
          <p class="mb-1.5 text-xs text-muted-foreground">Últimos movimientos</p>
          @if (movimientos().length > 0) {
            <ul class="divide-y rounded-md border">
              @for (paso of movimientos(); track paso.id) {
                <li class="px-3 py-2 text-sm">
                  <div class="flex items-center justify-between gap-3">
                    <span class="min-w-0 truncate font-medium">
                      @if (paso.personaId) {
                        <a
                          class="text-primary hover:underline"
                          nxVer="persona"
                          [nxVerId]="paso.personaId"
                          >{{ paso.persona }}</a
                        >
                      } @else {
                        {{ paso.persona }}
                      }
                      @if (paso.equipo) {
                        <span class="font-normal text-muted-foreground"> · en </span>
                        <a
                          class="font-mono font-normal text-primary hover:underline"
                          nxVer="equipo"
                          [nxVerId]="paso.equipo"
                          >{{ paso.equipo }}</a
                        >
                      }
                    </span>
                    @if (!paso.fechaDevolucion) {
                      <span
                        class="shrink-0 rounded bg-sky-100 px-1.5 py-0.5 text-xs text-sky-800 dark:bg-sky-950 dark:text-sky-300"
                        >Vigente</span
                      >
                    }
                  </div>
                  <p class="text-xs text-muted-foreground">
                    {{ paso.fechaAsignacion | date: 'dd/MM/yyyy' }}
                    @if (paso.fechaDevolucion) {
                      – {{ paso.fechaDevolucion | date: 'dd/MM/yyyy' }} · {{ motivoDe(paso) }}
                    }
                  </p>
                </li>
              }
            </ul>
            @if (restantes() > 0) {
              <p class="mt-1 text-xs text-muted-foreground">
                Y {{ restantes() }} más en la ficha completa.
              </p>
            }
          } @else {
            <p class="text-sm text-muted-foreground">Aún no se ha asignado a nadie.</p>
          }
        </div>
      </div>
    } @else {
      <nx-estado-vista [error]="error()" />
    }
  `,
})
export class VistaLinea implements OnInit {
  private readonly http = inject(ApiService);
  protected readonly apiUrl = inject(CONFIGURACION).apiUrl;
  protected readonly estados = ESTADOS_LINEA;
  protected readonly numeroLegible = numeroLegible;

  /** El id de la línea */
  readonly id = input.required<string>();

  protected readonly linea = signal<Linea | null>(null);
  protected readonly historial = signal<HistorialLinea[]>([]);
  protected readonly error = signal<string | null>(null);

  /** Los movimientos más recientes (el historial llega del más nuevo al más antiguo) */
  protected readonly movimientos = computed(() => this.historial().slice(0, MOVIMIENTOS_VISIBLES));
  protected readonly restantes = computed(() =>
    Math.max(0, this.historial().length - MOVIMIENTOS_VISIBLES),
  );
  protected readonly vencido = computed(() => {
    const dias = diasHasta(this.linea()?.venceContrato ?? null);
    return dias !== null && dias < 0;
  });

  async ngOnInit(): Promise<void> {
    try {
      const detalle = await this.http.get<{ linea: Linea; historial: HistorialLinea[] }>(
        `/api/inventario/lineas/${encodeURIComponent(this.id())}`,
      );
      this.historial.set(detalle.historial);
      this.linea.set(detalle.linea);
    } catch (error) {
      this.error.set(mensajeDeVista(error));
    }
  }

  /** Une los datos que hay ("Claro · Max 39.90"), sin dejar separadores sueltos */
  protected unir(...partes: (string | null | undefined)[]): string {
    return partes.filter((parte) => !!parte).join(' · ');
  }

  protected simbolo(moneda: string): string {
    return simboloMoneda(moneda);
  }

  /** Por qué se devolvió, en palabras */
  protected motivoDe(paso: HistorialLinea): string {
    return (
      MOTIVOS_DEVOLUCION_LINEA[paso.motivoDevolucion ?? ''] ?? paso.motivoDevolucion ?? 'Devuelta'
    );
  }
}
