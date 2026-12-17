import { DatePipe } from '@angular/common';
import { Component, OnInit, effect, inject, signal, untracked } from '@angular/core';
import { RouterLink } from '@angular/router';
import { HlmButtonImports } from '@spartan-ng/helm/button';
import { HlmInputImports } from '@spartan-ng/helm/input';
import { HlmTableImports } from '@spartan-ng/helm/table';
import { FiltroMultiple, OpcionFiltro } from '../../compartido/filtro-multiple';
import { PanelFiltros } from '../../compartido/panel-filtros';
import { ListadoServidor } from '../../compartido/listado';
import { OrdenColumna } from '../../compartido/orden-columna';
import { Paginacion } from '../../compartido/paginacion';
import { ApiService, Pagina } from '../../nucleo/api.service';
import { SesionService } from '../../nucleo/sesion.service';
import { API_VACACIONES, CLASES_ESTADO, ESTADOS_VACACION, FilaVacacion } from './vacaciones.modelo';
import { conservarEnUrl } from '../../compartido/listado-en-url';
import { CalendarioVacaciones } from './calendario-vacaciones';

/** Vacaciones del personal de TI (index de v1): búsqueda y filtro de estado. Las registra cada colaborador desde Mis vacaciones. */
@Component({
  selector: 'nx-vacaciones',
  imports: [CalendarioVacaciones, FiltroMultiple, PanelFiltros, RouterLink, DatePipe, HlmButtonImports, HlmInputImports, HlmTableImports, Paginacion, OrdenColumna],
  template: `
    <div class="flex flex-col gap-4">
      <div class="flex flex-col gap-2 md:flex-row md:items-center md:justify-between">
        <div>
          <h1 class="text-2xl font-bold tracking-tight">Vacaciones</h1>
          <p class="text-sm text-muted-foreground">Cada colaborador de TI solicita las suyas; aquí se revisan, aprueban y firman</p>
        </div>
        <div class="flex flex-wrap gap-2">
          @if (porRevisar() > 0) {
            <button hlmBtn variant="outline" class="border-amber-300 text-amber-800 hover:bg-amber-50 dark:border-amber-800 dark:text-amber-300 dark:hover:bg-amber-950/40" (click)="vista.set('listado'); estados.set(['por_revisar'])">
              <span class="grid size-5 place-items-center rounded-full bg-amber-500 text-[11px] font-bold text-white">{{ porRevisar() }}</span>
              por revisar
            </button>
          }
          @if (sesion.puede('operaciones.vacaciones.colaborador')) {
            <a hlmBtn variant="outline" routerLink="/operaciones/vacaciones/mias">Mis vacaciones</a>
          }
        </div>
      </div>

      <div class="inline-flex w-fit rounded-lg border bg-muted/40 p-0.5" role="tablist" aria-label="Vista">
        <button type="button" role="tab" class="rounded-md px-3 py-1.5 text-sm font-medium transition-colors"
          [class]="vista() === 'listado' ? 'bg-background text-foreground shadow-xs' : 'text-muted-foreground hover:text-foreground'"
          [attr.aria-selected]="vista() === 'listado'" (click)="vista.set('listado')">Listado</button>
        <button type="button" role="tab" class="rounded-md px-3 py-1.5 text-sm font-medium transition-colors"
          [class]="vista() === 'calendario' ? 'bg-background text-foreground shadow-xs' : 'text-muted-foreground hover:text-foreground'"
          [attr.aria-selected]="vista() === 'calendario'" (click)="vista.set('calendario')">Calendario</button>
      </div>

      @if (vista() === 'calendario') {
        <nx-calendario-vacaciones />
      } @else {
      <div class="flex flex-wrap gap-2">
        <input hlmInput class="w-full max-w-sm" placeholder="Buscar por código, colaborador o DNI..." [value]="listado.busqueda()" (input)="listado.buscar($any($event.target).value)" />
        <nx-panel-filtros>
          <nx-filtro-multiple titulo="Estado" [opciones]="opcionesEstado" [(seleccion)]="estados" />
        </nx-panel-filtros>
      </div>

      <div class="space-y-2 md:hidden">
        @for (v of listado.filas(); track v.id) {
          <a class="block rounded-xl border bg-card p-3.5 shadow-xs active:bg-muted" [routerLink]="['/operaciones/vacaciones', v.id]">
            <div class="flex items-center justify-between gap-2">
              <span class="font-mono text-sm font-semibold">{{ v.codigo }}</span>
              <span class="rounded-full px-2 py-0.5 text-xs font-semibold" [class]="clases[v.estado]">{{ v.estadoEtiqueta }}</span>
            </div>
            <p class="mt-1 truncate font-medium">{{ v.colaborador }}</p>
            <div class="mt-1 flex items-center justify-between gap-2 text-xs text-muted-foreground">
              <span class="tabular-nums">{{ v.fechaInicio | date: 'dd/MM' }} – {{ v.fechaFin | date: 'dd/MM/yyyy' }} · {{ v.dias }} {{ v.dias === 1 ? 'día' : 'días' }}</span>
              @if (v.firmado) {
                <span class="font-medium text-emerald-700 dark:text-emerald-400">Firmado</span>
              } @else if (v.tieneFormato) {
                <span>Formato subido</span>
              } @else {
                <span>Sin formato</span>
              }
            </div>
          </a>
        } @empty {
          <p class="py-8 text-center text-muted-foreground">{{ listado.cargando() ? 'Cargando...' : 'No hay vacaciones.' }}</p>
        }
      </div>

      <div hlmTableContainer class="hidden rounded-xl border md:block">
        <table hlmTable>
          <thead hlmTHead>
            <tr hlmTr><th hlmTh nxOrden="codigo" [listado]="listado">Código</th><th hlmTh nxOrden="estado" [listado]="listado">Estado</th><th hlmTh nxOrden="colaborador" [listado]="listado">Colaborador</th><th hlmTh nxOrden="inicio" [listado]="listado">Inicio</th><th hlmTh nxOrden="fin" [listado]="listado">Fin</th><th hlmTh class="text-right" nxOrden="dias" [listado]="listado">Días</th><th hlmTh>Formato</th><th hlmTh>Observaciones</th><th hlmTh nxOrden="registradoPor" [listado]="listado">Registrado por</th></tr>
          </thead>
          <tbody hlmTBody>
            @for (v of listado.filas(); track v.id) {
              <tr hlmTr>
                <td hlmTd><a class="font-mono font-semibold hover:underline" [routerLink]="['/operaciones/vacaciones', v.id]">{{ v.codigo }}</a></td>
                <td hlmTd><span class="rounded-full px-2 py-0.5 text-xs font-semibold" [class]="clases[v.estado]">{{ v.estadoEtiqueta }}</span></td>
                <td hlmTd><div>{{ v.colaborador }}</div><div class="text-xs text-muted-foreground">{{ v.documento ?? '' }}</div></td>
                <td hlmTd>{{ v.fechaInicio | date: 'dd/MM/yyyy' }}</td>
                <td hlmTd>{{ v.fechaFin | date: 'dd/MM/yyyy' }}</td>
                <td hlmTd class="text-right tabular-nums">{{ v.dias }}</td>
                <td hlmTd class="text-xs">
                  @if (v.firmado) {
                    <span class="font-medium text-emerald-700 dark:text-emerald-400">Firmado</span>
                  } @else if (v.tieneFormato) {
                    Subido
                  } @else {
                    <span class="text-muted-foreground">Pendiente</span>
                  }
                </td>
                <td hlmTd class="max-w-56 truncate text-xs text-muted-foreground" [title]="v.observaciones ?? ''">{{ v.observaciones ?? '—' }}</td>
                <td hlmTd class="text-xs">{{ v.registradoPor ?? '—' }}</td>
              </tr>
            } @empty {
              <tr hlmTr><td hlmTd colspan="9" class="py-8 text-center text-muted-foreground" [attr.aria-busy]="listado.cargando()">{{ listado.cargando() ? 'Cargando...' : 'No hay vacaciones.' }}</td></tr>
            }
          </tbody>
        </table>
      </div>
      <nx-paginacion [pagina]="listado.pagina()" [ultimaPagina]="listado.ultimaPagina()" [total]="listado.total()" (cambiar)="listado.irA($event)" />
      }
    </div>

  `,
})
export class Vacaciones implements OnInit {
  private readonly http = inject(ApiService);
  protected readonly sesion = inject(SesionService);

