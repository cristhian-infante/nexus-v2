import { DatePipe } from '@angular/common';
import { Component, input, output } from '@angular/core';
import { HlmButtonImports } from '@spartan-ng/helm/button';
import { HlmTableImports } from '@spartan-ng/helm/table';
import { ListadoServidor } from '../../compartido/listado';
import { Paginacion } from '../../compartido/paginacion';
import { FilaPapelera } from './pantalla-catalogo';

/** Tabla de la papelera de un catálogo: restaurar o eliminar para siempre. */
@Component({
  selector: 'nx-papelera-catalogo',
  imports: [HlmTableImports, HlmButtonImports, Paginacion, DatePipe],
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
              <td hlmTd class="space-x-2 text-right">
                @if (puedeRestaurar()) {
                  <button hlmBtn size="sm" variant="outline" (click)="restaurar.emit(fila)">Restaurar</button>
                }
                @if (puedeEliminar()) {
                  <button hlmBtn size="sm" variant="destructive" (click)="eliminar.emit(fila)">Eliminar para siempre</button>
                }
              </td>
            </tr>
          } @empty {
            <tr hlmTr>
              <td hlmTd colspan="4" class="py-8 text-center text-muted-foreground">La papelera está vacía.</td>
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
