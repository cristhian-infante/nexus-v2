import { DatePipe } from '@angular/common';
import { Component, computed, effect, inject, input, signal, untracked } from '@angular/core';
import { RouterLink } from '@angular/router';
import { NgIcon, provideIcons } from '@ng-icons/core';
import { lucideClipboardCheck, lucideClipboardList, lucideFileText, lucideHand, lucidePlus, lucideSettings2, lucideUpload, lucideX } from '@ng-icons/lucide';
import { HlmButtonImports } from '@spartan-ng/helm/button';
import { HlmInputImports } from '@spartan-ng/helm/input';
import { HlmTableImports } from '@spartan-ng/helm/table';
import { FiltroMultiple } from '../../compartido/filtro-multiple';
import { PanelFiltros } from '../../compartido/panel-filtros';
import { ListadoServidor } from '../../compartido/listado';
import { OrdenColumna } from '../../compartido/orden-columna';
import { Paginacion } from '../../compartido/paginacion';
import { ApiService, Pagina } from '../../nucleo/api.service';
import { avisos } from '../../nucleo/avisos';
import { SesionService } from '../../nucleo/sesion.service';
import { EstadoSolicitudInsignia } from './estado-solicitud';
import { API_SOLICITUDES, Bandeja, FilaSolicitud, Vista, iniciales } from './solicitudes.modelo';

interface Tarjeta {
  clave: Vista;
  titulo: string;
  valor: number | null;
  icono: string;
  color: string;
}

/**
 * Bandeja de solicitudes (Index de v1): mis solicitudes, por aprobar y, para TI, por atender y
 * todas. La vista viaja en la URL (?vista=...) para que los avisos y enlaces lleguen a la correcta.
 */
