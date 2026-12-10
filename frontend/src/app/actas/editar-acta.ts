import { NgTemplateOutlet } from '@angular/common';
import {
  Component,
  computed,
  effect,
  inject,
  input,
  model,
  output,
  signal,
  untracked,
} from '@angular/core';
import { FormsModule } from '@angular/forms';
import { HlmButtonImports } from '@spartan-ng/helm/button';
import { HlmDialogImports } from '@spartan-ng/helm/dialog';
import { HlmInputImports } from '@spartan-ng/helm/input';
import { HlmLabelImports } from '@spartan-ng/helm/label';
import { HlmTextareaImports } from '@spartan-ng/helm/textarea';
import { ApiService, ErrorApi } from '../nucleo/api.service';
import { avisos } from '../nucleo/avisos';
import { CONFIGURACION } from '../nucleo/configuracion';
import {
  CATEGORIAS_EVIDENCIA,
  Checklist,
  ClaveChecklist,
  DetalleActa,
  ESTADOS_FISICOS,
  ETIQUETAS_CHECKLIST,
  MOTIVOS_DEVOLUCION,
  clavesDe,
} from './actas.modelo';
import { FotoElegida, FotosConCategoria } from '../compartido/fotos-con-categoria';
import {
  CONDICIONES_EQUIPO,
  TIPOS_ASIGNACION,
} from '../inventario/asignaciones/asignaciones.modelo';
import { SelectorBuscable } from '../compartido/selector-buscable';

/** Lo que se capturó al asignar y se corrige en un acta de entrega pendiente (GET /actas/{id}/datos-entrega) */
interface DatosEntrega {
  fechaAsignacion: string;
  fechaDevolucionEstimada: string | null;
  tipoAsignacion: string | null;
  precioReposicion: number | null;
  monedaReposicion: string | null;
  condicionEquipo: 'NUEVO' | 'USADO' | null;
  accesorios: string | null;
  nombrePc: string | null;
  nombreUsuarioPc: string | null;
  esComputo: boolean;
}

const API = '/api/inventario/actas';

/**
 * Editar un acta pendiente de firma (la misma acta, sin generar otra versión): datos del equipo y de la entrega,
 * checklist u observaciones, y sus fotos. Se abre en la ficha del acta y en "Todas las actas"; si no recibe el
 * detalle ya cargado, lo pide con el id.
 */
@Component({
  selector: 'nx-editar-acta',
  imports: [
    SelectorBuscable,
    FotosConCategoria,
    NgTemplateOutlet,
    FormsModule,
    HlmButtonImports,
    HlmDialogImports,
    HlmInputImports,
    HlmLabelImports,
    HlmTextareaImports,
  ],
  templateUrl: './editar-acta.html',
})
export class EditarActa {
  private readonly http = inject(ApiService);
  private readonly apiUrl = inject(CONFIGURACION).apiUrl;

  readonly abierto = model(false);
  /** El acta que se edita */
  readonly actaId = input<number | null>(null);
  /** El detalle ya cargado (en la ficha), para no volver a pedirlo */
  readonly detalle = input<DetalleActa | null>(null);
  /** Al guardar: el acta actualizada */
  readonly guardado = output<DetalleActa>();

  protected readonly etiquetasChecklist = ETIQUETAS_CHECKLIST;
  protected readonly categorias = CATEGORIAS_EVIDENCIA;
  protected readonly listaEstadosFisicos = Object.entries(ESTADOS_FISICOS);
  protected readonly listaMotivos = Object.entries(MOTIVOS_DEVOLUCION);
  protected readonly condiciones = CONDICIONES_EQUIPO;
  protected readonly clavesCondicion = ['NUEVO', 'USADO'] as const;
  protected readonly listaTiposAsignacion = Object.entries(TIPOS_ASIGNACION).filter(
    ([clave]) => clave !== 'VENTA',
  );

  /** El acta que se edita (null mientras carga) */
  readonly acta = signal<DetalleActa | null>(null);
  readonly guardando = signal(false);
  readonly errores = signal<Record<string, string>>({});

