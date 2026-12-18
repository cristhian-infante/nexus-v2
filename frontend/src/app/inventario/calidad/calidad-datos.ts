import { DatePipe, DecimalPipe, NgTemplateOutlet } from '@angular/common';
import { Component, OnInit, computed, inject, input, signal } from '@angular/core';
import { RouterLink } from '@angular/router';
import { NgIcon, provideIcons } from '@ng-icons/core';
import {
  lucideChevronRight,
  lucideCircleCheck,
  lucideEllipsis,
  lucideEye,
  lucideFilePlus2,
  lucideFileUp,
  lucideImagePlus,
  lucideMapPin,
  lucideMerge,
  lucidePencil,
  lucideTriangleAlert,
} from '@ng-icons/lucide';
import { HlmButtonImports } from '@spartan-ng/helm/button';
import { HlmDialogImports } from '@spartan-ng/helm/dialog';
import { HlmDropdownMenuImports } from '@spartan-ng/helm/dropdown-menu';
import { HlmInputImports } from '@spartan-ng/helm/input';
import { HlmLabelImports } from '@spartan-ng/helm/label';
import { HlmTableImports } from '@spartan-ng/helm/table';
import { ListadoServidor } from '../../compartido/listado';
import { Indicador } from '../../compartido/indicador';
import { OrdenColumna } from '../../compartido/orden-columna';
import { Paginacion } from '../../compartido/paginacion';
import { ApiService, ErrorApi, Pagina } from '../../nucleo/api.service';
import { avisos } from '../../nucleo/avisos';
import { SesionService } from '../../nucleo/sesion.service';
import {
  ActaGenerada,
  Moneda,
  OrigenPrecio,
  ResultadoBloque,
  SinActaFirmada,
  TIPOS_PARA_ACTA,
  estadoActa,
  hoyLocal,
  propuestaDeActa,
  resumenBloque,
} from './sin-acta.modelo';
import { EditarActa, PropuestaDePrecio } from '../../actas/editar-acta';
import { nombreApp } from '../../nucleo/marca';
import { Ver } from '../../compartido/vista-rapida/ver.directive';
import { SelectorBuscable } from '../../compartido/selector-buscable';

/** Una nota de equipos fijos que parece un lugar, con cuántos equipos la tienen en esa sede */
interface SugerenciaUbicacion {
  sedeId: number;
  sede: string;
  nombre: string;
  equipos: number;
  /** Qué equipos son: su etiqueta y tipo, fabricante y modelo */
  detalle: { etiqueta: string; descripcion: string }[];
}

/** Una ubicación de la sede, con cuántos equipos tiene */
interface UbicacionDeSede {
  id: number;
  nombre: string;
  equipos: number;
}

interface SugerenciasUbicacion {
  sugerencias: SugerenciaUbicacion[];
  fijosSinUbicacion: number;
}

interface EquipoResumido {
  id: number;
  etiqueta: string;
  estado: string;
}

interface ResumenCalidad {
  macs: number;
  series: { serie: string; equipos: EquipoResumido[] }[];
  licencias: {
    id: number;
    nombre: string;
    tipo: string;
    instalaciones: number;
    puestos: number;
    exceso: number;
  }[];
  totalSinActa: number;
  software: { tipo: string; registros: { id: number; nombre: string; version: string | null }[] }[];
  diasParaFirmar: number;
  /** Los modelos con equipos que no tienen foto (los de más equipos primero; hasta 30) */
  modelosSinFoto: {
    id: number;
    nombre: string;
    fabricante: string | null;
    tipo: string | null;
    equipos: number;
  }[];
  totalModelosSinFoto: number;
  /** Equipos de cómputo asignados sin acceso remoto (hasta 30) */
  sinAccesoRemoto: { id: number; etiqueta: string; tipo: string | null; persona: string | null }[];
  totalSinAccesoRemoto: number;
  areasSinGerente: { id: number; nombre: string }[];
  /** Nombres que tienen varias personas (suele ser la misma con dos DNI; hasta 30) */
  personasDuplicadas: { nombre: string; personas: number }[];
  totalPersonasDuplicadas: number;
  /** Equipos asignados sin persona (no se pueden devolver hasta ponerles quién los tiene; hasta 30) */
  asignadosSinPersona: {
    asignacionId: number;
    etiqueta: string;
    tipo: string | null;
    desde: string | null;
  }[];
  totalAsignadosSinPersona: number;
  /** Reservados sin saber para quién (persona null) o con la reserva vencida (hasta 30) */
  reservasPorRevisar: {
    equipoId: number;
    etiqueta: string;
    tipo: string | null;
    persona: string | null;
    paraQue: string | null;
    hasta: string | null;
  }[];
  totalReservasPorRevisar: number;
  /** Quienes dejaron la empresa (persona inactiva) y aún tienen equipos (hasta 30) */
  cesadosConEquipos: {
    personaId: number;
    nombre: string;
    documento: string | null;
    equipos: number;
  }[];
  totalCesadosConEquipos: number;
  /** Quienes entraron hace poco y aún no tienen equipo (hasta 30) */
  ingresosSinEquipo: {
    personaId: number;
    nombre: string;
    cargo: string | null;
    desde: string | null;
  }[];
  totalIngresosSinEquipo: number;
  /** Cuántos marcó TI como que no llevan equipo (operarios…) */
  totalNoRequierenEquipo: number;
  /** Devueltos por avería sin informe técnico: su acta no se firma hasta que TI lo haga (los más antiguos primero; hasta 30) */
  devolucionesSinInforme: {
    asignacionId: number;
    etiqueta: string;
    persona: string | null;
    devuelto: string;
    recibidoPor: string | null;
  }[];
  totalDevolucionesSinInforme: number;
  /** Modelos cuyo precio de reposición se puso o confirmó hace un año o más (los más antiguos primero; hasta 30) */
  preciosPorRevisar: PrecioPorRevisar[];
  totalPreciosPorRevisar: number;
  /** Modelos activos con equipos sin precio de reposición, con el sugerido de sus compras (los de más equipos primero; hasta 30) */
  modelosSinPrecio: ModeloSinPrecio[];
  totalModelosSinPrecio: number;
}

