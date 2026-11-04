import { DatePipe } from '@angular/common';
import { Component, signal } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { NgIcon, provideIcons } from '@ng-icons/core';
import { lucideEllipsis, lucidePencil, lucidePower } from '@ng-icons/lucide';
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

export interface Empresa {
  id: number;
  /** Razón social */
  nombre: string;
  abreviatura: string | null;
  ruc: string | null;
  esMatriz: boolean;
  aplicaSiga: boolean;
  aplicaSap: boolean;
  estado: boolean;
  equipos: number;
  actualizadoEn: string | null;
}

interface DatosEmpresa {
  razonSocial: string;
  abreviatura: string;
  ruc: string | null;
  esMatriz: boolean;
  aplicaSiga: boolean;
  aplicaSap: boolean;
}

/** Empresas del holding: razón social, RUC y la abreviatura que forma la etiqueta de los equipos. Se desactivan, no se borran. */
@Component({
  selector: 'nx-empresas',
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
    OrdenColumna,
    NgIcon,
    HlmDropdownMenuImports,
  ],
  providers: [provideIcons({ lucideEllipsis, lucidePencil, lucidePower })],
  templateUrl: './empresas.html',
})
export class Empresas extends PantallaCatalogo<Empresa, DatosEmpresa> {
  protected readonly api = '/api/inventario/empresas';
  protected readonly permisos = 'inventario.empresas';
  protected readonly singular = 'empresa';
  protected override readonly femenino = true;

  readonly razonSocial = signal('');
  readonly abreviatura = signal('');
  readonly ruc = signal('');
  readonly esMatriz = signal(false);
  readonly aplicaSiga = signal(true);
  readonly aplicaSap = signal(false);

  protected llenarFormulario(fila: Empresa | null): void {
    this.razonSocial.set(fila?.nombre ?? '');
    this.abreviatura.set(fila?.abreviatura ?? '');
    this.ruc.set(fila?.ruc ?? '');
    this.esMatriz.set(fila?.esMatriz ?? false);
    this.aplicaSiga.set(fila?.aplicaSiga ?? true);
    this.aplicaSap.set(fila?.aplicaSap ?? false);
  }

  protected datosDelFormulario(): DatosEmpresa {
    return {
      razonSocial: this.razonSocial(),
      abreviatura: this.abreviatura(),
      ruc: this.ruc().trim() || null,
      esMatriz: this.esMatriz(),
      aplicaSiga: this.aplicaSiga(),
      aplicaSap: this.aplicaSap(),
    };
  }
}
