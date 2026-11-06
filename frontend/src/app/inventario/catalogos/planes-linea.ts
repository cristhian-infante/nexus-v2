import { DecimalPipe } from '@angular/common';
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
import { HlmTextareaImports } from '@spartan-ng/helm/textarea';
import { ListadoServidor } from '../../compartido/listado';
import { OrdenColumna } from '../../compartido/orden-columna';
import { Paginacion } from '../../compartido/paginacion';
import { SelectorBuscable } from '../../compartido/selector-buscable';
import { Pagina } from '../../nucleo/api.service';
import { Operador } from './operadores';
import { PantallaCatalogo } from './pantalla-catalogo';

export interface PlanLinea {
  id: number;
  operadorId: number;
  operador: string;
  nombre: string;
  cargoFijo: number;
  /** El que paga una línea que "aplica descuento"; null si el plan no tiene */
  cargoConDescuento: number | null;
  moneda: 'PEN' | 'USD';
  datos: string | null;
  descripcion: string | null;
  estado: boolean;
  lineas: number;
  actualizadoEn: string | null;
}

interface DatosPlan {
  operadorId: number | null;
  nombre: string;
  cargoFijo: number | null;
  cargoConDescuento: number | null;
  moneda: string;
  datos: string | null;
  descripcion: string | null;
}

/** "S/" o "US$" */
export function simboloMoneda(moneda: string | null | undefined): string {
  return moneda === 'USD' ? 'US$' : 'S/';
}

/**
 * Planes de cada operador con su precio (y el precio con descuento, si lo hay): una línea elige el plan, no
 * escribe el precio, así no hay dos líneas del mismo plan con precios distintos.
 */
@Component({
  selector: 'nx-planes-linea',
  imports: [
    DecimalPipe,
    FormsModule,
    HlmTableImports,
    HlmButtonImports,
    HlmBadgeImports,
    HlmDialogImports,
    HlmInputImports,
    HlmLabelImports,
    HlmTextareaImports,
    Paginacion,
    OrdenColumna,
    SelectorBuscable,
    NgIcon,
    HlmDropdownMenuImports,
  ],
  providers: [provideIcons({ lucideEllipsis, lucidePencil, lucidePower, lucideTrash2 })],
  templateUrl: './planes-linea.html',
})
export class PlanesLinea extends PantallaCatalogo<PlanLinea, DatosPlan> implements OnInit {
  protected readonly api = '/api/inventario/planes-linea';
  protected readonly permisos = 'inventario.planes-linea';
  protected readonly singular = 'plan';
  protected readonly simbolo = simboloMoneda;

  readonly operadores = signal<Operador[]>([]);
  /** Filtro de la tabla */
  readonly filtroOperador = signal<number | null>(null);

  override readonly listado = new ListadoServidor<PlanLinea>((busqueda, pagina, orden) =>
    this.http.get<Pagina<PlanLinea>>(this.api, { busqueda, pagina, orden, operadorId: this.filtroOperador() ?? undefined }),
  );

  readonly operadorId = signal<number | null>(null);
  readonly nombre = signal('');
  readonly cargoFijo = signal<number | null>(null);
  readonly cargoConDescuento = signal<number | null>(null);
  readonly moneda = signal('PEN');
  readonly datos = signal('');
  readonly descripcion = signal('');

  override ngOnInit(): void {
    super.ngOnInit();
    this.http.get<Operador[]>('/api/inventario/operadores/activos').then((operadores) => this.operadores.set(operadores));
  }

  filtrarPorOperador(id: string): void {
    this.filtroOperador.set(id ? Number(id) : null);
    this.listado.cargar(1);
  }

  protected llenarFormulario(fila: PlanLinea | null): void {
    this.operadorId.set(fila?.operadorId ?? this.filtroOperador());
    this.nombre.set(fila?.nombre ?? '');
    this.cargoFijo.set(fila?.cargoFijo ?? null);
    this.cargoConDescuento.set(fila?.cargoConDescuento ?? null);
    this.moneda.set(fila?.moneda ?? 'PEN');
    this.datos.set(fila?.datos ?? '');
    this.descripcion.set(fila?.descripcion ?? '');
  }

  protected datosDelFormulario(): DatosPlan {
    return {
      operadorId: this.operadorId(),
      nombre: this.nombre(),
      cargoFijo: this.cargoFijo(),
      cargoConDescuento: this.cargoConDescuento(),
      moneda: this.moneda(),
      datos: this.datos().trim() || null,
      descripcion: this.descripcion().trim() || null,
    };
  }
}