/** Un modelo con equipos y sin precio de reposición */
interface ModeloSinPrecio {
  modeloId: number;
  nombre: string;
  fabricante: string | null;
  tipo: string | null;
  equipos: number;
  /** Promedio de sus últimas compras (sin IGV), en la moneda de la más reciente; null si no hay compras con precio */
  sugerido: number | null;
  monedaSugerida: 'PEN' | 'USD' | null;
  compras: number;
}

/** El modelo cuyo precio se escribe en el diálogo */
interface PrecioAEditar {
  modeloId: number;
  nombre: string;
  precio: number | null;
  moneda: 'PEN' | 'USD';
}

/** Un modelo con el precio de reposición por revisar */
interface PrecioPorRevisar {
  modeloId: number;
  nombre: string;
  fabricante: string | null;
  tipo: string | null;
  precio: number;
  moneda: 'PEN' | 'USD';
  revisadoEn: string | null;
  equipos: number;
}

/** Alguien marcado como que no lleva equipo */
interface NoRequiereEquipo {
  personaId: number;
  nombre: string;
  cargo: string | null;
  motivo: string;
  marcadoEn: string;
  marcadoPor: string | null;
}

const API_SIN_EQUIPO = '/api/inventario/calidad-datos/no-requieren-equipo';

/** Una persona de un par evidente */
interface PersonaDelPar {
  id: number;
  nombre: string;
  tipoDocumento: string | null;
  numeroDocumento: string | null;
  empresa: string | null;
  equipos: number;
}

/** Un duplicado evidente y la persona correcta con la que se une */
interface ParEvidente {
  duplicada: PersonaDelPar;
  correcta: PersonaDelPar;
}

type Dialogo = 'generar' | 'subir' | 'bloque';

const API_SIN_ACTA = '/api/inventario/calidad-datos/sin-acta';

/** Datos del inventario mal cargados (como v1): cada caso enlaza a donde se corrige. */
@Component({
  selector: 'nx-calidad-datos',
  imports: [
    SelectorBuscable,
    Ver,
    RouterLink,
    DatePipe,
    DecimalPipe,
    NgTemplateOutlet,
    NgIcon,
    HlmButtonImports,
    HlmDialogImports,
    HlmDropdownMenuImports,
    HlmInputImports,
    HlmLabelImports,
    HlmTableImports,
    Indicador,
    Paginacion,
    OrdenColumna,
    EditarActa,
  ],
  providers: [
    provideIcons({
      lucideChevronRight,
      lucideCircleCheck,
      lucideEllipsis,
      lucideEye,
      lucideFilePlus2,
      lucideFileUp,
      lucideImagePlus,
      lucideMapPin,
      lucideMerge,
      lucidePencil,
      lucideTriangleAlert,
    }),
  ],
  templateUrl: './calidad-datos.html',
})
export class CalidadDatos implements OnInit {
  /** El nombre del sistema (APP_NOMBRE) */
  protected readonly app = nombreApp();
  private readonly http = inject(ApiService);
  private readonly sesion = inject(SesionService);

