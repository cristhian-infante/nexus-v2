import { EscanerQr } from '../../compartido/escaner-qr';
import { DatePipe, KeyValuePipe } from '@angular/common';
import {
  Component,
  OnDestroy,
  OnInit,
  computed,
  inject,
  input,
  output,
  signal,
} from '@angular/core';
import { FormsModule } from '@angular/forms';
import { Router, RouterLink } from '@angular/router';
import { Ver } from '../../compartido/vista-rapida/ver.directive';
import { HlmButtonImports } from '@spartan-ng/helm/button';
import { HlmDialogImports } from '@spartan-ng/helm/dialog';
import { HlmInputImports } from '@spartan-ng/helm/input';
import { HlmLabelImports } from '@spartan-ng/helm/label';
import { HlmTextareaImports } from '@spartan-ng/helm/textarea';
import { BuscarPersona, PersonaEncontrada } from '../../compartido/buscar-persona';
import { FotoElegida, FotosConCategoria, agregarFotos } from '../../compartido/fotos-con-categoria';
import {
  Borrador,
  borrarBorrador,
  claveDeBorrador,
  guardarBorrador,
  leerBorrador,
} from '../../compartido/borrador';
import { PasosFormulario } from '../../compartido/pasos-formulario';
import { ApiService, ErrorApi } from '../../nucleo/api.service';
import { avisos } from '../../nucleo/avisos';
import { SesionService } from '../../nucleo/sesion.service';
import { navegacion } from '../../nucleo/conservar-listados';
import {
  CONDICIONES_EQUIPO,
  Checklist,
  EquipoAsignable,
  PrecioDelModelo,
  esPrecioDelModelo,
  precioAlElegirEquipo,
  TIPOS_ASIGNACION,
  ahoraLocal,
  parteJson,
} from './asignaciones.modelo';
import { ClaveChecklist, ETIQUETAS_CHECKLIST, clavesDe } from '../../actas/actas.modelo';
import { SelectorBuscable } from '../../compartido/selector-buscable';
import { ElegirLineas } from '../lineas/elegir-lineas';
import { LineaElegida } from '../lineas/lineas.modelo';

interface AsignacionActiva {
  id: number;
  equipoEtiqueta: string;
  equipoNombre: string;
  fechaAsignacion: string;
}

/** Lo que se guarda en el borrador: todo lo escrito menos las fotos */
interface DatosBorrador {
  paso: number;
  equipoId: number | null;
  persona: PersonaEncontrada | null;
  lineas: LineaElegida[];
  condicion: 'NUEVO' | 'USADO';
  checklist: Checklist;
  fechaAsignacion: string;
  fechaDevolucionEstimada: string;
  tipoAsignacion: string;
  nombrePc: string;
  nombreUsuarioPc: string;
  precioReposicion: number | null;
  monedaReposicion: string;
  observaciones: string;
  accesorios: string;
}

/** Los campos del paso 1: un error del servidor en uno de ellos lleva de vuelta a ese paso */
const CAMPOS_DEL_PASO_1 = ['equipoId', 'personaId'];

interface Resultado {
  asignacionId: number;
  actaId: number;
  codigoActa: string;
  solicitudVinculada: string | null;
}

/**
 * Asignar un equipo a una persona (create y AsignarEquipoDialog de v1), en tres pasos: equipo y persona, datos de la
 * entrega y revisar. Crea la asignación y el acta de entrega; si la persona ya tiene un equipo del mismo tipo, pide
 * confirmar. Lo escrito (menos las fotos) queda como borrador en el dispositivo hasta asignar.
 */