  readonly checklistEditado = signal<Checklist>({});
  readonly clavesChecklist = computed(() => clavesDe(this.acta()?.checklist));
  readonly marcadosChecklist = computed(() => this.clavesChecklist().filter((clave) => this.checklistEditado()[clave]).length);
  readonly todoMarcadoChecklist = computed(() => this.clavesChecklist().length > 0 && this.marcadosChecklist() === this.clavesChecklist().length);

  /** Marca (o desmarca) de una vez todo lo que admite el equipo */
  marcarTodoChecklist(): void {
    const valor = !this.todoMarcadoChecklist();
    this.checklistEditado.set(Object.fromEntries(this.clavesChecklist().map((clave) => [clave, valor])));
  }
  observacionesAdmin = '';
  motivoDevolucion = '';
  estadoFisico = 'BUENO';
  accesorios = '';

  /** Acta de entrega: lo que se capturó al asignar (null mientras carga) */
  readonly datosEntrega = signal<DatosEntrega | null>(null);
  readonly condicionEntrega = signal<'NUEVO' | 'USADO'>('USADO');
  fechaAsignacion = '';
  fechaDevolucionEstimada = '';
  tipoAsignacion = 'ASIGNACION_DIRECTA';
  precioReposicion: number | null = null;
  monedaReposicion = 'PEN';
  accesoriosEntregados = '';
  nombrePc = '';
  nombreUsuarioPc = '';

  /** Fotos nuevas y las existentes que se quitarán al guardar */
  readonly fotosNuevas = signal<FotoElegida[]>([]);
  readonly fotosQuitadas = signal<number[]>([]);

  constructor() {
    effect(() => {
      if (this.abierto()) {
        untracked(() => this.cargar());
      }
    });
  }

  urlEvidencia(evidenciaId: number): string {
    // Las imágenes no pasan por ApiService: llevan la base de la API a mano
    return `${this.apiUrl}${API}/${this.acta()!.id}/evidencias/${evidenciaId}/imagen`;
  }

  motivoDevolucionTexto(motivo: string | null): string | null {
    return motivo ? (MOTIVOS_DEVOLUCION[motivo] ?? motivo) : null;
  }

  cerrar(): void {
    if (!this.guardando()) {
      this.abierto.set(false);
    }
  }

  alternarChecklist(clave: ClaveChecklist): void {
    this.checklistEditado.update((checklist) => ({ ...checklist, [clave]: !checklist[clave] }));
  }

  alternarQuitada(evidenciaId: number): void {
    this.fotosQuitadas.update((ids) =>
      ids.includes(evidenciaId) ? ids.filter((id) => id !== evidenciaId) : [...ids, evidenciaId],
    );
  }

  /** Guarda los datos corregidos, quita las fotos marcadas y sube las nuevas; el acta sigue pendiente de firma */
  async guardar(): Promise<void> {
    const acta = this.acta();
    if (!acta) {
      return;
    }
    const cuerpo = this.correccion(acta);

    this.guardando.set(true);
    this.errores.set({});
    try {
      await this.http.put<DetalleActa>(`${API}/${acta.id}`, cuerpo);
      for (const id of this.fotosQuitadas()) {
        await this.http.delete(`${API}/${acta.id}/evidencias/${id}`);
      }
      for (const foto of this.fotosNuevas()) {
        const datos = new FormData();
        datos.append('archivo', foto.archivo);
        datos.append('categoria', foto.categoria);
        datos.append('notas', foto.nota);
        await this.http.post(`${API}/${acta.id}/evidencias`, datos);
      }
      const actualizada = await this.http.get<DetalleActa>(`${API}/${acta.id}`);
      this.fotosNuevas.set([]);
      this.fotosQuitadas.set([]);
      this.guardando.set(false);
      this.abierto.set(false);
      avisos.exito('Acta actualizada. Sigue pendiente de firma.');
      this.guardado.emit(actualizada);
    } catch (error) {
      // Los errores 422 quedan en el formulario; el resto, en un aviso
      const errorApi = ErrorApi.desde(error);
      errorApi.estado === 422 ? this.errores.set(errorApi.errores) : avisos.error(errorApi);
    } finally {
      this.guardando.set(false);
    }
  }