  protected readonly tiposParaActa = TIPOS_PARA_ACTA;
  protected readonly estadoActa = estadoActa;
  protected readonly resumenBloque = resumenBloque;
  protected readonly hoy = hoyLocal();
  /** Generar actas y subir las firmadas: quien puede asignar */
  readonly puedeRegularizar = computed(() => this.sesion.puede('inventario.asignaciones.asignar'));
  readonly puedeVerActas = computed(() => this.sesion.puede('inventario.actas.ver-todas'));
  /** Un acta generada que aún no se firma se puede corregir y completar con fotos */
  readonly puedeEditarActas = computed(() => this.sesion.puede('inventario.actas.regenerar'));
  /** Subir la foto de un modelo o revisar su precio desde aquí: quien puede editar modelos */
  readonly puedeSubirFotos = computed(() => this.sesion.puede('inventario.modelos.editar'));
  /** Poner o revisar el precio de reposición de un modelo */
  readonly puedeEditarModelos = this.puedeSubirFotos;
  readonly puedeVerAreas = computed(() => this.sesion.puede('soporte.solicitudes.configurar'));
  readonly puedeUnirPersonas = computed(() => this.sesion.puede('organizacion.personas.eliminar'));
  /** Ubicar equipos fijos (impresoras, PCs…) a partir de lo que dicen sus notas */
  readonly puedeUbicarEquipos = computed(() => this.sesion.puede('inventario.equipos.editar'));

  readonly datos = signal<ResumenCalidad | null>(null);
  readonly sinActa = new ListadoServidor<SinActaFirmada>((busqueda, pagina, orden) =>
    this.http.get<Pagina<SinActaFirmada>>('/api/inventario/calidad-datos/sin-acta', {
      busqueda,
      pagina,
      orden,
    }),
  );

  readonly resumen = computed(() => {
    const datos = this.datos();
    if (!datos) {
      return [];
    }

    const tarjetas = [
      { id: 'macs', titulo: 'MAC', total: datos.macs },
      { id: 'series', titulo: 'Series repetidas', total: datos.series.length },
      { id: 'licencias', titulo: 'Licencias excedidas', total: datos.licencias.length },
      { id: 'actas', titulo: 'Sin acta firmada', total: datos.totalSinActa },
      { id: 'software', titulo: 'Software duplicado', total: datos.software.length },
      { id: 'remoto', titulo: 'Sin acceso remoto', total: datos.totalSinAccesoRemoto },
      { id: 'areas', titulo: 'Áreas sin gerente', total: datos.areasSinGerente.length },
      { id: 'personas', titulo: 'Personas duplicadas', total: datos.totalPersonasDuplicadas },
      { id: 'sin-persona', titulo: 'Asignados sin persona', total: datos.totalAsignadosSinPersona },
      { id: 'reservas', titulo: 'Reservas por revisar', total: datos.totalReservasPorRevisar },
      {
        id: 'sin-informe',
        titulo: 'Averías sin informe',
        total: datos.totalDevolucionesSinInforme,
      },
      { id: 'sin-precio', titulo: 'Modelos sin precio', total: datos.totalModelosSinPrecio },
      { id: 'precios', titulo: 'Precios por revisar', total: datos.totalPreciosPorRevisar },
      { id: 'cesados', titulo: 'Cesados con equipos', total: datos.totalCesadosConEquipos },
      { id: 'ingresos', titulo: 'Ingresos sin equipo', total: datos.totalIngresosSinEquipo },
    ];
    const ubicaciones = this.sugerencias();

    return ubicaciones
      ? [
          ...tarjetas,
          {
            id: 'ubicaciones',
            titulo: 'Fijos sin ubicación',
            total: ubicaciones.fijosSinUbicacion,
          },
        ]
      : tarjetas;
  });

  async ngOnInit(): Promise<void> {
    try {
      this.datos.set(await this.http.get<ResumenCalidad>('/api/inventario/calidad-datos'));
      await this.sinActa.cargar(1);
    } catch (error) {
      avisos.error(error);
    }
    await this.cargarSugerencias();
  }

  // ── Ubicaciones de los equipos fijos desde sus notas ("Oficina de Administración")

  readonly sugerencias = signal<SugerenciasUbicacion | null>(null);
  /** Las elegidas, por sede y nombre */
  readonly elegidasUbicacion = signal<ReadonlySet<string>>(new Set());
  readonly ubicando = signal(false);

  protected claveSugerencia(s: SugerenciaUbicacion): string {
    return `${s.sedeId}|${s.nombre.toLowerCase()}`;
  }

  private async cargarSugerencias(): Promise<void> {
    if (!this.puedeUbicarEquipos()) {
      return;
    }
    try {
      const sugerencias = await this.http.get<SugerenciasUbicacion>(
        '/api/inventario/ubicaciones/sugerencias',
      );
      this.sugerencias.set(sugerencias);
      this.elegidasUbicacion.set(new Set());
    } catch (error) {
      avisos.error(error);
    }
  }

  alternarSugerencia(s: SugerenciaUbicacion): void {
    const clave = this.claveSugerencia(s);
    this.elegidasUbicacion.update((elegidas) => {
      const nuevas = new Set(elegidas);
      nuevas.has(clave) ? nuevas.delete(clave) : nuevas.add(clave);
      return nuevas;
    });
  }

