import { DatePipe } from '@angular/common';
import { Component, OnInit, computed, effect, inject, signal, untracked } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { Router, RouterLink } from '@angular/router';
import { HlmButtonImports } from '@spartan-ng/helm/button';
import { HlmDialogImports } from '@spartan-ng/helm/dialog';
import { HlmInputImports } from '@spartan-ng/helm/input';
import { HlmLabelImports } from '@spartan-ng/helm/label';
import { HlmTableImports } from '@spartan-ng/helm/table';
import { HlmTextareaImports } from '@spartan-ng/helm/textarea';
import { FiltroMultiple, OpcionFiltro } from '../../compartido/filtro-multiple';
import { PanelFiltros } from '../../compartido/panel-filtros';
import { ListadoServidor } from '../../compartido/listado';
import { OrdenColumna } from '../../compartido/orden-columna';
import { Paginacion } from '../../compartido/paginacion';
import { ApiService, ErrorApi, Pagina } from '../../nucleo/api.service';
import { avisos } from '../../nucleo/avisos';
import { SesionService } from '../../nucleo/sesion.service';
import { API_VACACIONES, CLASES_ESTADO, ESTADOS_VACACION, FilaVacacion, resumenPeriodo } from './vacaciones.modelo';
import { SelectorBuscable } from '../../compartido/selector-buscable';
import { conservarEnUrl } from '../../compartido/listado-en-url';

/** Vacaciones del personal de TI (index de v1): búsqueda, filtro de estado y registro. */
@Component({
  selector: 'nx-vacaciones',
  imports: [SelectorBuscable, FiltroMultiple, PanelFiltros, RouterLink, DatePipe, FormsModule, HlmButtonImports, HlmDialogImports, HlmInputImports, HlmLabelImports, HlmTableImports, HlmTextareaImports, Paginacion, OrdenColumna],
  template: `
    <div class="flex flex-col gap-4">
      <div class="flex flex-col gap-2 md:flex-row md:items-center md:justify-between">
        <div>
          <h1 class="text-2xl font-bold tracking-tight">Vacaciones</h1>
          <p class="text-sm text-muted-foreground">Vacaciones del personal de TI y sus formatos firmados</p>
        </div>
        <div class="flex flex-wrap gap-2">
          @if (porRevisar() > 0) {
            <button hlmBtn variant="outline" class="border-amber-300 text-amber-800 hover:bg-amber-50 dark:border-amber-800 dark:text-amber-300 dark:hover:bg-amber-950/40" (click)="estados.set(['por_revisar'])">
              <span class="grid size-5 place-items-center rounded-full bg-amber-500 text-[11px] font-bold text-white">{{ porRevisar() }}</span>
              por revisar
            </button>
          }
          @if (sesion.puede('operaciones.vacaciones.colaborador')) {
            <a hlmBtn variant="outline" routerLink="/operaciones/vacaciones/mias">Mis vacaciones</a>
          }
          @if (sesion.puede('operaciones.vacaciones.crear')) {
            <button hlmBtn class="nx-fab" (click)="abrirRegistro()"><svg class="size-4" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M5 12h14"/><path d="M12 5v14"/></svg><span>Registrar vacaciones</span></button>
          }
        </div>
      </div>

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
    </div>

    <hlm-dialog [state]="registrando() ? 'open' : 'closed'" (closed)="registrando.set(false)">
      <hlm-dialog-content *hlmDialogPortal="let ctx" class="sm:max-w-md">
        <form class="space-y-4" (ngSubmit)="registrar()">
          <hlm-dialog-header>
            <h3 hlmDialogTitle>Registrar vacaciones</h3>
            <p hlmDialogDescription>Se le pedirá al colaborador que suba su formato en Excel.</p>
          </hlm-dialog-header>
          <div class="space-y-1.5">
            <label hlmLabel for="colaborador">Colaborador</label>
            <select id="colaborador" name="colaborador" class="h-9 w-full rounded-md border bg-background px-2 text-sm" [(ngModel)]="userId">
              <option [ngValue]="null">Elegir...</option>
              @for (c of colaboradores(); track c.id) {
                <option [ngValue]="c.id">{{ c.nombre }}{{ c.documento ? ' · ' + c.documento : '' }}</option>
              }
            </select>
            @if (errores()['userId']) { <p class="text-sm text-destructive">{{ errores()['userId'] }}</p> }
          </div>
          <div class="grid grid-cols-2 gap-3">
            <div class="space-y-1.5">
              <label hlmLabel for="inicio">Inicio</label>
              <input hlmInput id="inicio" name="inicio" type="date" class="w-full" [(ngModel)]="fechaInicio" (ngModelChange)="inicio.set($event)" />
              @if (errores()['fechaInicio']) { <p class="text-sm text-destructive">{{ errores()['fechaInicio'] }}</p> }
            </div>
            <div class="space-y-1.5">
              <label hlmLabel for="fin">Fin</label>
              <input hlmInput id="fin" name="fin" type="date" class="w-full" [(ngModel)]="fechaFin" (ngModelChange)="fin.set($event)" />
              @if (errores()['fechaFin']) { <p class="text-sm text-destructive">{{ errores()['fechaFin'] }}</p> }
            </div>
          </div>
          @if (periodo(); as p) {
            <p class="-mt-1 text-sm" [class]="p.excede ? 'text-destructive' : 'text-muted-foreground'">{{ p.texto }}</p>
          }
          <div class="space-y-1.5">
            <label hlmLabel for="obs">Observaciones (opcional)</label>
            <textarea hlmTextarea id="obs" name="obs" rows="2" maxlength="500" class="w-full" [(ngModel)]="observaciones"></textarea>
            @if (errores()['observaciones']) { <p class="text-sm text-destructive">{{ errores()['observaciones'] }}</p> }
          </div>
          <hlm-dialog-footer>
            <button hlmBtn type="button" variant="outline" (click)="registrando.set(false)">Cancelar</button>
            <button hlmBtn type="submit" [disabled]="guardando()">{{ guardando() ? 'Guardando...' : 'Registrar' }}</button>
          </hlm-dialog-footer>
        </form>
      </hlm-dialog-content>
    </hlm-dialog>
  `,
})
export class Vacaciones implements OnInit {
  private readonly http = inject(ApiService);
  private readonly router = inject(Router);
  protected readonly sesion = inject(SesionService);