@Component({
  selector: 'nx-asignar',
  imports: [
    SelectorBuscable,
    KeyValuePipe,
    DatePipe,
    PasosFormulario,
    FormsModule,
    RouterLink,
    Ver,
    HlmButtonImports,
    HlmDialogImports,
    HlmInputImports,
    HlmLabelImports,
    HlmTextareaImports,
    BuscarPersona,
    FotosConCategoria,
    EscanerQr,
    ElegirLineas,
  ],
  templateUrl: './asignar.html',
})
export class Asignar implements OnInit, OnDestroy {
  /** ?equipo=OSFLAP0001 desde la ficha del equipo */
  readonly equipo = input<string>();
  /** ?solicitud=12 desde una solicitud de equipos: la persona ya puesta y la asignación vinculada a ella */
  readonly solicitud = input<string>();
  /**
   * ?persona=44556677&personaId=8&tipo=CAMBIO_EQUIPO desde un reemplazo por garantía: el equipo nuevo va a la
   * persona que tenía el anterior (se busca por su documento o nombre y se elige la de ese id)
   */
  readonly personaPedida = input<string | undefined>(undefined, { alias: 'persona' });
  readonly personaId = input<string>();
  readonly tipo = input<string>();
  /**
   * Dentro de un modal (desde la lista o la ficha de Equipos): sin encabezado ni borrador, y al terminar o cancelar
   * avisa a quien lo abrió en vez de cambiar de pantalla.
   */
  readonly enModal = input(false);
  /** Se asignó (en modal): el id de la asignación */
  readonly asignado = output<number>();
  /** Se canceló (en modal) */
  readonly cancelado = output<void>();
  /** La solicitud de la que se viene (código y lo que pide) */
  readonly desdeSolicitud = signal<{
    id: number;
    codigo: string;
    resumen: string;
    personaNombre: string;
  } | null>(null);

