import { Component, OnInit, computed, inject, signal } from '@angular/core';
import { DatePipe, DecimalPipe } from '@angular/common';
import { FormsModule } from '@angular/forms';
import { NgIcon, provideIcons } from '@ng-icons/core';
import {
  lucideEllipsis,
  lucideEye,
  lucideImage,
  lucideImagePlus,
  lucidePencil,
  lucidePower,
  lucideTrash2,
} from '@ng-icons/lucide';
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
import { ErrorApi } from '../../nucleo/api.service';
import { avisos } from '../../nucleo/avisos';
import { CONFIGURACION } from '../../nucleo/configuracion';
import { TomarFoto } from '../../compartido/tomar-foto';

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
  /** Tiene foto: la muestran las fichas de sus equipos que no tienen foto propia */
  tieneImagen: boolean;
  actualizadoEn: string | null;
  /** Precio de reposición que se propone al asignar sus equipos (cada asignación guarda su copia) */
  precioReposicion: number | null;
  monedaReposicion: 'PEN' | 'USD' | null;
  /** Cuándo se puso o se confirmó el precio */
  precioActualizadoEn: string | null;
  /** Ya pasó un año: hay que revisarlo */
  precioPorRevisar: boolean;
}

interface DatosModelo {
  tipoActivoId: number | null;
  fabricanteId: number | null;
  nombre: string;
  cpu: string | null;
  ramGb: number | null;
  discoDuroGb: number | null;
  tipoDiscoDuro: string | null;
  ssdGb: number | null;
  gpu: string | null;
  motherboard: string | null;
  precioReposicion: number | null;
  monedaReposicion: string | null;
}

/** Tipos de disco que ofrece el formulario (como v1) */
export const TIPOS_DE_DISCO = ['SATA', 'SAS', 'NVMe', 'M.2'];

