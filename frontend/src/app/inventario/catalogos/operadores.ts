import { Component, signal } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { NgIcon, provideIcons } from '@ng-icons/core';
import { lucideEllipsis, lucidePencil, lucidePower, lucideTrash2 } from '@ng-icons/lucide';
import { HlmBadgeImports } from '@spartan-ng/helm/badge';
import { HlmButtonImports } from '@spartan-ng/helm/button';
import { HlmDialogImports } from '@spartan-ng/helm/dialog';
import { HlmDropdownMenuImports } from '@spartan-ng/helm/dropdown-menu';
import { HlmInputImports } from '@spartan-ng/helm/input';
import { HlmLabelImports } from '@spartan-ng/helm/label';
import { HlmTableImports } from '@spartan-ng/helm/table';
import { OrdenColumna } from '../../compartido/orden-columna';
import { Paginacion } from '../../compartido/paginacion';
import { PantallaCatalogo } from './pantalla-catalogo';

export interface OperadorFila {
  id: number;
  nombre: string;
  ruc: string | null;
  estado: boolean;
  planes: number;
  lineas: number;
  actualizadoEn: string | null;
}

/** Opción de un operador activo para los formularios */
export interface Operador {
  id: number;
  nombre: string;
}

interface DatosOperador {
  nombre: string;
  ruc: string | null;
}

/** Operadores de telefonía (ENTEL, CLARO…): dueños de los planes y contratos de las líneas. Se desactivan, no se borran. */
@Component({
  selector: 'nx-operadores',
  imports: [
    FormsModule,
    HlmTableImports,
    HlmButtonImports,
    HlmBadgeImports,
    HlmDialogImports,
    HlmInputImports,
    HlmLabelImports,
    Paginacion,
    OrdenColumna,
    NgIcon,
    HlmDropdownMenuImports,
  ],
  providers: [provideIcons({ lucideEllipsis, lucidePencil, lucidePower, lucideTrash2 })],
  templateUrl: './operadores.html',
})
export class Operadores extends PantallaCatalogo<OperadorFila, DatosOperador> {
  protected readonly api = '/api/inventario/operadores';
  protected readonly permisos = 'inventario.operadores';
  protected readonly singular = 'operador';

  readonly nombre = signal('');
  readonly ruc = signal('');

  protected llenarFormulario(fila: OperadorFila | null): void {
    this.nombre.set(fila?.nombre ?? '');
    this.ruc.set(fila?.ruc ?? '');
  }

  protected datosDelFormulario(): DatosOperador {
    return { nombre: this.nombre(), ruc: this.ruc().trim() || null };
  }
}
