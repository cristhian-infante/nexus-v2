import { DatePipe } from '@angular/common';
import { Component, OnInit, signal } from '@angular/core';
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
import { PapeleraCatalogo } from './papelera-catalogo';
import { TipoActivo } from './tipo-activos';

export interface Fabricante {
  id: number;
  nombre: string;
  estado: boolean;
  /** categoria: COMPUTO, MOVIL, CONECTIVIDAD o PERIFERICO (decide qué especificaciones lleva el modelo) */
  tipoActivos: { id: number; nombre: string; categoria?: string }[];
  creadoEn: string;
  actualizadoEn: string;
}

/** Fabricantes y los tipos de activo que fabrican (filtran los tipos en equipos y modelos). */
@Component({
  selector: 'nx-fabricantes',
  imports: [
    FormsModule,
    DatePipe,
    HlmTableImports,
    HlmButtonImports,
    HlmBadgeImports,
    HlmDialogImports,
    HlmInputImports,
    HlmLabelImports,
    Paginacion,
    PapeleraCatalogo,
    OrdenColumna,
    NgIcon,
    HlmDropdownMenuImports,
  ],
  providers: [provideIcons({ lucideEllipsis, lucidePencil, lucidePower, lucideTrash2 })],
  templateUrl: './fabricantes.html',
})
export class Fabricantes
  extends PantallaCatalogo<Fabricante, { nombre: string; tipoActivos: number[] }>
  implements OnInit
{
  protected readonly api = '/api/inventario/fabricantes';
  protected readonly permisos = 'inventario.fabricantes';
  protected readonly singular = 'fabricante';

  readonly nombre = signal('');
  readonly tiposElegidos = signal<Set<number>>(new Set());
  readonly tiposDisponibles = signal<TipoActivo[]>([]);

  override ngOnInit(): void {
    super.ngOnInit();
    this.http
      .get<TipoActivo[]>('/api/inventario/tipo-activos/activos')
      .then((tipos) => this.tiposDisponibles.set(tipos));
  }

  alternarTipo(id: number): void {
    this.tiposElegidos.update((elegidos) => {
      const nuevos = new Set(elegidos);
      nuevos.has(id) ? nuevos.delete(id) : nuevos.add(id);

      return nuevos;
    });
  }

  protected llenarFormulario(fila: Fabricante | null): void {
    this.nombre.set(fila?.nombre ?? '');
    this.tiposElegidos.set(new Set(fila?.tipoActivos.map((tipo) => tipo.id) ?? []));
  }

  protected datosDelFormulario() {
    return { nombre: this.nombre(), tipoActivos: [...this.tiposElegidos()] };
  }
}
