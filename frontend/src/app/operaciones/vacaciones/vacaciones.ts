import { DatePipe, KeyValuePipe } from '@angular/common';
import { Component, OnInit, effect, inject, signal, untracked } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { Router, RouterLink } from '@angular/router';
import { HlmButtonImports } from '@spartan-ng/helm/button';
import { HlmDialogImports } from '@spartan-ng/helm/dialog';
import { HlmInputImports } from '@spartan-ng/helm/input';
import { HlmLabelImports } from '@spartan-ng/helm/label';
import { HlmTableImports } from '@spartan-ng/helm/table';
import { HlmTextareaImports } from '@spartan-ng/helm/textarea';
import { ListadoServidor } from '../../compartido/listado';
import { Paginacion } from '../../compartido/paginacion';
import { ApiService, ErrorApi, Pagina } from '../../nucleo/api.service';
import { avisos } from '../../nucleo/avisos';
import { SesionService } from '../../nucleo/sesion.service';
import { API_VACACIONES, CLASES_ESTADO, ESTADOS_VACACION, FilaVacacion } from './vacaciones.modelo';
import { SelectorBuscable } from '../../compartido/selector-buscable';

/** Vacaciones del personal de TI (index de v1): búsqueda, filtro de estado y registro. */
@Component({
  selector: 'nx-vacaciones',
  imports: [SelectorBuscable, RouterLink, DatePipe, KeyValuePipe, FormsModule, HlmButtonImports, HlmDialogImports, HlmInputImports, HlmLabelImports, HlmTableImports, HlmTextareaImports, Paginacion],
  template: `
    <div class="flex flex-col gap-4">
      <div class="flex flex-col gap-2 md:flex-row md:items-center md:justify-between">
        <div>
          <h1 class="text-2xl font-bold tracking-tight">Vacaciones</h1>
          <p class="text-muted-foreground">Vacaciones del personal de TI y sus formatos firmados</p>
        </div>
        <div class="flex gap-2">
          @if (porRevisar() > 0) {
            <button hlmBtn variant="outline" (click)="estado.set('por_revisar')">{{ porRevisar() }} por revisar</button>
          }
          @if (sesion.puede('operaciones.vacaciones.crear')) {
            <button hlmBtn (click)="abrirRegistro()">Registrar vacaciones</button>
          }
        </div>
      </div>

      <div class="flex flex-wrap gap-2">
        <input hlmInput class="w-full max-w-sm" placeholder="Buscar por código, colaborador o DNI..." [value]="listado.busqueda()" (input)="listado.buscar($any($event.target).value)" />
        <select class="h-9 rounded-md border bg-background px-2 text-sm" [value]="estado()" (change)="estado.set($any($event.target).value)">
          <option value="">Todos los estados</option>
          @for (e of estados | keyvalue; track e.key) {
            <option [value]="e.key">{{ e.value }}</option>
          }
        </select>
      </div>

      <div hlmTableContainer class="rounded-xl border">
        <table hlmTable>
          <thead hlmTHead>
            <tr hlmTr><th hlmTh>Código</th><th hlmTh>Estado</th><th hlmTh>Colaborador</th><th hlmTh>Inicio</th><th hlmTh>Fin</th><th hlmTh class="text-right">Días</th><th hlmTh>Formato</th><th hlmTh>Registrado por</th></tr>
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
                <td hlmTd class="text-xs">{{ v.firmado ? 'Firmado' : v.tieneFormato ? 'Subido' : '—' }}</td>
                <td hlmTd class="text-xs">{{ v.registradoPor ?? '—' }}</td>
              </tr>
            } @empty {
              <tr hlmTr><td hlmTd colspan="8" class="py-8 text-center text-muted-foreground">No hay vacaciones.</td></tr>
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
                <option [ngValue]="c.id">{{ c.nombre }}</option>
              }
            </select>
            @if (errores()['userId']) { <p class="text-sm text-destructive">{{ errores()['userId'] }}</p> }
          </div>
          <div class="grid grid-cols-2 gap-3">
            <div class="space-y-1.5">
              <label hlmLabel for="inicio">Inicio</label>
              <input hlmInput id="inicio" name="inicio" type="date" class="w-full" [(ngModel)]="fechaInicio" />
              @if (errores()['fechaInicio']) { <p class="text-sm text-destructive">{{ errores()['fechaInicio'] }}</p> }
            </div>
            <div class="space-y-1.5">
              <label hlmLabel for="fin">Fin</label>
              <input hlmInput id="fin" name="fin" type="date" class="w-full" [(ngModel)]="fechaFin" />
              @if (errores()['fechaFin']) { <p class="text-sm text-destructive">{{ errores()['fechaFin'] }}</p> }
            </div>
          </div>
          <div class="space-y-1.5">
            <label hlmLabel for="obs">Observaciones (opcional)</label>
            <textarea hlmTextarea id="obs" name="obs" rows="2" maxlength="500" class="w-full" [(ngModel)]="observaciones"></textarea>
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

  protected readonly estados = ESTADOS_VACACION;
  protected readonly clases = CLASES_ESTADO;
  readonly estado = signal('');
  readonly porRevisar = signal(0);
  readonly listado = new ListadoServidor<FilaVacacion>((busqueda, pagina) =>
    this.http.get<Pagina<FilaVacacion>>(API_VACACIONES, { busqueda, pagina, estado: this.estado() }),
  );

  readonly registrando = signal(false);
  readonly colaboradores = signal<{ id: number; nombre: string }[]>([]);
  readonly errores = signal<Record<string, string>>({});
  readonly guardando = signal(false);
  userId: number | null = null;
  fechaInicio = '';
  fechaFin = '';
  observaciones = '';

  constructor() {
    effect(() => {
      this.estado();
      untracked(() => this.listado.cargar(1));
    });
  }

  async ngOnInit(): Promise<void> {
    // Sin permiso de ver todo, cada uno va a las suyas (como v1)
    if (!this.sesion.puede('operaciones.vacaciones.ver')) {
      this.router.navigate(['/operaciones/vacaciones/mias']);
      return;
    }
    this.porRevisar.set((await this.http.get<{ total: number }>(`${API_VACACIONES}/por-revisar`)).total);
  }

  async abrirRegistro(): Promise<void> {
    this.errores.set({});
    this.registrando.set(true);
    if (this.colaboradores().length === 0) {
      this.colaboradores.set(await this.http.get<{ id: number; nombre: string }[]>(`${API_VACACIONES}/colaboradores`));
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