  private readonly http = inject(ApiService);
  private readonly router = inject(Router);
  /**
   * Si se llegó desde Equipos (la lista o la ficha del equipo), al terminar o cancelar se vuelve ahí, no a
   * Asignaciones: se queda donde estaba trabajando.
   */
  protected readonly volverA = navegacion.desde.startsWith('/inventario/equipos')
    ? navegacion.desde
    : null;
  protected readonly volverATexto =
    this.volverA?.split(/[?#]/)[0] === '/inventario/equipos' ? 'Equipos' : 'Equipo';

  irAVolver(): void {
    if (this.volverA) {
      this.router.navigateByUrl(this.volverA);
    }
  }
  private readonly sesion = inject(SesionService);

  // ── Pasos y borrador
  protected readonly nombresPasos = [
    'Equipo y persona',
    'Datos de la entrega',
    'Revisar y asignar',
  ];
  readonly paso = signal(1);
  readonly borradorPendiente = signal<Borrador<DatosBorrador> | null>(null);
  readonly guardadoEn = signal<Date | null>(null);
  private asignada = false;
  private espera?: ReturnType<typeof setTimeout>;
  private readonly clave = claveDeBorrador('asignacion', this.sesion.usuario()?.id);

  protected readonly tipos = TIPOS_ASIGNACION;

  readonly equipos = signal<EquipoAsignable[]>([]);
  readonly equipoId = signal<number | null>(null);
  readonly persona = signal<PersonaEncontrada | null>(null);
  readonly fotos = signal<FotoElegida[]>([]);
  /** Las líneas que van con un celular, tablet o módem */
  readonly lineas = signal<LineaElegida[]>([]);
  /** Nuevo o usado: se sugiere según si el equipo ya se asignó antes */
  readonly condicion = signal<'NUEVO' | 'USADO'>('USADO');
  protected readonly condiciones = CONDICIONES_EQUIPO;
  protected readonly clavesCondicion = ['NUEVO', 'USADO'] as const;
  readonly checklist = signal<Checklist>({});
  fechaAsignacion = ahoraLocal();
  fechaDevolucionEstimada = '';
  tipoAsignacion = 'ASIGNACION_DIRECTA';
  nombrePc = '';
  nombreUsuarioPc = '';
  precioReposicion: number | null = null;
  monedaReposicion = 'PEN';
  /** El precio que se propuso desde el modelo del equipo: si no se cambió, al elegir otro equipo se reemplaza */
  readonly precioPropuesto = signal<PrecioDelModelo | null>(null);
  observaciones = '';
  /** Lo que se entrega con el equipo (cargador, funda, mouse...): sale en el acta */
  accesorios = '';
  filtroEquipo = '';

  readonly errores = signal<Record<string, string>>({});
  readonly guardando = signal(false);
  readonly activa = signal<AsignacionActiva | null>(null);
  readonly escaneando = signal(false);

  /** El QR trae la etiqueta: si el equipo se puede asignar, queda elegido (como v1) */
  elegirEscaneado(etiqueta: string): void {
    const equipo = this.equipos().find((e) => e.etiqueta === etiqueta);
    if (equipo) {
      this.elegirEquipo(equipo.id);
      avisos.exito(`Equipo ${equipo.etiqueta} encontrado.`);
    } else {
      avisos.error(`El equipo ${etiqueta} no existe o no se puede asignar.`);
    }
  }

  readonly elegido = computed(() => this.equipos().find((e) => e.id === this.equipoId()) ?? null);
  /** Nombre y usuario del PC y el checklist de configuración: solo en los equipos de cómputo */
  readonly esComputo = computed(() => (this.elegido()?.categoria ?? 'COMPUTO') === 'COMPUTO');
  /** Los ítems de la hoja que admite el tipo del equipo (cómputo 17, móvil 7, los demás ninguno) */
  readonly items = computed(() =>
    clavesDe(this.elegido()?.checklistSugerido).map((clave) => ({
      clave,
      nombre: ETIQUETAS_CHECKLIST[clave],
    })),
  );
  readonly todosMarcados = computed(() =>
    this.items().every((item) => this.checklist()[item.clave]),
  );

  async ngOnInit(): Promise<void> {
    if (this.solicitud()) {
      await this.cargarSolicitud(this.solicitud()!);
    } else if (this.personaPedida() && this.personaId()) {
      await this.cargarPersona(this.personaPedida()!, Number(this.personaId()));
    }
    try {
      this.equipos.set(
        await this.http.get<EquipoAsignable[]>('/api/inventario/asignaciones/equipos-asignables'),
      );
      const desdeFicha = this.equipos().find((e) => e.etiqueta === this.equipo());
      if (desdeFicha) {
        this.elegirEquipo(desdeFicha.id);
      }
      if (this.tipo() === 'CAMBIO_EQUIPO') {
        this.tipoAsignacion = 'CAMBIO_EQUIPO';
      }
      // Desde una solicitud o un reemplazo se llega con todo puesto: el borrador es para la asignación que se arma a mano
      if (!this.desdeSolicitud() && !this.personaId() && !this.enModal()) {
        this.borradorPendiente.set(leerBorrador<DatosBorrador>(this.clave));
      }
    } catch (error) {
      avisos.error(error);
    }
  }

  /** Deja elegida a la persona que tenía el equipo reemplazado por garantía (si no aparece, se busca a mano) */
  private async cargarPersona(texto: string, id: number): Promise<void> {
    try {
      const encontradas = await this.http.get<PersonaEncontrada[]>(
        '/api/organizacion/personas/buscar',
        { texto },
      );
      this.persona.set(encontradas.find((p) => p.id === id) ?? null);
    } catch (error) {
      avisos.error(error);
    }
  }

  /** Trae la solicitud y deja elegida a su persona (si tiene ficha); si no, se busca a mano */
  private async cargarSolicitud(id: string): Promise<void> {
    try {
      const s = await this.http.get<{
        id: number;
        codigo: string;
        resumen: string;
        personaNombre: string;
        personaId: number | null;
        documento: string | null;
      }>(`/api/soporte/solicitudes/${encodeURIComponent(id)}`);
      this.desdeSolicitud.set({
        id: s.id,
        codigo: s.codigo,
        resumen: s.resumen,
        personaNombre: s.personaNombre,
      });
      if (s.personaId !== null) {
        const encontradas = await this.http.get<PersonaEncontrada[]>(
          '/api/organizacion/personas/buscar',
          { texto: s.documento || s.personaNombre },
        );
        this.persona.set(encontradas.find((p) => p.id === s.personaId) ?? null);
      }
    } catch (error) {
      avisos.error(error);
    }
  }

  ngOnDestroy(): void {
    clearTimeout(this.espera);
    this.guardarBorradorAhora();
  }

  // ── Pasos

  /** "Siguiente" (o "Asignar equipo" en el último paso): revisa lo obligatorio del paso antes de seguir */
  async avanzar(): Promise<void> {
    if (this.paso() === 3) {
      await this.guardar();
      return;
    }
    const errores: Record<string, string> = {};
    if (this.paso() === 1) {
      if (!this.equipoId()) {
        errores['equipoId'] = 'Elige el equipo.';
      }
      if (!this.persona()) {
        errores['personaId'] = 'Elige a la persona.';
      }
    } else if (!this.fechaAsignacion) {
      errores['fechaAsignacion'] = 'La fecha de asignación es obligatoria.';
    }
    this.errores.set(errores);
    if (Object.keys(errores).length === 0) {
      this.irAPaso(this.paso() + 1);
    }
  }

  irAPaso(paso: number): void {
    this.paso.set(Math.min(3, Math.max(1, paso)));
    this.guardarBorradorAhora();
    window.scrollTo({ top: 0, behavior: 'smooth' });
  }

  // ── Borrador

  guardarLuego(): void {
    clearTimeout(this.espera);
    this.espera = setTimeout(() => this.guardarBorradorAhora(), 800);
  }

  continuarBorrador(): void {
    const b = this.borradorPendiente()?.datos;
    if (!b) {
      return;
    }
    // El equipo solo si sigue disponible para asignar
    const equipo = this.equipos().find((e) => e.id === b.equipoId);
    if (equipo) {
      this.elegirEquipo(equipo.id);
    }
    this.persona.set(b.persona);
    this.lineas.set(b.lineas ?? []);
    this.condicion.set(b.condicion);
    this.checklist.set(b.checklist);
    this.fechaAsignacion = b.fechaAsignacion;
    this.fechaDevolucionEstimada = b.fechaDevolucionEstimada;
    this.tipoAsignacion = b.tipoAsignacion;
    this.nombrePc = b.nombrePc;
    this.nombreUsuarioPc = b.nombreUsuarioPc;
    this.precioReposicion = b.precioReposicion;
    this.monedaReposicion = b.monedaReposicion;
    this.observaciones = b.observaciones;
    this.accesorios = b.accesorios;
    this.borradorPendiente.set(null);
    this.paso.set(equipo ? b.paso : 1);
    if (!equipo && b.equipoId) {
      avisos.error('El equipo del borrador ya no se puede asignar: elige otro.');
    }
  }

  descartarBorrador(): void {
    borrarBorrador(this.clave);
    this.borradorPendiente.set(null);
  }

  private guardarBorradorAhora(): void {
    if (this.asignada || this.borradorPendiente() || this.desdeSolicitud() || this.enModal()) {
      return;
    }
    if (!this.equipoId() && !this.persona() && this.paso() === 1) {
      return;
    }
    guardarBorrador<DatosBorrador>(this.clave, {
      paso: this.paso(),
      equipoId: this.equipoId(),
      persona: this.persona(),
      lineas: this.lineas(),
      condicion: this.condicion(),
      checklist: this.checklist(),
      fechaAsignacion: this.fechaAsignacion,
      fechaDevolucionEstimada: this.fechaDevolucionEstimada,
      tipoAsignacion: this.tipoAsignacion,
      nombrePc: this.nombrePc,
      nombreUsuarioPc: this.nombreUsuarioPc,
      precioReposicion: this.precioReposicion,
      monedaReposicion: this.monedaReposicion,
      observaciones: this.observaciones,
      accesorios: this.accesorios,
    });
    this.guardadoEn.set(new Date());
  }

  equiposFiltrados(): EquipoAsignable[] {
    const texto = this.filtroEquipo.trim().toLowerCase();

    return this.equipos()
      .filter((e) => !texto || `${e.etiqueta} ${e.descripcion ?? ''}`.toLowerCase().includes(texto))
      .slice(0, 50);
  }

  elegirEquipo(id: number): void {
    const equipo = this.equipos().find((e) => e.id === id);
    this.equipoId.set(id);
    if (equipo) {
      this.checklist.set({ ...equipo.checklistSugerido });
      this.nombrePc = equipo.nombrePc ?? '';
      this.nombreUsuarioPc = equipo.nombreUsuarioPc ?? '';
      this.condicion.set(equipo.nuevo ? 'NUEVO' : 'USADO');
      this.proponerPrecio(equipo.precioModelo);
      const reserva = equipo.reservadoPara;
      if (reserva && !this.persona()) {
        void this.cargarPersona(reserva.documento || reserva.nombre || '', reserva.personaId);
      }
    }
  }

  /** El precio del modelo, salvo que ya se haya escrito otro a mano */
  private proponerPrecio(precio: PrecioDelModelo | null): void {
    const nuevo = precioAlElegirEquipo(
      { precio: this.precioReposicion, moneda: this.monedaReposicion },
      this.precioPropuesto(),
      precio,
    );
    this.precioPropuesto.set(precio);
    this.precioReposicion = nuevo.precio;
    this.monedaReposicion = nuevo.moneda;
  }

  /** ¿El precio escrito es el que se propuso desde el modelo? */
  esPrecioDelModelo(): boolean {
    return esPrecioDelModelo(
      { precio: this.precioReposicion, moneda: this.monedaReposicion },
      this.precioPropuesto(),
    );
  }

  marcar(clave: ClaveChecklist, valor: boolean): void {
    this.checklist.update((c) => ({ ...c, [clave]: valor }));
  }

  /** Marca o desmarca de una vez todo lo que admite el equipo */
  marcarTodos(): void {
    const valor = !this.todosMarcados();
    this.checklist.set(Object.fromEntries(this.items().map((item) => [item.clave, valor])));
  }

  /** Con fecha estimada de devolución es un préstamo (como v1) */
  cambiarFechaEstimada(valor: string): void {
    this.fechaDevolucionEstimada = valor;
    if (valor && this.tipoAsignacion === 'ASIGNACION_DIRECTA') {
      this.tipoAsignacion = 'PRESTAMO_TEMPORAL';
    }
  }

  error(campo: string): string | undefined {
    return this.errores()[campo];
  }

  async guardar(confirmarDoble = false): Promise<void> {
    this.guardando.set(true);
    this.errores.set({});
    const envio = new FormData();
    envio.append(
      'datos',
      parteJson({
        equipoId: this.equipoId(),
        personaId: this.persona()?.id ?? null,
        fechaAsignacion: this.fechaAsignacion ? `${this.fechaAsignacion}:00` : null,
        fechaDevolucionEstimada: this.fechaDevolucionEstimada || null,
        tipoAsignacion: this.tipoAsignacion,
        nombrePc: this.esComputo() ? this.nombrePc : null,
        nombreUsuarioPc: this.esComputo() ? this.nombreUsuarioPc : null,
        condicionEquipo: this.condicion(),
        accesorios: this.accesorios,
        precioReposicion: this.precioReposicion,
        monedaReposicion: this.monedaReposicion,
        observaciones: this.observaciones,
        checklist: this.items().length ? this.checklist() : null,
        confirmarDobleAsignacion: confirmarDoble,
        solicitudId: this.desdeSolicitud()?.id ?? null,
        // Solo los equipos que llevan chip: una lista vacía es "sin línea" (la que tenía sale del equipo)
        lineas: this.elegido()?.admiteLinea
          ? this.lineas().map((l) => ({
              lineaId: l.opcion.id,
              forzar: l.forzar,
              motivoForzar: l.motivoForzar || null,
            }))
          : null,
      }),
    );
    agregarFotos(envio, this.fotos());

    try {
      const resultado = await this.http.post<Resultado>('/api/inventario/asignaciones', envio);
      this.asignada = true;
      borrarBorrador(this.clave);
      this.activa.set(null);
      avisos.exito(
        `Equipo ${this.elegido()?.etiqueta} asignado. Acta ${resultado.codigoActa} pendiente de firma.` +
          (resultado.solicitudVinculada
            ? ` Vinculada a la solicitud N° ${resultado.solicitudVinculada}.`
            : ''),
      );
      // En un modal se queda en la pantalla que lo abrió; desde una solicitud se vuelve a ella para seguir
      // atendiéndola; desde Equipos, a Equipos
      const solicitud = this.desdeSolicitud();
      if (this.enModal()) {
        this.asignado.emit(resultado.asignacionId);
      } else if (solicitud) {
        this.router.navigate(['/soporte/solicitudes', solicitud.id]);
      } else if (this.volverA) {
        this.router.navigateByUrl(this.volverA);
      } else {
        this.router.navigate(['/inventario/asignaciones', resultado.asignacionId]);
      }
    } catch (error) {
      const errorApi = ErrorApi.desde(error);
      if (errorApi.errores['tieneAsignacionActiva']) {
        // Aviso que se puede saltar: se muestra la asignación vigente y se pide confirmar
        this.activa.set(errorApi.cuerpo['asignacionActiva'] as AsignacionActiva);
      } else if (errorApi.estado === 422) {
        this.errores.set(errorApi.errores);
        // Vuelve al paso donde está lo que hay que corregir
        this.paso.set(
          Object.keys(errorApi.errores).some((c) => CAMPOS_DEL_PASO_1.includes(c)) ? 1 : 2,
        );
        avisos.error(errorApi);
      } else {
        avisos.error(errorApi);
      }
    } finally {
      this.guardando.set(false);
    }
  }
}
