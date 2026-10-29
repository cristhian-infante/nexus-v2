import { Component, OnInit, computed, signal } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { NgIcon, provideIcons } from '@ng-icons/core';
import { lucideEllipsis, lucideEye, lucidePencil, lucidePower, lucideTrash2 } from '@ng-icons/lucide';
import { HlmBadgeImports } from '@spartan-ng/helm/badge';
import { HlmButtonImports } from '@spartan-ng/helm/button';
import { HlmDialogImports } from '@spartan-ng/helm/dialog';
import { HlmDropdownMenuImports } from '@spartan-ng/helm/dropdown-menu';
import { HlmInputImports } from '@spartan-ng/helm/input';
import { HlmLabelImports } from '@spartan-ng/helm/label';
import { HlmTableImports } from '@spartan-ng/helm/table';
import { OrdenColumna } from '../../compartido/orden-columna';
import { Paginacion } from '../../compartido/paginacion';
import { Fabricante } from './fabricantes';
import { PantallaCatalogo } from './pantalla-catalogo';
import { PapeleraCatalogo } from './papelera-catalogo';
import { SelectorBuscable } from '../../compartido/selector-buscable';

export interface Modelo {
  id: number;
  nombre: string;
  nombreCompleto: string;
  tipoActivo: { id: number; nombre: string };
  fabricante: { id: number; nombre: string };
  cpu: string | null;
  ramGb: number | null;
  discoDuroGb: number | null;
  tipoDiscoDuro: string | null;
  ssdGb: number | null;
  gpu: string | null;
  motherboard: string | null;
  estado: boolean;
}

interface DatosModelo {
  tipoActivoId: number | null;
  fabricanteId: number | null;
  nombre: string;
  cpu: string;
  ramGb: number | null;
  discoDuroGb: number | null;
  tipoDiscoDuro: string | null;
  ssdGb: number | null;
  gpu: string | null;
  motherboard: string | null;
}

/** Tipos de disco que ofrece el formulario (como v1) */
export const TIPOS_DE_DISCO = ['SATA', 'SAS', 'NVMe', 'M.2'];

/** Modelos de cada fabricante con sus especificaciones (las heredan los equipos). */
@Component({
  selector: 'nx-modelos',
  imports: [SelectorBuscable, FormsModule, HlmTableImports, HlmButtonImports, HlmBadgeImports, HlmDialogImports, HlmInputImports, HlmLabelImports, Paginacion, PapeleraCatalogo, OrdenColumna, NgIcon, HlmDropdownMenuImports],
  providers: [provideIcons({ lucideEllipsis, lucideEye, lucidePencil, lucidePower, lucideTrash2 })],
  templateUrl: './modelos.html',
})
export class Modelos extends PantallaCatalogo<Modelo, DatosModelo> implements OnInit {
  protected readonly api = '/api/inventario/modelos';
  protected readonly permisos = 'inventario.modelos';
  protected readonly singular = 'modelo';
  protected readonly tiposDeDisco = TIPOS_DE_DISCO;

  readonly fabricantes = signal<Fabricante[]>([]);
  readonly expandido = signal<number | null>(null);

  readonly fabricanteId = signal<number | null>(null);
  readonly tipoActivoId = signal<number | null>(null);
  readonly nombre = signal('');
  readonly cpu = signal('');
  readonly ramGb = signal<number | null>(null);
  readonly discoDuroGb = signal<number | null>(null);
  readonly tipoDiscoDuro = signal('');
  readonly ssdGb = signal<number | null>(null);
  readonly gpu = signal('');
  readonly motherboard = signal('');

  /** Primero el fabricante; luego solo sus tipos (como v1) */
  readonly tiposDelFabricante = computed(() => this.fabricantes().find((f) => f.id === this.fabricanteId())?.tipoActivos ?? []);

  override ngOnInit(): void {
    super.ngOnInit();
    this.http.get<Fabricante[]>('/api/inventario/fabricantes/activos').then((fabricantes) => this.fabricantes.set(fabricantes));
  }

  elegirFabricante(id: string): void {
    this.fabricanteId.set(id ? Number(id) : null);
    this.tipoActivoId.set(null);
  }

  alternarDetalle(id: number): void {
    this.expandido.update((actual) => (actual === id ? null : id));
  }

  protected llenarFormulario(fila: Modelo | null): void {
    this.fabricanteId.set(fila?.fabricante.id ?? null);
    this.tipoActivoId.set(fila?.tipoActivo.id ?? null);
    this.nombre.set(fila?.nombre ?? '');
    this.cpu.set(fila?.cpu ?? '');
    this.ramGb.set(fila?.ramGb ?? null);
    this.discoDuroGb.set(fila?.discoDuroGb ?? null);
    this.tipoDiscoDuro.set(fila?.tipoDiscoDuro ?? '');
    this.ssdGb.set(fila?.ssdGb ?? null);
    this.gpu.set(fila?.gpu ?? '');
    this.motherboard.set(fila?.motherboard ?? '');
  }

  protected datosDelFormulario(): DatosModelo {
    return {
      fabricanteId: this.fabricanteId(),
      tipoActivoId: this.tipoActivoId(),
      nombre: this.nombre(),
      cpu: this.cpu(),
      ramGb: this.ramGb(),
      discoDuroGb: this.discoDuroGb(),
      tipoDiscoDuro: this.tipoDiscoDuro() || null,
      ssdGb: this.ssdGb(),
      gpu: this.gpu() || null,
      motherboard: this.motherboard() || null,
    };
  }
}
