import { Component, OnInit, inject, input, signal } from '@angular/core';
import { EnlaceRemotoPipe } from '../../enlace-remoto.pipe';
import { DatePipe } from '@angular/common';
import { NgIcon, provideIcons } from '@ng-icons/core';
import { lucideCopy, lucideScreenShare } from '@ng-icons/lucide';
import { ApiService } from '../../../nucleo/api.service';
import { avisos } from '../../../nucleo/avisos';
import { CONFIGURACION } from '../../../nucleo/configuracion';
import { DetalleEquipo, ESTADOS } from '../../../inventario/equipos/equipos.modelo';
import { EstadoVista, mensajeDeVista } from '../estado-vista';
import { Ver } from '../ver.directive';

const NOMBRES_REMOTOS: Record<string, string> = {
  anydesk: 'AnyDesk',
  rustdesk: 'RustDesk',
  teamviewer: 'TeamViewer',
};

/** Vista rápida de un equipo: qué es, dónde está, quién lo tiene y cómo conectarse */
@Component({
  selector: 'nx-vista-equipo',
  imports: [EnlaceRemotoPipe, DatePipe, NgIcon, EstadoVista, Ver],
  providers: [provideIcons({ lucideCopy, lucideScreenShare })],
  template: `
    @if (equipo(); as eq) {
      <div class="space-y-5">
        <div class="flex items-start gap-4 pr-6">
          @if (eq.imagen) {
            <img
              [src]="apiUrl + eq.imagen.url"
              alt=""
              class="size-20 shrink-0 rounded-lg border bg-white object-contain p-1"
            />
          }
          <div class="min-w-0 flex-1">
            <p class="text-xs font-medium text-muted-foreground">Equipo</p>
            <h2 class="flex flex-wrap items-center gap-2 text-lg font-semibold">
              <span class="font-mono">{{ eq.etiqueta }}</span>
              <span
                class="rounded-full px-2 py-0.5 text-xs font-medium"
                [class]="estados[eq.estado].clase"
                >{{ estados[eq.estado].nombre }}</span
              >
            </h2>
            <p class="text-sm text-muted-foreground">{{ queEs(eq) }}</p>
          </div>
        </div>

        <dl class="grid grid-cols-2 gap-x-4 gap-y-3 text-sm sm:grid-cols-3">
          <div>
            <dt class="text-xs text-muted-foreground">
              {{
                eq.categoriaActivo === 'MOVIL'
                  ? eq.imei2
                    ? 'IMEI 1 / IMEI 2'
                    : 'IMEI'
                  : 'N° de serie'
              }}
            </dt>
            <dd class="font-mono font-medium break-all">{{ eq.numeroSerie ?? '—' }}</dd>
            @if (eq.imei2) {
              <dd class="font-mono font-medium">{{ eq.imei2 }}</dd>
            }
          </div>
          <div>
            <dt class="text-xs text-muted-foreground">Empresa</dt>
            <dd class="font-medium">{{ eq.empresa?.nombre ?? '—' }}</dd>
          </div>
          <div>
            <dt class="text-xs text-muted-foreground">Sede</dt>
            <dd class="font-medium">{{ eq.sede?.nombre ?? '—' }}</dd>
          </div>
          <div class="col-span-2 sm:col-span-3">
            <dt class="text-xs text-muted-foreground">Asignado a</dt>
            <dd class="font-medium">
              @if (eq.asignacionActual; as a) {
                <a class="text-primary hover:underline" nxVer="asignacion" [nxVerId]="a.id">{{
                  a.persona ?? 'Sin persona'
                }}</a>
                <span class="text-xs font-normal text-muted-foreground">
                  · desde {{ a.desde | date: 'dd/MM/yyyy' }}</span
                >
              } @else {
                Nadie
              }
            </dd>
          </div>
          @if (eq.nombrePc) {
            <div>
              <dt class="text-xs text-muted-foreground">Nombre de PC</dt>
              <dd class="font-mono font-medium">{{ eq.nombrePc }}</dd>
            </div>
          }
          @if (eq.ip) {
            <div>
              <dt class="text-xs text-muted-foreground">IP</dt>
              <dd class="font-mono font-medium">{{ eq.ip }}</dd>
            </div>
          }
          @if (eq.macWifi) {
            <div>
              <dt class="text-xs text-muted-foreground">MAC WiFi</dt>
              <dd class="font-mono font-medium">{{ eq.macWifi }}</dd>
            </div>
          }
          @if (eq.macEthernet) {
            <div>
              <dt class="text-xs text-muted-foreground">MAC Ethernet</dt>
              <dd class="font-mono font-medium">{{ eq.macEthernet }}</dd>
            </div>
          }
          @if (eq.sistemaOperativo) {
            <div>
              <dt class="text-xs text-muted-foreground">Sistema operativo</dt>
              <dd class="font-medium">{{ eq.sistemaOperativo.nombre }}</dd>
            </div>
          }
        </dl>

        @if (eq.accesosRemotos.length > 0) {
          <div>
            <p class="mb-1.5 text-xs text-muted-foreground">Acceso remoto</p>
            <div class="divide-y rounded-md border">
              @for (acceso of eq.accesosRemotos; track acceso.herramienta) {
                <div class="flex items-center justify-between gap-2 px-3 py-1.5 text-sm">
                  <span class="flex items-center gap-2 text-muted-foreground"
                    ><ng-icon name="lucideScreenShare" size="14" />{{
                      nombreRemoto(acceso.herramienta)
                    }}</span
                  >
                  <span class="flex items-center gap-1">
                    @if (acceso.herramienta | enlaceRemoto: acceso.codigo; as enlace) {
                      <a
                        [href]="enlace"
                        class="font-mono font-medium text-primary hover:underline"
                        [title]="'Abrir ' + nombreRemoto(acceso.herramienta) + ' y conectarse'"
                        >{{ acceso.codigo }}</a
                      >
                    } @else {
                      <span class="font-mono font-medium select-all">{{ acceso.codigo }}</span>
                    }
                    <button
                      type="button"
                      class="grid size-7 place-items-center rounded-md text-muted-foreground hover:bg-muted hover:text-foreground"
                      title="Copiar código"
                      aria-label="Copiar código"
                      (click)="copiar(acceso.codigo)"
                    >
                      <ng-icon name="lucideCopy" size="14" />
                    </button>
                  </span>
                </div>
              }
            </div>
          </div>
        }

        @if (eq.notasCondicion) {
          <div>
            <p class="mb-1 text-xs text-muted-foreground">Notas</p>
            <p class="text-sm whitespace-pre-line">{{ eq.notasCondicion }}</p>
          </div>
        }
      </div>
    } @else {
      <nx-estado-vista [error]="error()" />
    }
  `,
})
export class VistaEquipo implements OnInit {
  private readonly http = inject(ApiService);
  protected readonly apiUrl = inject(CONFIGURACION).apiUrl;
  protected readonly estados = ESTADOS;

  /** La etiqueta del equipo */
  readonly id = input.required<string>();

  protected readonly equipo = signal<DetalleEquipo | null>(null);
  protected readonly error = signal<string | null>(null);

  async ngOnInit(): Promise<void> {
    try {
      this.equipo.set(
        await this.http.get<DetalleEquipo>(
          `/api/inventario/equipos/${encodeURIComponent(this.id())}`,
        ),
      );
    } catch (error) {
      this.error.set(mensajeDeVista(error));
    }
  }

  protected queEs(equipo: DetalleEquipo): string {
    return (
      [equipo.tipoActivo?.nombre, equipo.fabricante?.nombre, equipo.modelo?.nombre]
        .filter(Boolean)
        .join(' · ') || 'Sin tipo ni modelo'
    );
  }

  protected nombreRemoto(valor: string): string {
    return NOMBRES_REMOTOS[valor.toLowerCase()] ?? valor;
  }

  protected async copiar(codigo: string): Promise<void> {
    try {
      await navigator.clipboard.writeText(codigo.replace(/\s+/g, ''));
      avisos.exito('Código copiado.');
    } catch {
      avisos.error('No se pudo copiar el código.');
    }
  }
}
