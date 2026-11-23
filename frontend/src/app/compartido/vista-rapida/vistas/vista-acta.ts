import { Component, OnInit, computed, inject, input, signal } from '@angular/core';
import { DatePipe } from '@angular/common';
import { NgIcon, provideIcons } from '@ng-icons/core';
import { lucidePrinter } from '@ng-icons/lucide';
import { ApiService } from '../../../nucleo/api.service';
import { CONFIGURACION } from '../../../nucleo/configuracion';
import { SesionService } from '../../../nucleo/sesion.service';
import {
  DetalleActa,
  ESTADOS_ACTA,
  TIPOS_ACTA,
  textoSnapshot,
  unir,
} from '../../../actas/actas.modelo';
import { EstadoVista, mensajeDeVista } from '../estado-vista';
import { Ver } from '../ver.directive';

const API = '/api/inventario/actas';

/** Vista rápida de un acta: de qué es, de quién, en qué estado está y quién la firmó */
@Component({
  selector: 'nx-vista-acta',
  imports: [DatePipe, NgIcon, EstadoVista, Ver],
  providers: [provideIcons({ lucidePrinter })],
  template: `
    @if (acta(); as a) {
      <div class="space-y-5">
        <div class="pr-6">
          <p class="text-xs font-medium text-muted-foreground">Acta</p>
          <h2 class="flex flex-wrap items-center gap-2 text-lg font-semibold">
            <span class="font-mono">{{ a.codigo }}</span>
            <span
              class="rounded-full px-2 py-0.5 text-xs font-medium"
              [class]="tipos[a.tipo].clase"
              >{{ tipos[a.tipo].nombre }}</span
            >
            <span
              class="rounded-full px-2 py-0.5 text-xs font-medium"
              [class]="estados[a.estado].clase"
              >{{ estados[a.estado].nombre }}</span
            >
          </h2>
          <p class="text-sm text-muted-foreground">
            Versión {{ a.version }}{{ a.firmadaEnPapel ? ' · firmada en papel' : '' }}
          </p>
        </div>

        <dl class="grid grid-cols-2 gap-x-4 gap-y-3 text-sm sm:grid-cols-3">
          <div class="col-span-2 sm:col-span-3">
            <dt class="text-xs text-muted-foreground">Beneficiario</dt>
            <dd class="font-medium">
              @if (beneficiario().id; as personaId) {
                <a class="text-primary hover:underline" nxVer="persona" [nxVerId]="personaId">{{
                  beneficiario().nombre
                }}</a>
              } @else {
                {{ beneficiario().nombre }}
              }
            </dd>
          </div>
          <div>
            <dt class="text-xs text-muted-foreground">Equipo</dt>
            <dd class="font-medium">
              @if (equipo().etiqueta; as etiqueta) {
                <a
                  class="font-mono text-primary hover:underline"
                  nxVer="equipo"
                  [nxVerId]="etiqueta"
                  >{{ etiqueta }}</a
                >
              } @else {
                —
              }
            </dd>
            @if (equipo().detalle) {
              <dd class="text-xs text-muted-foreground">{{ equipo().detalle }}</dd>
            }
          </div>
          <div>
            <dt class="text-xs text-muted-foreground">Empresa</dt>
            <dd class="font-medium">{{ a.snapshot?.empresa?.razon_social ?? '—' }}</dd>
          </div>
          <div>
            <dt class="text-xs text-muted-foreground">Sede</dt>
            <dd class="font-medium">{{ a.snapshot?.sede?.nombre ?? '—' }}</dd>
          </div>
          <div>
            <dt class="text-xs text-muted-foreground">Generada</dt>
            <dd class="font-medium">{{ a.creadaEn | date: 'dd/MM/yyyy HH:mm' }}</dd>
            @if (a.creadaPor) {
              <dd class="text-xs text-muted-foreground">por {{ a.creadaPor }}</dd>
            }
          </div>
          @if (a.fechaAprobacion) {
            <div>
              <dt class="text-xs text-muted-foreground">Aprobada</dt>
              <dd class="font-medium">{{ a.fechaAprobacion | date: 'dd/MM/yyyy HH:mm' }}</dd>
              @if (a.aprobadoPor) {
                <dd class="text-xs text-muted-foreground">por {{ a.aprobadoPor }}</dd>
              }
            </div>
          }
          @if (a.fechaRechazo) {
            <div>
              <dt class="text-xs text-muted-foreground">Rechazada</dt>
              <dd class="font-medium">{{ a.fechaRechazo | date: 'dd/MM/yyyy HH:mm' }}</dd>
              @if (a.rechazadoPor) {
                <dd class="text-xs text-muted-foreground">por {{ a.rechazadoPor }}</dd>
              }
            </div>
          }
          <div>
            <dt class="text-xs text-muted-foreground">Asignación</dt>
            <dd class="font-medium">
              <a class="text-primary hover:underline" nxVer="asignacion" [nxVerId]="a.asignacionId"
                >#{{ a.asignacionId }}</a
              >
            </dd>
          </div>
        </dl>

        @if (a.motivoRechazo) {
          <div>
            <p class="mb-1 text-xs text-muted-foreground">Motivo del rechazo</p>
            <p class="text-sm whitespace-pre-line">{{ a.motivoRechazo }}</p>
          </div>
        }

        @if (a.firmas.length > 0) {
          <div>
            <p class="mb-1.5 text-xs text-muted-foreground">Firmas ({{ a.firmas.length }})</p>
            <ul class="divide-y rounded-md border">
              @for (firma of a.firmas; track firma.id) {
                <li class="flex items-center justify-between gap-3 px-3 py-2 text-sm">
                  <span class="min-w-0 truncate font-medium">{{ firma.firmante ?? '—' }}</span>
                  <span class="shrink-0 text-xs text-muted-foreground">{{
                    firma.firmadoEn | date: 'dd/MM/yyyy HH:mm'
                  }}</span>
                </li>
              }
            </ul>
          </div>
        }

        @if (puedePdf()) {
          <a
            [href]="urlPdf(a.id)"
            target="_blank"
            rel="noopener"
            class="inline-flex h-9 items-center gap-2 rounded-md border px-3 text-sm font-medium hover:bg-muted"
          >
            <ng-icon name="lucidePrinter" size="16" />{{
              a.firmadaEnPapel ? 'Ver PDF firmado' : 'Ver PDF'
            }}
          </a>
        }
      </div>
    } @else {
      <nx-estado-vista [error]="error()" />
    }
  `,
})
export class VistaActa implements OnInit {
  private readonly http = inject(ApiService);
  private readonly sesion = inject(SesionService);
  private readonly apiUrl = inject(CONFIGURACION).apiUrl;
  protected readonly tipos = TIPOS_ACTA;
  protected readonly estados = ESTADOS_ACTA;