  /** Lo corregido, como lo espera la API */
  private correccion(acta: DetalleActa): Record<string, unknown> {
    return acta.tipo === 'ENTREGA'
      ? {
          checklist: this.checklistEditado(),
          observacionesAdmin: this.observacionesAdmin.trim(),
          ...this.correccionDeEntrega(),
        }
      : {
          observacionesAdmin: this.observacionesAdmin.trim(),
          motivoDevolucion: this.motivoDevolucion || null,
          estadoFisico: this.estadoFisico,
          accesorios: this.accesorios
            .split(',')
            .map((accesorio) => accesorio.trim())
            .filter(Boolean),
        };
  }

  /** Los datos de la entrega corregidos (solo si ya se cargaron) */
  private correccionDeEntrega(): Record<string, unknown> {
    const datos = this.datosEntrega();
    if (!datos) {
      return {};
    }

    return {
      fechaAsignacion: this.fechaAsignacion ? `${this.fechaAsignacion}:00` : null,
      fechaDevolucionEstimada: this.fechaDevolucionEstimada || null,
      tipoAsignacion: this.tipoAsignacion,
      precioReposicion: this.precioReposicion ?? null,
      monedaReposicion: this.monedaReposicion,
      condicionEquipo: this.condicionEntrega(),
      accesoriosEntregados: this.accesoriosEntregados.trim(),
      ...(datos.esComputo
        ? { nombrePc: this.nombrePc.trim(), nombreUsuarioPc: this.nombreUsuarioPc.trim() }
        : {}),
    };
  }

  /** Toma el detalle recibido (o lo pide) y llena el formulario con lo que tiene el acta */
  private async cargar(): Promise<void> {
    this.errores.set({});
    this.fotosNuevas.set([]);
    this.fotosQuitadas.set([]);
    this.datosEntrega.set(null);
    this.acta.set(null);

    const id = this.actaId() ?? this.detalle()?.id ?? null;
    if (id === null) {
      return;
    }
    let acta = this.detalle();
    if (acta?.id !== id) {
      try {
        acta = await this.http.get<DetalleActa>(`${API}/${id}`);
      } catch (error) {
        avisos.error(error);
        this.abierto.set(false);
        return;
      }
    }

    const checklist = acta.checklist ?? {};
    this.checklistEditado.set(
      Object.fromEntries(clavesDe(checklist).map((clave) => [clave, !!checklist[clave]])),
    );
    this.observacionesAdmin = acta.observacionesAdmin ?? '';
    this.motivoDevolucion = acta.motivoDevolucion ?? '';
    this.estadoFisico = acta.estadoFisico ?? 'BUENO';
    this.accesorios = (acta.accesorios ?? []).join(', ');
    this.acta.set(acta);
    if (acta.tipo === 'ENTREGA') {
      await this.cargarDatosEntrega(acta.id);
    }
  }

  /** Precarga los datos de la entrega, como en el asistente de asignar */
  private async cargarDatosEntrega(id: number): Promise<void> {
    try {
      const datos = await this.http.get<DatosEntrega>(`${API}/${id}/datos-entrega`);
      this.fechaAsignacion = datos.fechaAsignacion.slice(0, 16);
      this.fechaDevolucionEstimada = datos.fechaDevolucionEstimada ?? '';
      this.tipoAsignacion = datos.tipoAsignacion ?? 'ASIGNACION_DIRECTA';
      this.precioReposicion = datos.precioReposicion;
      this.monedaReposicion = datos.monedaReposicion ?? 'PEN';
      this.condicionEntrega.set(datos.condicionEquipo ?? 'USADO');
      this.accesoriosEntregados = datos.accesorios ?? '';
      this.nombrePc = datos.nombrePc ?? '';
      this.nombreUsuarioPc = datos.nombreUsuarioPc ?? '';
      this.datosEntrega.set(datos);
    } catch (error) {
      avisos.error(error);
    }
  }
}