  // ── Corregir aquí mismo la serie o el acceso remoto de un equipo (sin abrir todo su formulario)

  /** El equipo cuya serie se corrige (null: cerrado) */
  readonly corrigiendoSerie = signal<string | null>(null);
  readonly nuevaSerie = signal('');
  /** El equipo al que se le agrega el acceso remoto (null: cerrado) */
  readonly agregandoAcceso = signal<string | null>(null);
  readonly herramientas = signal<{ clave: string; nombre: string }[]>([]);
  /** Un programa y su ID por fila: un equipo puede tener varios (AnyDesk y RustDesk) */
  readonly filasAcceso = signal<{ herramienta: string; codigo: string }[]>([]);
  /** Se puede agregar otra fila mientras quede un programa sin usar */
  readonly quedanProgramas = computed(() => this.filasAcceso().length < this.herramientas().length);
  /** Guardar se activa cuando todas las filas tienen su ID */
  readonly accesosCompletos = computed(
    () =>
      this.filasAcceso().length > 0 &&
      this.filasAcceso().every((f) => !!f.herramienta && !!f.codigo.trim()),
  );
  readonly errorCorreccion = signal<string | null>(null);
  readonly corrigiendo = signal(false);

  abrirSerie(etiqueta: string, serieActual: string): void {
    this.errorCorreccion.set(null);
    this.nuevaSerie.set(serieActual);
    this.corrigiendoSerie.set(etiqueta);
  }

  async guardarSerie(): Promise<void> {
    const etiqueta = this.corrigiendoSerie();
    if (!etiqueta) {
      return;
    }
    await this.corregir(async () => {
      await this.http.patch(`/api/inventario/equipos/${encodeURIComponent(etiqueta)}/serie`, {
        numeroSerie: this.nuevaSerie(),
      });
      this.corrigiendoSerie.set(null);
      avisos.exito(`Serie de ${etiqueta} corregida.`);
    });
  }

  // ── Precio de reposición de un modelo (al año se pide revisarlo)

  /** El modelo cuyo precio se escribe (null: cerrado) */
  readonly actualizandoPrecio = signal<PrecioAEditar | null>(null);
  readonly nuevoPrecio = signal<number | null>(null);
  readonly nuevaMoneda = signal<'PEN' | 'USD'>('PEN');

  abrirPrecio(modelo: PrecioAEditar): void {
    this.errorCorreccion.set(null);
    this.nuevoPrecio.set(modelo.precio);
    this.nuevaMoneda.set(modelo.moneda);
    this.actualizandoPrecio.set(modelo);
  }

  /** Escribir el precio de un modelo sin precio: viene puesto el sugerido, si hay */
  abrirPrecioSinPrecio(modelo: ModeloSinPrecio): void {
    this.abrirPrecio({
      modeloId: modelo.modeloId,
      nombre: modelo.nombre,
      precio: modelo.sugerido,
      moneda: modelo.monedaSugerida ?? 'PEN',
    });
  }

  /** Usa el precio sugerido de sus compras */
  async usarSugerido(modelo: ModeloSinPrecio): Promise<void> {
    if (modelo.sugerido === null) {
      return;
    }
    await this.corregir(async () => {
      await this.http.patch(`/api/inventario/modelos/${modelo.modeloId}/precio`, {
        precioReposicion: modelo.sugerido,
        monedaReposicion: modelo.monedaSugerida ?? 'PEN',
      });
      avisos.exito(`Precio de ${modelo.nombre} guardado.`);
    });
    const error = this.errorCorreccion();
    if (error) {
      avisos.error(error);
    }
  }

  /** Los de la lista que tienen precio sugerido */
  readonly conSugerido = computed(() =>
    (this.datos()?.modelosSinPrecio ?? []).filter((m) => m.sugerido !== null),
  );
  readonly usandoSugeridos = signal(false);

  /** Usa el sugerido en todos los de la lista que lo tienen (uno por uno: si uno falla, sigue con el resto) */
  async usarTodosLosSugeridos(): Promise<void> {
    const modelos = this.conSugerido();
    this.usandoSugeridos.set(true);
    let guardados = 0;
    const fallidos: string[] = [];
    for (const modelo of modelos) {
      try {
        await this.http.patch(`/api/inventario/modelos/${modelo.modeloId}/precio`, {
          precioReposicion: modelo.sugerido,
          monedaReposicion: modelo.monedaSugerida ?? 'PEN',
        });
        guardados++;
      } catch {
        fallidos.push(modelo.nombre);
      }
    }
    try {
      this.datos.set(await this.http.get<ResumenCalidad>('/api/inventario/calidad-datos'));
    } catch (error) {
      avisos.error(error);
    }
    this.usandoSugeridos.set(false);
    if (guardados) {
      avisos.exito(`${guardados} ${guardados === 1 ? 'precio guardado' : 'precios guardados'}.`);
    }
    if (fallidos.length) {
      avisos.error(`No se pudo guardar: ${fallidos.join(', ')}.`);
    }
  }

