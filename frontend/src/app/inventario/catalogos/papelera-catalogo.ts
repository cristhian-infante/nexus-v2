import { DatePipe } from '@angular/common';
import { Component, input, output } from '@angular/core';
import { NgIcon, provideIcons } from '@ng-icons/core';
import { lucideEllipsis, lucideRotateCcw, lucideTrash2 } from '@ng-icons/lucide';
import { HlmButtonImports } from '@spartan-ng/helm/button';
import { HlmDropdownMenuImports } from '@spartan-ng/helm/dropdown-menu';
import { HlmTableImports } from '@spartan-ng/helm/table';
import { ListadoServidor } from '../../compartido/listado';
import { Paginacion } from '../../compartido/paginacion';
import { FilaPapelera } from './pantalla-catalogo';

/** Tabla de la papelera de un catálogo: restaurar o eliminar para siempre. */
@Component({
  selector: 'nx-papelera-catalogo',
  imports: [HlmTableImports, HlmButtonImports, Paginacion, DatePipe, NgIcon, HlmDropdownMenuImports],
  providers: [provideIcons({ lucideEllipsis, lucideRotateCcw, lucideTrash2 })],
  template: `
    <div hlmTableContainer class="rounded-xl border">
      <table hlmTable>
        <thead hlmTHead>
          <tr hlmTr>
            <th hlmTh>Nombre</th>
            <th hlmTh>Eliminado</th>
            <th hlmTh>Por</th>
            <th hlmTh class="text-right">Acciones</th>
          </tr>
        </thead>
        <tbody hlmTBody>
          @for (fila of listado().filas(); track fila.id) {
            <tr hlmTr>
              <td hlmTd class="font-medium">{{ fila.nombre }}</td>
              <td hlmTd>{{ fila.eliminadoEn | date: 'dd/MM/yyyy HH:mm' }}</td>
              <td hlmTd>{{ fila.eliminadoPor ?? '—' }}</td>
              <td hlmTd class="text-right">
                @if (puedeRestaurar() || puedeEliminar()) {
                  <button hlmBtn size="icon-sm" variant="ghost" [hlmDropdownMenuTrigger]="acciones" align="end" [attr.aria-label]="'Acciones de ' + fila.nombre" title="Acciones">
                    <ng-icon name="lucideEllipsis" />
                  </button>
                  <ng-template #acciones>
                    <hlm-dropdown-menu class="w-52">
                      @if (puedeRestaurar()) {
                        <button hlmDropdownMenuItem (click)="restaurar.emit(fila)"><ng-icon name="lucideRotateCcw" />Restaurar</button>
                      }
                      @if (puedeEliminar()) {
                        <hlm-dropdown-menu-separator />
                        <button hlmDropdownMenuItem variant="destructive" (click)="eliminar.emit(fila)"><ng-icon name="lucideTrash2" />Eliminar para siempre</button>
                      }
                    </hlm-dropdown-menu>
                  </ng-template>
                }
              </td>
            </tr>
          } @empty {
            <tr hlmTr>
              <td hlmTd colspan="4" class="py-8 text-center text-muted-foreground" [attr.aria-busy]="listado().cargando()">{{ listado().cargando() ? 'Cargando...' : 'La papelera está vacía.' }}</td>
            </tr>
          }
        </tbody>
      </table>
    </div>
    <nx-paginacion [pagina]="listado().pagina()" [ultimaPagina]="listado().ultimaPagina()" [total]="listado().total()" (cambiar)="listado().irA($event)" />
  `,
})
export class PapeleraCatalogo {
  readonly listado = input.required<ListadoServidor<FilaPapelera>>();
  readonly puedeRestaurar = input(false);
  readonly puedeEliminar = input(false);
  readonly restaurar = output<FilaPapelera>();
  readonly eliminar = output<FilaPapelera>();
}
