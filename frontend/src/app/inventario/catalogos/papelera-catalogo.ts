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
                  <button hlmBtn (click)="restaurar.emit(fila)" title="Restaurar" size="icon-sm" variant="ghost"><svg class="size-4" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M3 12a9 9 0 1 0 9-9 9.75 9.75 0 0 0-6.74 2.74L3 8"/><path d="M3 3v5h5"/></svg><span class="sr-only">Restaurar</span></button>
                }
                @if (puedeEliminar()) {
                  <button hlmBtn (click)="eliminar.emit(fila)" class="text-destructive hover:text-destructive" title="Eliminar para siempre" size="icon-sm" variant="ghost"><svg class="size-4" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M10 11v6"/><path d="M14 11v6"/><path d="M19 6v14a2 2 0 0 1-2 2H7a2 2 0 0 1-2-2V6"/><path d="M3 6h18"/><path d="M8 6V4a2 2 0 0 1 2-2h4a2 2 0 0 1 2 2v2"/></svg><span class="sr-only">Eliminar para siempre</span></button>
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