  async guardarPrecio(): Promise<void> {
    const modelo = this.actualizandoPrecio();
    if (!modelo) {
      return;
    }
    await this.corregir(async () => {
      await this.http.patch(`/api/inventario/modelos/${modelo.modeloId}/precio`, {
        precioReposicion: this.nuevoPrecio(),
        monedaReposicion: this.nuevaMoneda(),
      });
      this.actualizandoPrecio.set(null);
      avisos.exito(`Precio de ${modelo.nombre} actualizado.`);
    });
  }

  /** El precio sigue vigente: cuenta como revisado hoy */
  async confirmarPrecio(modelo: PrecioPorRevisar): Promise<void> {
    await this.corregir(async () => {
      await this.http.patch(`/api/inventario/modelos/${modelo.modeloId}/precio-vigente`, {});
      avisos.exito(`Precio de ${modelo.nombre} confirmado.`);
    });
    const error = this.errorCorreccion();
    if (error) {
      avisos.error(error);
    }
  }

  async abrirAcceso(etiqueta: string): Promise<void> {
    this.errorCorreccion.set(null);
    if (this.herramientas().length === 0) {
      try {
        const { nombres } = await this.http.get<{ nombres: Record<string, string> }>(
          '/api/inventario/equipos/herramientas-remotas',
        );
        this.herramientas.set(
          Object.entries(nombres).map(([clave, nombre]) => ({ clave, nombre })),
        );
      } catch (error) {
        avisos.error(error);
        return;
      }
    }
    this.filasAcceso.set([]);
    this.agregarFilaAcceso();
    this.agregandoAcceso.set(etiqueta);
  }

  /** Otra fila, con el primer programa que aún no se eligió */
  agregarFilaAcceso(): void {
    const usados = new Set(this.filasAcceso().map((f) => f.herramienta));
    const libre = this.herramientas().find((h) => !usados.has(h.clave));
    if (libre) {
      this.filasAcceso.update((filas) => [...filas, { herramienta: libre.clave, codigo: '' }]);
    }
  }

  quitarFilaAcceso(indice: number): void {
    this.filasAcceso.update((filas) => filas.filter((_, i) => i !== indice));
  }

  cambiarFilaAcceso(
    indice: number,
    cambio: Partial<{ herramienta: string; codigo: string }>,
  ): void {
    this.filasAcceso.update((filas) =>
      filas.map((f, i) => (i === indice ? { ...f, ...cambio } : f)),
    );
  }

  /** En cada fila se ofrecen su programa y los que no usan las otras */
  programasDeFila(indice: number): { clave: string; nombre: string }[] {
    const usadosPorOtras = new Set(
      this.filasAcceso()
        .filter((_, i) => i !== indice)
        .map((f) => f.herramienta),
    );
    return this.herramientas().filter((h) => !usadosPorOtras.has(h.clave));
  }

  async guardarAcceso(): Promise<void> {
    const etiqueta = this.agregandoAcceso();
    if (!etiqueta) {
      return;
    }
    await this.corregir(async () => {
      await this.http.patch(
        `/api/inventario/equipos/${encodeURIComponent(etiqueta)}/accesos-remotos`,
        {
          accesosRemotos: this.filasAcceso(),
        },
      );
      this.agregandoAcceso.set(null);
      avisos.exito(`Acceso remoto de ${etiqueta} guardado.`);
    });
  }

  /** Guarda, recarga el resumen y, si falla, deja el error en el modal */
  private async corregir(guardar: () => Promise<void>): Promise<void> {
    this.corrigiendo.set(true);
    this.errorCorreccion.set(null);
    try {
      await guardar();
      this.datos.set(await this.http.get<ResumenCalidad>('/api/inventario/calidad-datos'));
    } catch (error) {
      const problema = ErrorApi.desde(error);
      this.errorCorreccion.set(Object.values(problema.errores)[0] ?? problema.message);
    } finally {
      this.corrigiendo.set(false);
    }
  }

  /** Las notas marcadas */
  readonly notasElegidas = computed(() =>
    (this.sugerencias()?.sugerencias ?? []).filter((s) =>
      this.elegidasUbicacion().has(this.claveSugerencia(s)),
    ),
  );
  /** La sede de las notas marcadas (null si no hay o son de varias: la ubicación es de una sola sede) */
  readonly sedeElegida = computed(() => {
    const sedes = new Set(this.notasElegidas().map((s) => s.sedeId));
    const nota = this.notasElegidas()[0];
    return sedes.size === 1 ? { id: nota.sedeId, nombre: nota.sede } : null;
  });
  readonly equiposElegidos = computed(() =>
    this.notasElegidas().reduce((total, s) => total + s.equipos, 0),
  );

