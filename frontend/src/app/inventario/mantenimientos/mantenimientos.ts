import { DatePipe } from '@angular/common';
import { Component, OnInit, inject, signal } from '@angular/core';
import { RouterLink } from '@angular/router';
import { NgIcon, provideIcons } from '@ng-icons/core';
import { lucideBan, lucideEllipsis, lucideEye, lucidePencil, lucidePlus } from '@ng-icons/lucide';
import { HlmButtonImports } from '@spartan-ng/helm/button';
import { HlmDropdownMenuImports } from '@spartan-ng/helm/dropdown-menu';
import { HlmInputImports } from '@spartan-ng/helm/input';
import { HlmTableImports } from '@spartan-ng/helm/table';
import { ListadoServidor } from '../../compartido/listado';
import { OrdenColumna } from '../../compartido/orden-columna';
import { Paginacion } from '../../compartido/paginacion';
import { ApiService, Pagina } from '../../nucleo/api.service';
import { SesionService } from '../../nucleo/sesion.service';
import { CancelarProgramacion } from './cancelar-programacion';
import { API_MANTENIMIENTOS, ESTADOS_PROGRAMACION, EstadoProgramacion, FilaProgramacion, TIPOS_MANTENIMIENTO, porcentaje, programacionCerrada } from './mantenimientos.modelo';
import { SelectorBuscable } from '../../compartido/selector-buscable';
import { conservarEnUrl } from '../../compartido/listado-en-url';

/** Programaciones de mantenimiento: búsqueda, filtro de estado, avance de cada una y sus acciones. */
@Component({
  selector: 'nx-mantenimientos',
  imports: [SelectorBuscable, RouterLink, DatePipe, NgIcon, HlmButtonImports, HlmDropdownMenuImports, HlmInputImports, HlmTableImports, Paginacion, OrdenColumna, CancelarProgramacion],
  providers: [provideIcons({ lucideBan, lucideEllipsis, lucideEye, lucidePencil, lucidePlus })],
  template: `
    <div class="flex flex-col gap-4">
      <div class="flex flex-col gap-2 md:flex-row md:items-center md:justify-between">
        <div>
          <h1 class="text-2xl font-bold tracking-tight">Mantenimientos</h1>
          <p class="text-sm text-muted-foreground">Programaciones de mantenimiento de equipos y su avance</p>
        </div>
        @if (puedeProgramar()) {
          <a hlmBtn class="nx-fab" routerLink="/inventario/mantenimientos/nueva"><ng-icon name="lucidePlus" /><span>Programar mantenimiento</span></a>
        }
      </div>

      <div class="flex flex-wrap gap-2">
        <input hlmInput class="w-full max-w-sm" placeholder="Buscar por código, nombre o técnico..." [value]="listado.busqueda()" (input)="listado.buscar($any($event.target).value)" />
        <select class="h-9 rounded-md border bg-background px-2 text-sm" aria-label="Estado" (change)="filtrarEstado($any($event.target).value)">
          <option value="" [selected]="estado() === ''">Todos los estados</option>
          @for (e of listaEstados; track e[0]) {
            <option [value]="e[0]" [selected]="estado() === e[0]">{{ e[1].nombre }}</option>
          }
        </select>
      </div>

      <!-- En el celular: tarjetas; desde md, la tabla -->
      <div class="space-y-2 md:hidden">
        @for (p of listado.filas(); track p.id) {
          <a class="block rounded-xl border bg-card p-3.5 shadow-xs active:bg-muted" [routerLink]="['/inventario/mantenimientos', p.id]">
            <div class="flex items-center justify-between gap-2">
              <span class="font-mono text-sm font-semibold">{{ p.codigo }}</span>
              <span class="rounded-full px-2 py-0.5 text-xs font-semibold" [class]="estados[p.estado].clase">{{ estados[p.estado].nombre }}</span>
            </div>
            <p class="mt-1 truncate font-medium">{{ p.nombre }}</p>
            <p class="text-xs text-muted-foreground">{{ p.fechaInicio | date: 'dd/MM' }} – {{ p.fechaFin | date: 'dd/MM/yyyy' }} · {{ p.tecnico ?? 'Sin técnico' }}</p>
            <div class="mt-2 flex items-center gap-2 text-xs text-muted-foreground">
              <div class="h-1.5 flex-1 overflow-hidden rounded-full bg-muted"><div class="h-full rounded-full bg-emerald-500" [style.width.%]="avance(p)"></div></div>
              <span class="tabular-nums">{{ p.terminados }}/{{ p.equipos }}</span>
            </div>
          </a>
        } @empty {
          <p class="py-8 text-center text-muted-foreground">{{ listado.cargando() ? 'Cargando...' : 'No hay mantenimientos programados.' }}</p>
        }
      </div>

      <div hlmTableContainer class="hidden rounded-xl border md:block">
        <table hlmTable>
          <thead hlmTHead>
            <tr hlmTr>
              <th hlmTh nxOrden="codigo" [listado]="listado">Código</th>
              <th hlmTh nxOrden="nombre" [listado]="listado">Nombre</th>
              <th hlmTh nxOrden="inicio" [listado]="listado">Periodo</th>
              <th hlmTh nxOrden="tecnico" [listado]="listado">Técnico</th>
              <th hlmTh nxOrden="equipos" [listado]="listado">Avance</th>
              <th hlmTh>Estado</th>
              <th hlmTh class="text-right">Acciones</th>
            </tr>
          </thead>
          <tbody hlmTBody>
            @for (p of listado.filas(); track p.id) {
              <tr hlmTr>
                <td hlmTd><a class="font-mono font-semibold hover:underline" [routerLink]="['/inventario/mantenimientos', p.id]">{{ p.codigo }}</a></td>
                <td hlmTd>
                  <div class="max-w-72 truncate" [title]="p.nombre">{{ p.nombre }}</div>
                  <div class="text-xs text-muted-foreground">{{ tipos[p.tipo] ?? p.tipo }}</div>
                </td>
                <td hlmTd class="whitespace-nowrap tabular-nums">{{ p.fechaInicio | date: 'dd/MM/yyyy' }} – {{ p.fechaFin | date: 'dd/MM/yyyy' }}</td>
                <td hlmTd>{{ p.tecnico ?? '—' }}</td>
                <td hlmTd>
                  <div class="flex min-w-36 items-center gap-2">
                    <div class="h-1.5 flex-1 overflow-hidden rounded-full bg-muted"><div class="h-full rounded-full bg-emerald-500" [style.width.%]="avance(p)"></div></div>
                    <span class="text-xs tabular-nums">{{ p.terminados }}/{{ p.equipos }}</span>
                  </div>
                  @if (p.porFirmar > 0) {
                    <div class="mt-0.5 text-xs text-amber-700 dark:text-amber-400">{{ p.porFirmar }} por firmar</div>
                  }
                </td>
                <td hlmTd><span class="rounded-full px-2.5 py-0.5 text-xs font-semibold whitespace-nowrap" [class]="estados[p.estado].clase">{{ estados[p.estado].nombre }}</span></td>
                <td hlmTd class="text-right">
                  <button hlmBtn size="icon-sm" variant="ghost" [hlmDropdownMenuTrigger]="acciones" align="end" [attr.aria-label]="'Acciones de ' + p.codigo" title="Acciones">
                    <ng-icon name="lucideEllipsis" />
                  </button>
                  <ng-template #acciones>
                    <hlm-dropdown-menu class="w-48">
                      <a hlmDropdownMenuItem [routerLink]="['/inventario/mantenimientos', p.id]"><ng-icon name="lucideEye" />Ver</a>
                      @if (puedeProgramar() && !cerrada(p.estado)) {
                        <a hlmDropdownMenuItem [routerLink]="['/inventario/mantenimientos', p.id, 'editar']"><ng-icon name="lucidePencil" />Editar</a>
                        <hlm-dropdown-menu-separator />
                        <button hlmDropdownMenuItem variant="destructive" (click)="pedirCancelacion(p)"><ng-icon name="lucideBan" />Cancelar</button>
                      }
                    </hlm-dropdown-menu>
                  </ng-template>
                </td>
              </tr>
            } @empty {
              <tr hlmTr>
                <td hlmTd colspan="7" class="py-8 text-center text-muted-foreground" [attr.aria-busy]="listado.cargando()">{{ listado.cargando() ? 'Cargando...' : 'No hay mantenimientos programados.' }}</td>
              </tr>
            }
          </tbody>
        </table>
      </div>
      <nx-paginacion [pagina]="listado.pagina()" [ultimaPagina]="listado.ultimaPagina()" [total]="listado.total()" (cambiar)="listado.irA($event)" />
    </div>

    <nx-cancelar-programacion [(abierto)]="cancelando" [programacion]="aCancelar()" (cancelada)="listado.refrescar()" />
  `,
})
export class Mantenimientos implements OnInit {
  private readonly http = inject(ApiService);
  private readonly sesion = inject(SesionService);