  protected readonly opcionesEstado: OpcionFiltro[] = Object.entries(ESTADOS_VACACION).map(([valor, etiqueta]) => ({ valor, etiqueta }));
  protected readonly clases = CLASES_ESTADO;
  /** Estados elegidos en el filtro (varios a la vez, como v1) */
  readonly estados = signal<string[]>([]);
  readonly porRevisar = signal(0);
  readonly listado = new ListadoServidor<FilaVacacion>((busqueda, pagina, orden) =>
    this.http.get<Pagina<FilaVacacion>>(API_VACACIONES, { busqueda, pagina, orden, estado: this.estados().join(',') }),
  );

  readonly registrando = signal(false);
  readonly colaboradores = signal<{ id: number; nombre: string; documento: string | null }[]>([]);
  readonly errores = signal<Record<string, string>>({});
  readonly guardando = signal(false);
  userId: number | null = null;
  fechaInicio = '';
  fechaFin = '';
  observaciones = '';
  /** Las fechas como señales, para el resumen en vivo (días y código) */
  readonly inicio = signal('');
  readonly fin = signal('');
  readonly periodo = computed(() => resumenPeriodo(this.inicio(), this.fin()));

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

  async abrirRegistro(): Promise<void> {
    this.errores.set({});
    this.userId = null;
    this.fechaInicio = this.fechaFin = this.observaciones = '';
    this.inicio.set('');
    this.fin.set('');
    this.registrando.set(true);
    if (this.colaboradores().length === 0) {
      this.colaboradores.set(await this.http.get<{ id: number; nombre: string; documento: string | null }[]>(`${API_VACACIONES}/colaboradores`));
    }
  }

  async registrar(): Promise<void> {
    this.guardando.set(true);
    this.errores.set({});
    try {
      const { id } = await this.http.post<{ id: number }>(API_VACACIONES, {
        userId: this.userId,
        fechaInicio: this.fechaInicio || null,
        fechaFin: this.fechaFin || null,
        observaciones: this.observaciones,
      });
      avisos.exito('Vacaciones registradas. Se pidió al colaborador su formato.');
      this.registrando.set(false);
      this.router.navigate(['/operaciones/vacaciones', id]);
    } catch (error) {
      const e = ErrorApi.desde(error);
      e.estado === 422 ? this.errores.set(e.errores) : avisos.error(e);
    } finally {
      this.guardando.set(false);
    }
  }
}