  /** El modal: las ubicaciones de la sede (null mientras está cerrado) */
  readonly ubicacionesDeSede = signal<UbicacionDeSede[] | null>(null);
  readonly ubicacionElegida = signal<number | null>(null);
  readonly nuevaUbicacion = signal('');
  readonly errorUbicacion = signal<string | null>(null);
  readonly creandoUbicacion = signal(false);

  async abrirUbicar(): Promise<void> {
    const sede = this.sedeElegida();
    if (!sede) {
      return;
    }
    this.ubicacionElegida.set(null);
    this.nuevaUbicacion.set('');
    this.errorUbicacion.set(null);
    try {
      this.ubicacionesDeSede.set(
        await this.http.get<UbicacionDeSede[]>(`/api/inventario/ubicaciones?sedeId=${sede.id}`),
      );
    } catch (error) {
      avisos.error(error);
    }
  }

  /** Crea la ubicación en la sede y la deja elegida */
  async crearUbicacion(): Promise<void> {
    const sede = this.sedeElegida();
    const nombre = this.nuevaUbicacion().trim();
    if (!sede || !nombre) {
      return;
    }
    this.creandoUbicacion.set(true);
    this.errorUbicacion.set(null);
    try {
      const { id } = await this.http.post<{ id: number }>('/api/inventario/ubicaciones', {
        sedeId: sede.id,
        nombre,
      });
      this.ubicacionesDeSede.set(
        await this.http.get<UbicacionDeSede[]>(`/api/inventario/ubicaciones?sedeId=${sede.id}`),
      );
      this.ubicacionElegida.set(id);
      this.nuevaUbicacion.set('');
    } catch (error) {
      this.errorUbicacion.set(ErrorApi.desde(error).message);
    } finally {
      this.creandoUbicacion.set(false);
    }
  }

  async ubicarDesdeNotas(): Promise<void> {
    const elegidas = this.notasElegidas();
    const ubicacionId = this.ubicacionElegida();
    if (elegidas.length === 0 || ubicacionId === null) {
      return;
    }
    this.ubicando.set(true);
    try {
      const { mensaje } = await this.http.post<{ ubicados: number; mensaje: string }>(
        '/api/inventario/ubicaciones/desde-notas',
        {
          elegidas,
          ubicacionId,
        },
      );
      avisos.exito(mensaje);
      this.ubicacionesDeSede.set(null);
      await this.cargarSugerencias();
    } catch (error) {
      avisos.error(error);
    } finally {
      this.ubicando.set(false);
    }
  }

  // ── Unir de una vez los duplicados evidentes (sin usuario y con el mismo nombre que la única con usuario)

  /** Los pares duplicada → correcta (null: la ventana está cerrada) */
  readonly evidentes = signal<ParEvidente[] | null>(null);
  readonly cargandoEvidentes = signal(false);
  readonly elegidosEvidentes = signal<ReadonlySet<number>>(new Set());
  readonly uniendoEvidentes = signal(false);

  async abrirEvidentes(): Promise<void> {
    this.cargandoEvidentes.set(true);
    try {
      const pares = await this.http.get<ParEvidente[]>(
        '/api/organizacion/personas/duplicados-evidentes',
      );
      this.elegidosEvidentes.set(new Set(pares.map((p) => p.duplicada.id)));
      this.evidentes.set(pares);
    } catch (error) {
      avisos.error(error);
    } finally {
      this.cargandoEvidentes.set(false);
    }
  }

  alternarEvidente(id: number): void {
    this.elegidosEvidentes.update((elegidos) => {
      const nuevos = new Set(elegidos);
      nuevos.has(id) ? nuevos.delete(id) : nuevos.add(id);
      return nuevos;
    });
  }

  cerrarEvidentes(): void {
    if (!this.uniendoEvidentes()) {
      this.evidentes.set(null);
    }
  }

  async unirEvidentes(): Promise<void> {
    const duplicadas = [...this.elegidosEvidentes()];
    if (duplicadas.length === 0) {
      return;
    }
    this.uniendoEvidentes.set(true);
    try {
      const { mensaje } = await this.http.post<{ unidas: number; mensaje: string }>(
        '/api/organizacion/personas/unir-evidentes',
        { duplicadas },
      );
      avisos.exito(mensaje);
      this.evidentes.set(null);
      this.datos.set(await this.http.get<ResumenCalidad>('/api/inventario/calidad-datos'));
    } catch (error) {
      avisos.error(error);
    } finally {
      this.uniendoEvidentes.set(false);
    }
  }

  // ── Selección para generar en bloque

