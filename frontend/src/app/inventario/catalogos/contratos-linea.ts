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
import { HlmTextareaImports } from '@spartan-ng/helm/textarea';
import { ListadoServidor } from '../../compartido/listado';
import { OrdenColumna } from '../../compartido/orden-columna';
import { Paginacion } from '../../compartido/paginacion';
import { SelectorBuscable } from '../../compartido/selector-buscable';
import { Pagina } from '../../nucleo/api.service';
import { Operador } from './operadores';
import { PantallaCatalogo } from './pantalla-catalogo';
import { PlanLinea } from './planes-linea';

export interface ContratoLinea {
  id: number;
  operadorId: number;
  operador: string;
  empresaId: number | null;
  empresa: string | null;
  codigo: string;
  /** El número de contrato (lo que muestran las pantallas de catálogo) */
  nombre: string;
  fechaInicio: string | null;
  fechaFin: string | null;
  observaciones: string | null;
  estado: boolean;
  lineas: number;
  actualizadoEn: string | null;
}

/** Lo que ofrecen los formularios de líneas y contratos (GET /api/inventario/lineas/opciones) */
export interface OpcionesLineas {
  empresas: { id: number; nombre: string }[];
  operadores: Operador[];
  planes: PlanLinea[];
  contratos: ContratoLinea[];
}

interface DatosContrato {
  operadorId: number | null;
  empresaId: number | null;
  codigo: string;
  fechaInicio: string | null;
  fechaFin: string | null;
  observaciones: string | null;
}

/** Días que faltan para una fecha (negativo si ya pasó) */
export function diasHasta(fecha: string | null): number | null {
  if (!fecha) {
    return null;
  }
  const hoy = new Date();
  hoy.setHours(0, 0, 0, 0);

  return Math.round((new Date(fecha + 'T00:00:00').getTime() - hoy.getTime()) / 86_400_000);
}

/** Contratos con los operadores: su fin es el fin de permanencia de las líneas que cubre. Se desactivan, no se borran. */
@Component({
  selector: 'nx-contratos-linea',
  imports: [
    DatePipe,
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
  templateUrl: './contratos-linea.html',
})
export class ContratosLinea extends PantallaCatalogo<ContratoLinea, DatosContrato> implements OnInit {
  protected readonly api = '/api/inventario/contratos-linea';
  protected readonly permisos = 'inventario.contratos-linea';
  protected readonly singular = 'contrato';
  protected readonly diasHasta = diasHasta;

  readonly opciones = signal<OpcionesLineas | null>(null);
  readonly filtroOperador = signal<number | null>(null);

  override readonly listado = new ListadoServidor<ContratoLinea>((busqueda, pagina, orden) =>
    this.http.get<Pagina<ContratoLinea>>(this.api, { busqueda, pagina, orden, operadorId: this.filtroOperador() ?? undefined }),
  );

  readonly operadorId = signal<number | null>(null);
  readonly empresaId = signal<number | null>(null);
  readonly codigo = signal('');
  readonly fechaInicio = signal('');
  readonly fechaFin = signal('');
  readonly observaciones = signal('');

  override ngOnInit(): void {
    super.ngOnInit();
    this.http.get<OpcionesLineas>('/api/inventario/lineas/opciones').then((opciones) => this.opciones.set(opciones));
  }

  filtrarPorOperador(id: string): void {
    this.filtroOperador.set(id ? Number(id) : null);
    this.listado.cargar(1);
  }

  protected llenarFormulario(fila: ContratoLinea | null): void {
    this.operadorId.set(fila?.operadorId ?? this.filtroOperador());
    this.empresaId.set(fila?.empresaId ?? null);
    this.codigo.set(fila?.codigo ?? '');
    this.fechaInicio.set(fila?.fechaInicio ?? '');
    this.fechaFin.set(fila?.fechaFin ?? '');
    this.observaciones.set(fila?.observaciones ?? '');
  }

  protected datosDelFormulario(): DatosContrato {
    return {
      operadorId: this.operadorId(),
      empresaId: this.empresaId(),
      codigo: this.codigo(),
      fechaInicio: this.fechaInicio() || null,
      fechaFin: this.fechaFin() || null,
      observaciones: this.observaciones().trim() || null,
    };
  }
}
