import { DatePipe } from '@angular/common';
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
import { HlmTextareaImports } from '@spartan-ng/helm/textarea';
import { OrdenColumna } from '../../compartido/orden-columna';
import { Paginacion } from '../../compartido/paginacion';
import { PantallaCatalogo } from './pantalla-catalogo';
import { CATEGORIAS_ACTIVO, CategoriaActivo } from '../asignaciones/asignaciones.modelo';
import { PapeleraCatalogo } from './papelera-catalogo';

export interface TipoActivo {
  id: number;
  nombre: string;
  abreviatura: string;
  descripcion: string | null;
  estado: boolean;
  /** Qué se pide al asignar un equipo del tipo */
  categoria: CategoriaActivo;
  creadoEn: string;
  actualizadoEn: string;
  /** Equipo fijo (impresora, PC, servidor…): se ubica en un lugar de la sede */
  fijo: boolean;
}

/** Tipos de activo (Laptop, Monitor…): la abreviatura forma la etiqueta de los equipos. */
@Component({
  selector: 'nx-tipo-activos',
  imports: [
    FormsModule,
    DatePipe,
    HlmTableImports,
    HlmButtonImports,
    HlmBadgeImports,
    HlmDialogImports,
    HlmInputImports,
    HlmLabelImports,
    HlmTextareaImports,
    Paginacion,
    PapeleraCatalogo,
    OrdenColumna,
    NgIcon,
    HlmDropdownMenuImports,
  ],
  providers: [provideIcons({ lucideEllipsis, lucidePencil, lucidePower, lucideTrash2 })],
  templateUrl: './tipo-activos.html',
})
export class TipoActivos extends PantallaCatalogo<
  TipoActivo,
  { nombre: string; abreviatura: string; descripcion: string | null; categoria: CategoriaActivo; fijo: boolean }
> {
  protected readonly api = '/api/inventario/tipo-activos';
  protected readonly permisos = 'inventario.tipo-activos';
  protected readonly singular = 'tipo de activo';

  readonly nombre = signal('');
  readonly abreviatura = signal('');
  readonly descripcion = signal('');
  readonly categoria = signal<CategoriaActivo>('COMPUTO');
  readonly fijo = signal(false);
  protected readonly categorias = CATEGORIAS_ACTIVO;
  protected readonly clavesCategoria = Object.keys(CATEGORIAS_ACTIVO) as CategoriaActivo[];

  protected llenarFormulario(fila: TipoActivo | null): void {
    this.nombre.set(fila?.nombre ?? '');
    this.abreviatura.set(fila?.abreviatura ?? '');
    this.descripcion.set(fila?.descripcion ?? '');
    this.categoria.set(fila?.categoria ?? 'COMPUTO');
    this.fijo.set(fila?.fijo ?? false);
  }

  protected datosDelFormulario() {
    return {
      nombre: this.nombre(),
      abreviatura: this.abreviatura(),
      descripcion: this.descripcion() || null,
      categoria: this.categoria(),
      fijo: this.fijo(),
    };
  }
}