  readonly seleccionadas = signal<ReadonlySet<number>>(new Set());
  /** Las de la página que se pueden enviar a firmar (no tienen una por firmar) */
  readonly seleccionablesDePagina = computed(() =>
    this.sinActa
      .filas()
      .filter((fila) => fila.acta !== 'PENDIENTE')
      .map((fila) => fila.id),
  );
  readonly paginaSeleccionada = computed(() => {
    const ids = this.seleccionablesDePagina();
    return ids.length > 0 && ids.every((id) => this.seleccionadas().has(id));
  });

  alternarFila(id: number): void {
    this.seleccionadas.update((actual) => {
      const nuevo = new Set(actual);
      if (nuevo.has(id)) {
        nuevo.delete(id);
      } else {
        nuevo.add(id);
      }
      return nuevo;
    });
  }

  alternarPagina(): void {
    const ids = this.seleccionablesDePagina();
    const marcar = !this.paginaSeleccionada();
    this.seleccionadas.update((actual) => {
      const nuevo = new Set(actual);
      ids.forEach((id) => (marcar ? nuevo.add(id) : nuevo.delete(id)));
      return nuevo;
    });
  }

  // ── Ingresos que no necesitan equipo (operarios…)

  /** La fila donde se escribe el motivo */
  readonly marcandoSinEquipo = signal<number | null>(null);
  readonly motivoSinEquipo = signal('');
  readonly guardandoSinEquipo = signal(false);
  /** null mientras no se abre la lista */
  readonly noRequierenEquipo = signal<NoRequiereEquipo[] | null>(null);

  empezarSinEquipo(personaId: number): void {
    this.motivoSinEquipo.set('');
    this.marcandoSinEquipo.set(personaId);
  }

  async guardarSinEquipo(personaId: number): Promise<void> {
    this.guardandoSinEquipo.set(true);
    try {
      await this.http.put(`${API_SIN_EQUIPO}/${personaId}`, { motivo: this.motivoSinEquipo() });
      this.marcandoSinEquipo.set(null);
      await this.recargarSinEquipo();
      avisos.exito('Listo: ya no sale como ingreso sin equipo.');
    } catch (error) {
      avisos.error(error);
    } finally {
      this.guardandoSinEquipo.set(false);
    }
  }

  async quitarSinEquipo(persona: NoRequiereEquipo): Promise<void> {
    try {
      await this.http.delete(`${API_SIN_EQUIPO}/${persona.personaId}`);
      await this.recargarSinEquipo();
      avisos.exito(`${persona.nombre} vuelve a contarse como que necesita equipo.`);
    } catch (error) {
      avisos.error(error);
    }
  }

  async alternarNoRequierenEquipo(): Promise<void> {
    if (this.noRequierenEquipo()) {
      this.noRequierenEquipo.set(null);
      return;
    }
    try {
      this.noRequierenEquipo.set(await this.http.get<NoRequiereEquipo[]>(API_SIN_EQUIPO));
    } catch (error) {
      avisos.error(error);
    }
  }

  /** Vuelve a leer el resumen (y la lista de marcados, si está abierta) */
  private async recargarSinEquipo(): Promise<void> {
    this.datos.set(await this.http.get<ResumenCalidad>('/api/inventario/calidad-datos'));
    if (this.noRequierenEquipo()) {
      this.noRequierenEquipo.set(await this.http.get<NoRequiereEquipo[]>(API_SIN_EQUIPO));
    }
  }

  // ── Diálogos

  readonly dialogo = signal<Dialogo | null>(null);
  readonly fila = signal<SinActaFirmada | null>(null);
  readonly guardando = signal(false);
  readonly errores = signal<Record<string, string>>({});
  readonly resultadoBloque = signal<ResultadoBloque | null>(null);

  tipo = 'ASIGNACION_DIRECTA';
  precio: number | null = null;
  moneda: Moneda = 'PEN';
  fechaFirma = hoyLocal();
  archivo: File | null = null;
  precioBloque: 'MODELO' | 'COMPRA' | 'FIJO' = 'MODELO';
  /** De dónde salió el precio propuesto en el diálogo (para decirlo debajo) */
  origenPrecio: OrigenPrecio = null;

  abrir(dialogo: Dialogo, fila: SinActaFirmada | null = null): void {
    const propuesta = fila
      ? propuestaDeActa(fila)
      : { tipo: 'ASIGNACION_DIRECTA', precio: null, moneda: 'PEN' as Moneda, origen: null };
    this.tipo = propuesta.tipo;
    this.precio = propuesta.precio;
    this.moneda = propuesta.moneda;
    this.origenPrecio = propuesta.origen;
    this.fechaFirma = hoyLocal();
    this.archivo = null;
    this.precioBloque = 'MODELO';
    this.errores.set({});
    this.resultadoBloque.set(null);
    this.fila.set(fila);
    this.dialogo.set(dialogo);
  }

  cerrar(): void {
    if (!this.guardando()) {
      this.dialogo.set(null);
    }
  }