@Component({
  selector: 'nx-solicitudes',
  imports: [DatePipe, RouterLink, NgIcon, HlmButtonImports, HlmInputImports, HlmTableImports, FiltroMultiple, PanelFiltros, Paginacion, EstadoSolicitudInsignia, OrdenColumna],
  providers: [provideIcons({ lucideClipboardCheck, lucideClipboardList, lucideFileText, lucideHand, lucidePlus, lucideSettings2, lucideUpload, lucideX })],
  template: `
    <div class="flex flex-col gap-5">
      <div class="flex flex-col gap-3 md:flex-row md:items-end md:justify-between">
        <div>
          <p class="text-xs font-semibold tracking-wider text-primary uppercase">Mesa de ayuda</p>
          <h1 class="text-2xl font-bold tracking-tight">Solicitudes de accesos y equipos</h1>
          <p class="text-sm text-muted-foreground">Correo, SIGA, SAP, cuentas de IA y equipos. Aprueban el primer filtro, el jefe y el gerente del área; luego atiende TI.</p>
        </div>
        <div class="flex items-center gap-2">
          @if (sesion.puede('soporte.solicitudes.configurar')) {
            <input #archivoLista type="file" accept=".csv,text/csv" class="hidden" (change)="importar($event)" />
            <button hlmBtn variant="outline" [disabled]="importando()" title="Crear las solicitudes del CSV de la lista de Microsoft" (click)="archivoLista.click()">
              <ng-icon name="lucideUpload" class="mr-1.5" /> {{ importando() ? 'Importando…' : 'Importar lista' }}
            </button>
            <a hlmBtn variant="outline" routerLink="/soporte/solicitudes/areas"><ng-icon name="lucideSettings2" class="mr-1.5" /> Áreas y aprobadores</a>
          }
          @if (sesion.puede('soporte.solicitudes.crear')) {
            <a hlmBtn class="nx-fab" routerLink="/soporte/solicitudes/nueva"><ng-icon name="lucidePlus" /><span>Nueva solicitud</span></a>
          }
        </div>
      </div>

      @if (importacion(); as i) {
        <div class="flex items-start justify-between gap-3 rounded-xl border bg-card p-4 text-sm shadow-xs">
          <div class="space-y-1">
            <p class="font-medium">{{ i.mensaje }}</p>
            @if (i.requierenAtencion > 0) {
              <p class="text-muted-foreground">Las que requieren atención están en <a class="font-medium text-primary underline" [routerLink]="[]" [queryParams]="{ vista: 'ti' }">Por atender</a>: ábrelas y elige su área para enviarlas a sus aprobadores.</p>
            }
            @if (i.avisos.length) {
              <ul class="list-disc space-y-0.5 pl-5 text-muted-foreground">
                @for (aviso of i.avisos; track aviso) {
                  <li>{{ aviso }}</li>
                }
              </ul>
            }
          </div>
          <button hlmBtn variant="ghost" size="icon-sm" aria-label="Cerrar" (click)="importacion.set(null)"><ng-icon name="lucideX" /></button>
        </div>
      }

      @if (bandeja(); as b) {
        <div class="grid grid-cols-2 gap-3" [class]="b.esTi ? 'xl:grid-cols-4' : 'lg:max-w-2xl'">
          @for (t of tarjetas(); track t.clave) {
            <a
              [routerLink]="[]"
              [queryParams]="{ vista: t.clave }"
              class="flex items-center gap-3 rounded-xl border bg-card p-4 shadow-xs transition"
              [class]="b.vista === t.clave ? 'border-primary ring-2 ring-primary/15' : 'hover:border-primary/40 hover:shadow-sm'"
            >
              <span class="flex size-10 shrink-0 items-center justify-center rounded-lg" [class]="t.color"><ng-icon [name]="t.icono" size="20" /></span>
              <div class="min-w-0">
                @if (t.valor !== null) {
                  <span class="block text-2xl leading-none font-bold tabular-nums">{{ t.valor }}</span>
                }
                <span class="block leading-tight font-medium" [class]="t.valor !== null ? 'mt-1 line-clamp-2 text-xs text-muted-foreground' : 'text-sm'">{{ t.titulo }}</span>
              </div>
            </a>
          }
        </div>
      }

      <div class="flex flex-col gap-2 sm:flex-row sm:items-center">
        <input
          hlmInput
          class="w-full sm:max-w-md"
          placeholder="Buscar por código (RQ-12), persona o quién la pidió..."
          [value]="listado.busqueda()"
          (input)="listado.buscar($any($event.target).value)"
        />
        <nx-panel-filtros>
          <nx-filtro-multiple titulo="Estado" [opciones]="opcionesEstado()" [seleccion]="estados()" (seleccionChange)="filtrarEstados($event)" />
        </nx-panel-filtros>
      </div>

      <div hlmTableContainer class="rounded-xl border">
        <table hlmTable>
          <thead hlmTHead>
            <tr hlmTr>
              <th hlmTh nxOrden="persona" [listado]="listado">Solicitud</th>
              <th hlmTh nxOrden="estado" [listado]="listado">Estado</th>
              <th hlmTh nxOrden="siguiente" [listado]="listado">Siguiente paso</th>
              @if (bandeja()?.esTi) {
                <th hlmTh nxOrden="solicitante" [listado]="listado">Pidió</th>
              }
              <th hlmTh nxOrden="enviada" [listado]="listado">Enviada</th>
            </tr>
          </thead>
          <tbody hlmTBody>
            @for (s of filas(); track s.id) {
              <tr hlmTr>
                <td hlmTd>
                  <a [routerLink]="['/soporte/solicitudes', s.id]" class="group flex max-w-[30rem] items-center gap-3">
                    <span class="flex size-9 shrink-0 items-center justify-center rounded-lg bg-primary/10 text-primary"><ng-icon name="lucideFileText" size="18" /></span>
                    <div class="min-w-0">
                      <div class="truncate font-medium group-hover:text-primary">{{ s.personaNombre }}</div>
                      <div class="mt-0.5 flex items-center gap-1.5 text-xs text-muted-foreground">
                        <span class="shrink-0 rounded bg-muted px-1.5 py-px font-mono text-[11px] font-medium whitespace-nowrap text-foreground/80">{{ s.codigo }}</span>
                        <span class="truncate" [title]="s.resumen">{{ s.resumen }}</span>
                      </div>
                    </div>
                  </a>
                </td>
                <td hlmTd><nx-estado-solicitud [estado]="s.estado" [etiqueta]="s.estadoEtiqueta" /></td>
                <td hlmTd>
                  @if (s.aprobadorActual ?? s.tecnico; as quien) {
                    <div class="flex max-w-[13rem] items-center gap-2">
                      <span
                        class="flex size-7 shrink-0 items-center justify-center rounded-full text-[11px] font-semibold"
                        [class]="s.tecnico && !s.aprobadorActual ? 'bg-primary/15 text-primary' : 'bg-muted text-muted-foreground'"
                        >{{ iniciales(quien) }}</span
                      >
                      <div class="min-w-0">
                        <div class="truncate text-sm">{{ quien }}</div>
                        <div class="text-[11px] text-muted-foreground">{{ rol(s) }}</div>
                      </div>
                    </div>
                  } @else {
                    <span class="text-xs text-muted-foreground">{{ s.estado === 'aprobada' ? 'Espera que TI la tome' : '—' }}</span>
                  }
                </td>
                @if (bandeja()?.esTi) {
                  <td hlmTd>
                    <div class="max-w-[12rem]">
                      <div class="truncate text-sm">{{ s.solicitante }}</div>
                      @if (s.area) {
                        <div class="truncate text-xs text-muted-foreground">{{ s.area }}</div>
                      }
                    </div>
                  </td>
                }
                <td hlmTd class="text-xs whitespace-nowrap text-muted-foreground">{{ s.creadaEn | date: 'dd/MM/yyyy HH:mm' }}</td>
              </tr>
            } @empty {
              <tr hlmTr>
                <td hlmTd [attr.colspan]="bandeja()?.esTi ? 5 : 4" class="py-8 text-center text-muted-foreground" [attr.aria-busy]="listado.cargando()">
                  {{ listado.cargando() ? 'Cargando...' : bandeja()?.vista === 'por_aprobar' ? 'No tienes solicitudes por aprobar' : 'No hay solicitudes' }}
                </td>
              </tr>
            }
          </tbody>
        </table>
      </div>
      @if (bandeja()) {
        <nx-paginacion [pagina]="listado.pagina()" [ultimaPagina]="listado.ultimaPagina()" [total]="listado.total()" (cambiar)="listado.irA($event)" />
      }
    </div>
  `,
})
export class Solicitudes {
  /** De la URL: ?vista=mias|por_aprobar|ti|todas (sin ella, el servidor elige la que corresponde) */
  readonly vista = input<string>();