  /** El id del acta */
  readonly id = input.required<string>();

  protected readonly acta = signal<DetalleActa | null>(null);
  protected readonly error = signal<string | null>(null);
  /** Como en la ficha: el PDF se ve solo con el permiso de descargarlo */
  protected readonly puedePdf = computed(() => this.sesion.puede('inventario.actas.descargar-pdf'));

  /** La persona del acta, tal como quedó al generarla */
  protected readonly beneficiario = computed<{ id: string | null; nombre: string }>(() => {
    const persona = this.acta()?.snapshot?.persona ?? {};
    const id = persona['id'];

    return {
      id: typeof id === 'number' || typeof id === 'string' ? String(id) : null,
      nombre: unir([persona['nombres'], persona['apellidos']]) || '—',
    };
  });

  /** El equipo del acta: su etiqueta y qué es */
  protected readonly equipo = computed<{ etiqueta: string | null; detalle: string }>(() => {
    const equipo = this.acta()?.snapshot?.equipo ?? {};

    return {
      etiqueta: textoSnapshot(equipo['etiqueta']),
      detalle: unir([equipo['tipo'], equipo['fabricante'], equipo['modelo']], ' · '),
    };
  });

  async ngOnInit(): Promise<void> {
    try {
      this.acta.set(await this.http.get<DetalleActa>(`${API}/${encodeURIComponent(this.id())}`));
    } catch (error) {
      this.error.set(mensajeDeVista(error));
    }
  }

  /** La misma dirección del PDF que usa la ficha del acta */
  protected urlPdf(id: number): string {
    return `${this.apiUrl}${API}/${id}/pdf`;
  }
}
