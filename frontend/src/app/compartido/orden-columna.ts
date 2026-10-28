import { Component, computed, input } from '@angular/core';
import { NgIcon, provideIcons } from '@ng-icons/core';
import { lucideArrowDown, lucideArrowUp, lucideChevronsUpDown } from '@ng-icons/lucide';
import { ListadoServidor } from './listado';

/**
 * Cabecera de columna que ordena la tabla: <th hlmTh nxOrden="etiqueta" [listado]="listado">Equipo</th>.
 * Cada clic alterna ascendente, descendente y el orden por defecto (lo hace el servidor).
 */
@Component({
  selector: 'th[nxOrden]',
  imports: [NgIcon],
  providers: [provideIcons({ lucideArrowDown, lucideArrowUp, lucideChevronsUpDown })],
  host: { '[attr.aria-sort]': 'ariaSort()' },
  template: `
    <button
      type="button"
      class="-mx-1 inline-flex items-center gap-1 rounded px-1 uppercase hover:text-foreground focus-visible:ring-2 focus-visible:ring-ring focus-visible:outline-none"
      [class.text-foreground]="direccion() !== null"
      [title]="direccion() === 'asc' ? 'Orden descendente' : direccion() === 'desc' ? 'Quitar el orden' : 'Ordenar'"
      (click)="listado().ordenarPor(nxOrden())"
    >
      <ng-content />
      <ng-icon [name]="direccion() === 'asc' ? 'lucideArrowUp' : direccion() === 'desc' ? 'lucideArrowDown' : 'lucideChevronsUpDown'" size="12" [class.opacity-40]="direccion() === null" />
    </button>
  `,
})
export class OrdenColumna {
  readonly nxOrden = input.required<string>();
  readonly listado = input.required<ListadoServidor<unknown>>();

  readonly direccion = computed(() => {
    const orden = this.listado().orden();
    return orden === this.nxOrden() ? 'asc' : orden === '-' + this.nxOrden() ? 'desc' : null;
  });

  readonly ariaSort = computed(() => (this.direccion() === 'asc' ? 'ascending' : this.direccion() === 'desc' ? 'descending' : null));
}