  leerPrecio(valor: string): void {
    this.precio = valor.trim() === '' ? null : Number(valor);
  }

  elegirArchivo(entrada: HTMLInputElement): void {
    this.archivo = entrada.files?.[0] ?? null;
  }

  /** Al generar sin precio en la asignación: el del modelo o el de compra, y de dónde salió */
  readonly propuestaParaGenerar = computed<PropuestaDePrecio | null>(() => {
    const fila = this.fila();
    if (!fila) {
      return null;
    }
    const propuesta = propuestaDeActa(fila);
    const textos: Record<string, string | null> = {
      ASIGNACION: null,
      MODELO: 'Precio de reposición del modelo del equipo.',
      COMPRA:
        'El modelo no tiene precio de reposición: se propone el de compra. Ponlo en Modelos para que se use en las próximas.',
    };

    return {
      precio: propuesta.precio,
      moneda: propuesta.moneda,
      texto: propuesta.origen
        ? textos[propuesta.origen]
        : 'Ni el modelo ni la compra del equipo tienen precio: escríbelo.',
    };
  });

  /** El acta se generó desde el editor: se refresca la tabla */
  async alGenerar(): Promise<void> {
    this.dialogo.set(null);
    await this.refrescar();
  }

  async subir(): Promise<void> {
    const fila = this.fila()!;
    if (!this.archivo) {
      this.errores.set({ archivo: 'Elige el PDF del acta firmada.' });
      return;
    }
    const datos = new FormData();
    datos.append('archivo', this.archivo);
    datos.append('fechaFirma', this.fechaFirma);
    datos.append('tipoAsignacion', this.tipo);
    datos.append('monedaReposicion', this.moneda);
    if (this.precio !== null) {
      datos.append('precioReposicion', String(this.precio));
    }
    await this.enviar(async () => {
      const acta = await this.http.post<ActaGenerada>(
        `${API_SIN_ACTA}/${fila.id}/acta-firmada`,
        datos,
      );
      avisos.exito(`Acta ${acta.codigo} registrada como firmada en papel.`);
      this.dialogo.set(null);
    });
  }

  async generarEnBloque(): Promise<void> {
    await this.enviar(async () => {
      const resultado = await this.http.post<ResultadoBloque>(`${API_SIN_ACTA}/generar-actas`, {
        asignacionIds: [...this.seleccionadas()],
        tipoAsignacion: this.tipo,
        precio: this.precioBloque,
        monto: this.precioBloque === 'FIJO' ? this.precio : null,
        moneda: this.moneda,
      });
      this.seleccionadas.set(new Set());
      // El diálogo queda abierto con el resumen (y las omitidas, con su motivo)
      this.resultadoBloque.set(resultado);
    });
  }

  /** Envía un diálogo: los errores 422 quedan en el formulario; el resto, en un aviso. Luego refresca la tabla y el contador. */
  private async enviar(accion: () => Promise<void>): Promise<void> {
    this.guardando.set(true);
    this.errores.set({});
    try {
      await accion();
      await this.refrescar();
    } catch (error) {
      const errorApi = ErrorApi.desde(error);
      if (errorApi.estado === 422) {
        this.errores.set(errorApi.errores);
      } else {
        avisos.error(errorApi);
      }
    } finally {
      this.guardando.set(false);
    }
  }

  private async refrescar(): Promise<void> {
    try {
      this.datos.set(await this.http.get<ResumenCalidad>('/api/inventario/calidad-datos'));
      await this.sinActa.refrescar();
    } catch (error) {
      avisos.error(error);
    }
  }

  /** Búsqueda (en pantalla) de las devoluciones por avería sin informe técnico, por etiqueta o persona */
  readonly buscarSinInforme = signal('');
  readonly sinInformeFiltradas = computed(() => {
    const texto = this.buscarSinInforme().trim().toLocaleLowerCase('es');
    const lista = this.datos()?.devolucionesSinInforme ?? [];

    return texto
      ? lista.filter((a) =>
          `${a.etiqueta} ${a.persona ?? ''}`.toLocaleLowerCase('es').includes(texto),
        )
      : lista;
  });

  /** ?seccion=precios desde un aviso: entra en esa sección */
  readonly seccion = input<string>();
  /** La sección que se eligió en las tarjetas (null: aún no se eligió) */
  readonly seccionElegida = signal<string | null>(null);
  /** La que se ve: la elegida, la del enlace o, al entrar, la primera que tiene algo por corregir */
  readonly seccionVista = computed(
    () =>
      this.seccionElegida() ??
      this.resumen().find((t) => t.id === this.seccion())?.id ??
      this.resumen().find((t) => t.total > 0)?.id ??
      'macs',
  );

  /** Las tarjetas son pestañas: se ve una sección a la vez */
  irA(id: string): void {
    this.seccionElegida.set(id);
  }
}
