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
import { SesionService } from '../nucleo/sesion.service';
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
import { InformeTecnicoDialogo } from '../inventario/asignaciones/informe-tecnico';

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
const API_SIN_ACTA = '/api/inventario/calidad-datos/sin-acta';

/** El precio que se propone al generar el acta (del modelo o de la compra) y de dónde salió */
export interface PropuestaDePrecio {
  precio: number | null;
  moneda: string;
  texto: string | null;
}

/** El acta que se generó para firmar */
export interface ActaGeneradaParaFirmar {
  asignacionId: number;
  actaId: number;
  codigo: string;
}

/**
 * Editar un acta pendiente de firma (la misma acta, sin generar otra versión): datos del equipo y de la entrega,
 * checklist u observaciones, y sus fotos. Se abre en la ficha del acta y en "Todas las actas"; si no recibe el
 * detalle ya cargado, lo pide con el id. Con asignacionId, en cambio, genera el acta de entrega para firmar
 * (Calidad de datos): muestra todo lo que llevará, para corregirlo ahí mismo antes de enviarla.
 */
@Component({
  selector: 'nx-editar-acta',
  imports: [
    SelectorBuscable,
    FotosConCategoria,
    InformeTecnicoDialogo,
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
  private readonly sesion = inject(SesionService);

  readonly abierto = model(false);
  /** El acta que se edita */
  readonly actaId = input<number | null>(null);
  /** El detalle ya cargado (en la ficha), para no volver a pedirlo */
  readonly detalle = input<DetalleActa | null>(null);
  /** Al guardar: el acta actualizada */
  readonly guardado = output<DetalleActa>();

  /** Generar el acta de esta asignación (en vez de editar una que ya existe) */
  readonly asignacionId = input<number | null>(null);
  /** Al generar: el equipo y a quién, para el encabezado */
  readonly equipo = input<string | null>(null);
  readonly beneficiario = input<string | null>(null);
  /** Al generar sin precio en la asignación: el que se propone y de dónde salió */
  readonly propuesta = input<PropuestaDePrecio | null>(null);
  /** Al generar: el acta creada */
  readonly generada = output<ActaGeneradaParaFirmar>();

  readonly generando = computed(() => this.asignacionId() !== null);
  /** Las fotos se suben al acta ya creada: hace falta poder corregir actas */
  readonly puedeSubirFotos = computed(() => !this.generando() || this.sesion.puede('inventario.actas.regenerar'));
  /** De dónde salió el precio propuesto (al generar) */
  readonly textoPrecio = signal<string | null>(null);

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
  /** Devolución por avería: su informe técnico (falta, ya está) y si TI decide seguir sin él al guardar */
  readonly informe = signal<{ falta: boolean; tiene: boolean; sinInforme: boolean } | null>(null);
  readonly cambiandoInforme = signal(false);
  readonly sinInforme = signal(false);
  readonly haciendoInforme = signal(false);
  readonly puedeHacerInforme = computed(() => this.sesion.puede('inventario.asignaciones.devolver'));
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
    if (this.generando()) {
      await this.generar();
      return;
    }
    const cuerpo = this.correccion(acta);

    this.guardando.set(true);
    this.errores.set({});
    try {
      await this.http.put<DetalleActa>(`${API}/${acta.id}`, cuerpo);
      if (acta.tipo === 'DEVOLUCION' && this.sinInforme() && this.informe()?.falta) {
        await this.http.post(`/api/inventario/asignaciones/${acta.asignacionId}/sin-informe-tecnico`, {});
      }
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

  /** Crea el acta con lo revisado (los datos de la entrega, el checklist y las observaciones) y le sube las fotos */
  private async generar(): Promise<void> {
    const asignacionId = this.asignacionId()!;
    this.guardando.set(true);
    this.errores.set({});
    let acta: ActaGeneradaParaFirmar;
    try {
      acta = await this.http.post<ActaGeneradaParaFirmar>(`${API_SIN_ACTA}/${asignacionId}/generar-acta`, {
        ...this.correccionDeEntrega(),
        checklist: this.checklistEditado(),
        observacionesAdmin: this.observacionesAdmin.trim(),
      });
    } catch (error) {
      const errorApi = ErrorApi.desde(error);
      errorApi.estado === 422 ? this.errores.set(errorApi.errores) : avisos.error(errorApi);
      this.guardando.set(false);
      return;
    }

    try {
      await this.subirFotos(acta.actaId);
      avisos.exito(`Acta ${acta.codigo} enviada a ${this.beneficiario() ?? 'el beneficiario'} para que la firme.`);
    } catch (error) {
      avisos.error(`El acta ${acta.codigo} se generó, pero no se pudieron subir todas las fotos: agrégalas desde Editar acta.`);
    } finally {
      this.fotosNuevas.set([]);
      this.guardando.set(false);
      this.abierto.set(false);
      this.generada.emit(acta);
    }
  }

  private async subirFotos(actaId: number): Promise<void> {
    for (const foto of this.fotosNuevas()) {
      const datos = new FormData();
      datos.append('archivo', foto.archivo);
      datos.append('categoria', foto.categoria);
      datos.append('notas', foto.nota);
      await this.http.post(`${API}/${actaId}/evidencias`, datos);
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
  /** Si la devolución espera su informe técnico (por avería) o ya lo tiene */
  async cargarInforme(actaId: number): Promise<void> {
    this.sinInforme.set(false);
    try {
      const vista = await this.http.get<{ falta: boolean; informe: unknown | null; sinInforme: boolean }>(
        `${API}/${actaId}/informe-tecnico`,
      );
      this.informe.set({ falta: vista.falta, tiene: !!vista.informe, sinInforme: vista.sinInforme });
    } catch {
      this.informe.set(null);
    }
  }

  /** Deshace "seguir sin informe" (vuelve a esperarlo) o quita el informe hecho o subido, al instante */
  async deshacerInforme(que: 'sin-informe' | 'informe'): Promise<void> {
    const acta = this.acta();
    if (!acta) {
      return;
    }
    this.cambiandoInforme.set(true);
    try {
      await this.http.delete(
        `/api/inventario/asignaciones/${acta.asignacionId}/${que === 'informe' ? 'informe-tecnico' : 'sin-informe-tecnico'}`,
      );
      avisos.exito(
        que === 'informe'
          ? 'Informe técnico quitado: el acta vuelve a esperarlo.'
          : 'Listo: el acta vuelve a esperar el informe técnico.',
      );
      await this.cargarInforme(acta.id);
    } catch (error) {
      avisos.error(error);
    } finally {
      this.cambiandoInforme.set(false);
    }
  }

  private async cargar(): Promise<void> {
    this.errores.set({});
    this.informe.set(null);
    this.fotosNuevas.set([]);
    this.fotosQuitadas.set([]);
    this.datosEntrega.set(null);
    this.acta.set(null);
    this.textoPrecio.set(null);

    if (this.generando()) {
      await this.cargarParaGenerar(this.asignacionId()!);
      return;
    }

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
    if (acta.tipo === 'DEVOLUCION') {
      await this.cargarInforme(acta.id);
    }
  }

  /** Lo que llevará el acta que se va a generar: lo capturado al asignar y el checklist de su equipo, sin marcar */
  private async cargarParaGenerar(asignacionId: number): Promise<void> {
    try {
      const { datos, checklist } = await this.http.get<{ datos: DatosEntrega; checklist: Checklist }>(
        `${API_SIN_ACTA}/${asignacionId}/para-generar`,
      );
      this.checklistEditado.set({ ...checklist });
      this.observacionesAdmin = '';
      // El editor muestra un acta: aquí una de entrega aún sin código, sin fotos y con el checklist del equipo
      this.acta.set({ id: 0, codigo: '', tipo: 'ENTREGA', checklist, evidencias: [], motivoRechazo: null } as unknown as DetalleActa);
      this.llenarDatosEntrega(datos);
      if (!this.listaTiposAsignacion.some(([clave]) => clave === this.tipoAsignacion)) {
        this.tipoAsignacion = 'ASIGNACION_DIRECTA';
      }
      const propuesta = this.propuesta();
      if (datos.precioReposicion === null && propuesta) {
        this.precioReposicion = propuesta.precio;
        this.monedaReposicion = propuesta.moneda;
        this.textoPrecio.set(propuesta.texto);
      }
    } catch (error) {
      avisos.error(error);
      this.abierto.set(false);
    }
  }

  /** Precarga los datos de la entrega, como en el asistente de asignar */
  private async cargarDatosEntrega(id: number): Promise<void> {
    try {
      this.llenarDatosEntrega(await this.http.get<DatosEntrega>(`${API}/${id}/datos-entrega`));
    } catch (error) {
      avisos.error(error);
    }
  }

  private llenarDatosEntrega(datos: DatosEntrega): void {
    {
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
    }
  }
}