  /** Liquidado y negras ya no se usan (el recorrido termina en Gozado): solo se muestran en registros antiguos */
  protected readonly opcionesEstado: OpcionFiltro[] = Object.entries(ESTADOS_VACACION)
    .filter(([valor]) => !['liquidado', 'negras'].includes(valor))
    .map(([valor, etiqueta]) => ({ valor, etiqueta }));
  protected readonly clases = CLASES_ESTADO;
  /** El listado para gestionar o el calendario del equipo */
  readonly vista = signal<'listado' | 'calendario'>('listado');
  /** Estados elegidos en el filtro (varios a la vez, como v1) */
  readonly estados = signal<string[]>([]);
  readonly porRevisar = signal(0);
  readonly listado = new ListadoServidor<FilaVacacion>((busqueda, pagina, orden) =>
    this.http.get<Pagina<FilaVacacion>>(API_VACACIONES, { busqueda, pagina, orden, estado: this.estados().join(',') }),
  );

  constructor() {
    // Búsqueda, página, orden y filtros en la dirección: al recargar o compartir el enlace se ve lo mismo
    conservarEnUrl(this.listado, { estado: this.estados });

    effect(() => {
      this.estados();
      untracked(() => this.listado.cargar(1));
    });
  }

  async ngOnInit(): Promise<void> {
    // Sin operaciones.vacaciones.ver no se llega aquí: la ruta lo frena (app.routes.ts)
    this.porRevisar.set((await this.http.get<{ total: number }>(`${API_VACACIONES}/por-revisar`)).total);
  }
}