  protected readonly estados = ESTADOS_PROGRAMACION;
  protected readonly listaEstados = Object.entries(ESTADOS_PROGRAMACION) as [EstadoProgramacion, { nombre: string; clase: string }][];
  protected readonly tipos = TIPOS_MANTENIMIENTO;
  protected readonly cerrada = programacionCerrada;

  readonly estado = signal('');
  readonly cancelando = signal(false);
  readonly aCancelar = signal<FilaProgramacion | null>(null);

  readonly listado = new ListadoServidor<FilaProgramacion>((busqueda, pagina, orden) =>
    this.http.get<Pagina<FilaProgramacion>>(API_MANTENIMIENTOS, { busqueda, estado: this.estado(), pagina, orden }),
  );

  constructor() {
    // Búsqueda, página, orden y filtros en la dirección: al recargar o compartir el enlace se ve lo mismo
    conservarEnUrl(this.listado, { estado: this.estado });
  }

  ngOnInit(): void {
    this.listado.cargar(1);
  }

  puedeProgramar(): boolean {
    return this.sesion.puede('inventario.mantenimientos.programar');
  }

  avance(fila: FilaProgramacion): number {
    return porcentaje(fila.terminados, fila.equipos);
  }

  filtrarEstado(estado: string): void {
    this.estado.set(estado);
    this.listado.cargar(1);
  }

  pedirCancelacion(fila: FilaProgramacion): void {
    this.aCancelar.set(fila);
    this.cancelando.set(true);
  }
}