  private readonly http = inject(ApiService);
  protected readonly sesion = inject(SesionService);
  protected readonly iniciales = iniciales;

  readonly bandeja = signal<Bandeja | null>(null);
  readonly estados = signal<string[]>([]);

  /** Búsqueda, página y orden; la bandeja completa (vista, contadores, estados) queda en bandeja() */
  readonly listado: ListadoServidor<FilaSolicitud> = new ListadoServidor<FilaSolicitud>((busqueda, pagina, orden) => this.traer(busqueda, pagina, orden));
  readonly filas = this.listado.filas;
  readonly opcionesEstado = computed(() => this.bandeja()?.estados ?? []);
  readonly tarjetas = computed<Tarjeta[]>(() => {
    const b = this.bandeja();
    if (!b) {
      return [];
    }
    const tarjetas: Tarjeta[] = [
      { clave: 'por_aprobar', titulo: 'Por aprobar', valor: b.resumen.porAprobar, icono: 'lucideClipboardCheck', color: 'text-amber-600 bg-amber-500/10' },
      { clave: 'mias', titulo: 'Mis solicitudes', valor: b.resumen.miasActivas, icono: 'lucideFileText', color: 'text-sky-600 bg-sky-500/10' },
    ];
    if (b.esTi) {
      tarjetas.push(
        { clave: 'ti', titulo: 'Por atender', valor: b.resumen.tiSinTomar, icono: 'lucideClipboardList', color: 'text-indigo-600 bg-indigo-500/10' },
        { clave: 'todas', titulo: 'Todas', valor: null, icono: 'lucideHand', color: 'text-slate-600 bg-slate-500/10' },
      );
    }

    return tarjetas;
  });

