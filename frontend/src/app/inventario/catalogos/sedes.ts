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

export interface SedeFila {
  id: number;
  nombre: string;
  localidad: string | null;
  pais: string | null;
  estado: boolean;
  equipos: number;
  personas: number;
  actualizadoEn: string | null;
}

interface DatosSede {
  nombre: string;
  localidad: string | null;
  pais: string | null;
}

/** Sedes: oficinas y plantas donde están los equipos y las personas. Se desactivan, no se borran. */
@Component({
  selector: 'nx-sedes',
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
  templateUrl: './sedes.html',
})
export class Sedes extends PantallaCatalogo<SedeFila, DatosSede> {
  protected readonly api = '/api/inventario/sedes';
  protected readonly permisos = 'inventario.sedes';
  protected readonly singular = 'sede';
  protected override readonly femenino = true;

  readonly nombre = signal('');
  readonly localidad = signal('');
  readonly pais = signal('Perú');

  protected llenarFormulario(fila: SedeFila | null): void {
    this.nombre.set(fila?.nombre ?? '');
    this.localidad.set(fila?.localidad ?? '');
    this.pais.set(fila?.pais ?? 'Perú');
  }

  protected datosDelFormulario(): DatosSede {
    return { nombre: this.nombre(), localidad: this.localidad().trim() || null, pais: this.pais().trim() || null };
  }
}