/** Modelos de cada fabricante con sus especificaciones (las heredan los equipos). */
@Component({
  selector: 'nx-modelos',
  imports: [
    TomarFoto,
    SelectorBuscable,
    DatePipe,
    DecimalPipe,
    FormsModule,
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
  providers: [
    provideIcons({
      lucideEllipsis,
      lucideEye,
      lucideImage,
      lucideImagePlus,
      lucidePencil,
      lucidePower,
      lucideTrash2,
    }),
  ],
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
  readonly precioReposicion = signal<number | null>(null);
  readonly monedaReposicion = signal<'PEN' | 'USD'>('PEN');
  /** El modelo que se edita, con su foto al día (la foto se sube o se quita al momento, no al guardar) */
  readonly modeloEditado = signal<Modelo | null>(null);
  readonly subiendoImagen = signal(false);
  /** La foto elegida al crear el modelo: se sube apenas se guarda */
  readonly fotoPendiente = signal<File | null>(null);
  readonly vistaPrevia = signal<string | null>(null);
  private readonly apiUrl = inject(CONFIGURACION).apiUrl;

  /** Primero el fabricante; luego solo sus tipos (como v1) */
  readonly tiposDelFabricante = computed(
    () => this.fabricantes().find((f) => f.id === this.fabricanteId())?.tipoActivos ?? [],
  );

  /** Qué especificaciones lleva el tipo elegido: todas en cómputo; CPU, RAM y almacenamiento en un celular; ninguna en un UPS, monitor o módem */
  readonly categoria = computed(
    () => this.tiposDelFabricante().find((t) => t.id === this.tipoActivoId())?.categoria ?? null,
  );
  readonly esComputo = computed(() => this.categoria() === 'COMPUTO');
  readonly esMovil = computed(() => this.categoria() === 'MOVIL');

  override ngOnInit(): void {
    super.ngOnInit();
    this.http
      .get<Fabricante[]>('/api/inventario/fabricantes/activos')
      .then((fabricantes) => this.fabricantes.set(fabricantes));
  }

  elegirFabricante(id: string): void {
    this.fabricanteId.set(id ? Number(id) : null);
    this.tipoActivoId.set(null);
  }

  alternarDetalle(id: number): void {
    this.expandido.update((actual) => (actual === id ? null : id));
  }

  protected llenarFormulario(fila: Modelo | null): void {
    this.modeloEditado.set(fila);
    this.elegirFotoPendiente(null);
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
    this.precioReposicion.set(fila?.precioReposicion ?? null);
    this.monedaReposicion.set(fila?.monedaReposicion ?? 'PEN');
  }

  /** La foto del modelo (lleva la fecha del último cambio para que el navegador no muestre una vieja) */
  urlImagen(modelo: Modelo): string {
    return `${this.apiUrl}${this.api}/${modelo.id}/imagen?v=${encodeURIComponent(modelo.actualizadoEn ?? '')}`;
  }

  /** Al crear: la foto se guarda con el modelo */
  elegirFotoPendiente(archivo: File | null): void {
    const anterior = this.vistaPrevia();
    if (anterior) {
      URL.revokeObjectURL(anterior);
    }
    this.fotoPendiente.set(archivo);
    this.vistaPrevia.set(archivo ? URL.createObjectURL(archivo) : null);
  }

  protected override async despuesDeCrear(creado: Modelo): Promise<void> {
    const foto = this.fotoPendiente();
    if (!foto) {
      return;
    }
    this.modeloEditado.set(creado);
    await this.guardarImagen(foto);
    this.elegirFotoPendiente(null);
  }

  async subirImagen(evento: Event): Promise<void> {
    const entrada = evento.target as HTMLInputElement;
    const archivo = entrada.files?.[0];
    entrada.value = '';
    if (archivo && !this.modeloEditado()) {
      this.elegirFotoPendiente(archivo);
    } else if (archivo) {
      await this.guardarImagen(archivo);
    }
  }

  /** La elegida o la tomada con la cámara */
  async guardarImagen(archivo: File): Promise<void> {
    const modelo = this.modeloEditado();
    if (!modelo) {
      return;
    }
    const envio = new FormData();
    envio.append('imagen', archivo);
    await this.cambiarImagen(() =>
      this.http.post<Modelo>(`${this.api}/${modelo.id}/imagen`, envio),
    );
  }

  async quitarImagen(): Promise<void> {
    const modelo = this.modeloEditado();
    if (modelo) {
      await this.cambiarImagen(() => this.http.delete<Modelo>(`${this.api}/${modelo.id}/imagen`));
    }
  }

  /** Sin aviso de éxito: la foto se ve cambiar en la misma ventana (el aviso es al guardar el modelo); los errores sí */
  private async cambiarImagen(pedido: () => Promise<Modelo>): Promise<void> {
    this.subiendoImagen.set(true);
    try {
      this.modeloEditado.set(await pedido());
      await this.listado.refrescar();
    } catch (error) {
      const errorApi = ErrorApi.desde(error);
      // El motivo exacto (formato, tamaño) viene en el campo "imagen"
      avisos.error(
        errorApi.errores['imagen']
          ? new ErrorApi(errorApi.estado, errorApi.errores['imagen'])
          : errorApi,
      );
    } finally {
      this.subiendoImagen.set(false);
    }
  }

  protected datosDelFormulario(): DatosModelo {
    // Solo lo que el tipo muestra: lo escrito antes de cambiar de tipo no se guarda
    const computo = this.esComputo();
    const conBasicos = computo || this.esMovil();
    return {
      fabricanteId: this.fabricanteId(),
      tipoActivoId: this.tipoActivoId(),
      nombre: this.nombre(),
      cpu: conBasicos ? this.cpu() || null : null,
      ramGb: conBasicos ? this.ramGb() : null,
      discoDuroGb: conBasicos ? this.discoDuroGb() : null,
      tipoDiscoDuro: computo ? this.tipoDiscoDuro() || null : null,
      ssdGb: computo ? this.ssdGb() : null,
      gpu: computo ? this.gpu() || null : null,
      motherboard: computo ? this.motherboard() || null : null,
      // Un campo de número vacío llega como null o '': sin precio
      precioReposicion: typeof this.precioReposicion() === 'number' ? this.precioReposicion() : null,
      monedaReposicion: this.monedaReposicion(),
    };
  }
}