  private pedidoActual = 0;

  constructor() {
    // Al cambiar de bandeja (?vista=) se vuelve a la página 1
    effect(() => {
      this.vista();
      untracked(() => this.listado.cargar(1));
    });
  }

  /** Resultado de la última importación de la lista de Microsoft */
  readonly importacion = signal<{ creadas: number; requierenAtencion: number; omitidas: number; avisos: string[]; mensaje: string } | null>(null);
  readonly importando = signal(false);

  /** Crea las solicitudes del CSV de la lista de Microsoft (las que ya están, por su número, no se repiten) */
  async importar(evento: Event): Promise<void> {
    const entrada = evento.target as HTMLInputElement;
    const archivo = entrada.files?.[0];
    entrada.value = '';
    if (!archivo) {
      return;
    }
    const envio = new FormData();
    envio.append('archivo', archivo);
    this.importando.set(true);
    try {
      const resultado = await this.http.post<{ creadas: number; requierenAtencion: number; omitidas: number; avisos: string[]; mensaje: string }>(
        `${API_SOLICITUDES}/importar`,
        envio,
      );
      this.importacion.set(resultado);
      avisos.exito(resultado.mensaje);
      await this.listado.cargar(1);
    } catch (error) {
      avisos.error(error);
    } finally {
      this.importando.set(false);
    }
  }

  rol(s: FilaSolicitud): string {
    switch (s.estado) {
      case 'requiere_atencion':
        return 'Redirige (TI)';
      case 'pend_filtro':
        return 'Aprueba (primer filtro)';
      case 'pend_jefe':
        return 'Aprueba (jefe)';
      case 'pend_gerencia':
        return 'Aprueba (gerente)';
      default:
        return 'Atiende (TI)';
    }
  }

  filtrarEstados(estados: string[]): void {
    this.estados.set(estados);
    this.listado.cargar(1);
  }

  /**
   * Trae la bandeja y guarda vista, contadores y estados; al listado le devuelve su página. Si falla,
   * avisa y la tabla se queda con lo último que tenía.
   */
  private async traer(busqueda: string, pagina: number, orden: string): Promise<Pagina<FilaSolicitud>> {
    const pedido = ++this.pedidoActual;
    try {
      // Varios estados: se repite el parámetro (?estado=a&estado=b)
      const estados = this.estados();
      const consulta = new URLSearchParams();
      for (const estado of estados) {
        consulta.append('estado', estado);
      }
      const ruta = estados.length ? `${API_SOLICITUDES}?${consulta}` : API_SOLICITUDES;
      const bandeja = await this.http.get<Bandeja>(ruta, { vista: this.vista() ?? this.bandeja()?.vista, busqueda, pagina, orden });
      // Si llegó otro pedido mientras tanto, la bandeja de este ya no vale (el listado también lo descarta)
      if (pedido === this.pedidoActual) {
        this.bandeja.set(bandeja);
      }

      return bandeja.solicitudes;
    } catch (error) {
      avisos.error(error);

      return this.bandeja()?.solicitudes ?? { datos: [], pagina: 1, porPagina: 0, total: 0, ultimaPagina: 1 };
    }
  }
}
