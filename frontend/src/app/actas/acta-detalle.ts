import { DatePipe, NgTemplateOutlet } from '@angular/common';
import {
  Component,
  ElementRef,
  computed,
  effect,
  inject,
  input,
  signal,
  untracked,
  viewChild,
} from '@angular/core';
import { FormsModule } from '@angular/forms';
import { Router, RouterLink } from '@angular/router';
import { NgIcon, provideIcons } from '@ng-icons/core';
import {
  lucideBan,
  lucideUpload,
  lucideRotateCcw,
  lucideBox,
  lucideCheck,
  lucideFileText,
  lucideCircleCheck,
  lucideCircleX,
  lucideClock,
  lucideHeadphones,
  lucideImagePlus,
  lucideKeyboard,
  lucideLaptop,
  lucideMonitor,
  lucideMouse,
  lucidePencil,
  lucidePrinter,
  lucideRefreshCw,
  lucideRouter,
  lucideServer,
  lucideSignature,
  lucideSmartphone,
  lucideTablet,
  lucideTv,
  lucideX,
  lucideEllipsis,
} from '@ng-icons/lucide';
import { HlmButtonImports } from '@spartan-ng/helm/button';
import { HlmDialogImports } from '@spartan-ng/helm/dialog';
import { HlmDropdownMenuImports } from '@spartan-ng/helm/dropdown-menu';
import { HlmInputImports } from '@spartan-ng/helm/input';
import { HlmLabelImports } from '@spartan-ng/helm/label';
import { HlmTextareaImports } from '@spartan-ng/helm/textarea';
import { ApiService, ErrorApi } from '../nucleo/api.service';
import { avisos } from '../nucleo/avisos';
import { CONFIGURACION } from '../nucleo/configuracion';
import { SesionService } from '../nucleo/sesion.service';
import {
  CATEGORIAS_EVIDENCIA,
  CAUSAS_AVERIA,
  Checklist,
  ClaveChecklist,
  DetalleActa,
  ESTADOS_ACTA,
  ESTADOS_FISICOS,
  ETIQUETAS_CHECKLIST,
  clavesDe,
  MOTIVOS_DEVOLUCION,
  TIPOS_ACTA,
  fechaLarga,
  formatoMoneda,
  periodoTexto,
  textoSnapshot,
  unir,
  SeccionTerminos,
} from './actas.modelo';
import { FirmaCanvas } from './firma-canvas';
import { SelectorBuscable } from '../compartido/selector-buscable';
import { iniciales } from '../compartido/iniciales';
import { haceCuanto } from '../diseno/campana';
import { iconoDelTipo } from '../inventario/equipos/equipos.modelo';

/** El botón de firmar cuando el informe técnico de la avería lo detiene */
const TEXTO_FIRMAR_CON_INFORME = {
  FALTA: 'Firmar acta · falta el informe',
  VALIDAR: 'Firmar acta · primero el informe',
  CORREGIR: 'Firmar acta · informe en corrección',
} as const;
import { VisorDocumento } from '../compartido/visor-documento';
import { Ver } from '../compartido/vista-rapida/ver.directive';
import { EditarActa } from './editar-acta';
import {
  InformeGuardado,
  InformeTecnicoDialogo,
  VALIDACIONES_INFORME,
} from '../inventario/asignaciones/informe-tecnico';

/** Así guarda el servidor el motivo cuando TI pide firmar de nuevo */
const PIDIO_FIRMA = 'Se pidió firmar de nuevo: ';
const PAPEL_NO_ACEPTADO = 'No se aceptó el acta en papel: ';

/** Si una pendiente volvió a esperar la firma (y por qué), para la línea de tiempo */
function motivoDeVuelta(motivo: string | null): { etiqueta: string; motivo: string } | null {
  if (motivo?.startsWith(PIDIO_FIRMA)) {
    return { etiqueta: 'Se pidió firmar de nuevo', motivo: motivo.slice(PIDIO_FIRMA.length) };
  }
  if (motivo?.startsWith(PAPEL_NO_ACEPTADO)) {
    return { etiqueta: 'Acta en papel no aceptada', motivo: motivo.slice(PAPEL_NO_ACEPTADO.length) };
  }
  return null;
}

type Dialogo =
  | 'aprobar'
  | 'rechazar'
  | 'regenerar'
  | 'anular'
  | 'sin-firma'
  | 'reabrir'
  | 'pedir-firma'
  | 'papel'
  | 'no-aceptar'
  | 'informe-firmar'
  | 'informe-rechazar'
  | 'sin-informe';

interface Dato {
  etiqueta: string;
  valor: string | null;
  mono?: boolean;
}

interface Hecho {
  etiqueta: string;
  valor: string;
  detalle?: string;
  mono?: boolean;
  aviso?: boolean;
}

interface Paso {
  etiqueta: string;
  fecha: string | null;
  texto?: string | null;
  quien?: string | null;
  hash?: string | null;
  motivo?: string | null;
  estado: 'hecho' | 'actual' | 'rechazado' | 'pendiente';
}

const API = '/api/inventario/actas';

/** Ficha de un acta (como show.tsx de v1): datos, checklist, devolución o venta, firmas y acciones. */
@Component({
  selector: 'nx-acta-detalle',
  imports: [
    VisorDocumento,
    InformeTecnicoDialogo,
    SelectorBuscable,
    EditarActa,
    RouterLink,
    Ver,
    DatePipe,
    NgTemplateOutlet,
    FormsModule,
    NgIcon,
    FirmaCanvas,
    HlmButtonImports,
    HlmDialogImports,
    HlmDropdownMenuImports,
    HlmInputImports,
    HlmLabelImports,
    HlmTextareaImports,
  ],
  providers: [
    provideIcons({
      lucideEllipsis,
      lucideBan,
      lucideUpload,
      lucideRotateCcw,
      lucideBox,
      lucideCheck,
      lucideFileText,
      lucideCircleCheck,
      lucideCircleX,
      lucideClock,
      lucideHeadphones,
      lucideImagePlus,
      lucideKeyboard,
      lucideLaptop,
      lucideMonitor,
      lucideMouse,
      lucidePencil,
      lucidePrinter,
      lucideRefreshCw,
      lucideRouter,
      lucideServer,
      lucideSignature,
      lucideSmartphone,
      lucideTablet,
      lucideTv,
      lucideX,
    }),
  ],
  templateUrl: './acta-detalle.html',
})
export class ActaDetalle {
  /** El documento abierto en el visor (sin abrir otra pestaña) */
  readonly documentoAbierto = signal<{ url: string; titulo?: string } | null>(null);

  /** De la ruta /inventario/actas/:id */
  readonly id = input.required<string>();
  /** ?editar=1 (desde Calidad de datos): abre enseguida el editor si el acta todavía se puede editar */
  readonly abrirEditor = input<string | undefined>(undefined, { alias: 'editar' });
  /** ?subir=1 (desde Mis actas): abre la ventana para subir el acta firmada en papel */
  readonly abrirSubida = input<string | undefined>(undefined, { alias: 'subir' });
  /** El PDF del acta impresa y firmada a mano, y el día que se firmó */
  readonly archivoFirmado = signal<File | null>(null);
  fechaFirmaPapel = new Date().toISOString().slice(0, 10);

  private readonly http = inject(ApiService);
  private readonly sesion = inject(SesionService);
  private readonly router = inject(Router);
  protected readonly apiUrl = inject(CONFIGURACION).apiUrl;

  protected readonly tipos = TIPOS_ACTA;
  protected readonly estados = ESTADOS_ACTA;
  protected readonly etiquetasChecklist = ETIQUETAS_CHECKLIST;
  protected readonly categorias = CATEGORIAS_EVIDENCIA;
  protected readonly causas = CAUSAS_AVERIA;
  protected readonly estadosFisicos = ESTADOS_FISICOS;
  protected readonly listaEstadosFisicos = Object.entries(ESTADOS_FISICOS);
  protected readonly listaMotivos = Object.entries(MOTIVOS_DEVOLUCION);
  protected readonly moneda = formatoMoneda;
  protected readonly periodo = periodoTexto;
  protected readonly fechaLarga = fechaLarga;

  readonly acta = signal<DetalleActa | null>(null);
  readonly error = signal<string | null>(null);

  // Diálogos
  readonly dialogo = signal<Dialogo | null>(null);
  readonly guardando = signal(false);
  readonly errores = signal<Record<string, string>>({});
  readonly firma = signal<string | null>(null);

  // ── Firmar en dos pasos, como al instalar una aplicación: primero se leen y aceptan los términos, luego se firma
  readonly pasoFirma = signal<'terminos' | 'firma'>('terminos');
  readonly terminos = signal<SeccionTerminos[] | null>(null);
  /** Se llegó al final del texto (o cabe entero): recién entonces se puede aceptar */
  readonly terminosLeidos = signal(false);
  readonly aceptaTerminos = signal(false);
  private readonly cajaTerminos = viewChild<ElementRef<HTMLElement>>('cajaTerminos');
  observaciones = '';
  motivo = '';
  readonly checklistEditado = signal<Checklist>({});
  observacionesAdmin = '';
  motivoDevolucion = '';
  estadoFisico = 'BUENO';
  accesorios = '';

  /** El editor de un acta pendiente (datos y fotos, sin generar otra versión) */
  readonly editorAbierto = signal(false);

  readonly ampliada = signal<{ id: number; categoria: string; notas: string | null } | null>(null);

  // ── Permisos y acciones visibles
  readonly puedeFirmar = computed(
    () => this.acta()?.estado === 'PENDIENTE' && this.acta()!.esBeneficiario,
  );

  // ── Informe técnico de la devolución por avería: el usuario lo valida y firma antes que el acta
  /** falta: se devolvió por avería y TI aún no hace el informe (el acta lo espera) */
  readonly informeTecnico = signal<{
    informe: InformeGuardado | null;
    esUsuario: boolean;
    falta: boolean;
    /** TI decidió seguir sin él (se deshace mientras el acta no se firme) */
    sinInforme: boolean;
  } | null>(null);
  protected readonly validacionesInforme = VALIDACIONES_INFORME;
  /**
   * Lo que el acta espera del informe técnico (null: nada): que TI lo haga, que el usuario lo valide o que TI corrija
   * el que rechazó. Mientras tanto no se aprueba por ninguna vía (ni firmada aquí ni subida en papel).
   */
  readonly informeEspera = computed<'FALTA' | 'VALIDAR' | 'CORREGIR' | null>(() => {
    const vista = this.informeTecnico();
    if (vista?.falta) {
      return 'FALTA';
    }
    const validacion = vista?.informe?.validacion;
    return validacion === 'PENDIENTE' ? 'VALIDAR' : validacion === 'RECHAZADO' ? 'CORREGIR' : null;
  });
  /** No firma el acta mientras falta el informe, espera su validación o lo rechazó */
  readonly informeBloquea = computed(() => this.puedeFirmar() && this.informeEspera() !== null);
  /** El botón de firmar dice por qué no se puede (en celular no hay tooltip) */
  readonly textoFirmar = computed(() => {
    const espera = this.informeEspera();
    return espera ? TEXTO_FIRMAR_CON_INFORME[espera] : 'Aprobar y firmar';
  });

  verInformeTecnico(): void {
    this.documentoAbierto.set({
      url: `${API}/${this.acta()!.id}/informe-tecnico/pdf?v=${Date.now()}`,
      titulo: 'Informe técnico',
    });
  }

  async cargarInformeTecnico(id: number): Promise<void> {
    try {
      this.informeTecnico.set(await this.http.get(`${API}/${id}/informe-tecnico`));
    } catch {
      this.informeTecnico.set(null);
    }
  }

  async validarInforme(): Promise<void> {
    if (!this.firma()) {
      return;
    }
    await this.enviar(async () => {
      this.informeTecnico.set(
        await this.http.post(`${API}/${this.acta()!.id}/informe-tecnico/validar`, {
          firma: this.firma(),
        }),
      );
      avisos.exito('Informe técnico firmado. Ya puedes firmar el acta.');
    });
  }

  async rechazarInforme(): Promise<void> {
    await this.enviar(async () => {
      this.informeTecnico.set(
        await this.http.post(`${API}/${this.acta()!.id}/informe-tecnico/rechazar`, {
          motivo: this.motivo.trim(),
        }),
      );
      avisos.exito('Informe técnico rechazado. TI lo corregirá y te llegará de nuevo.');
    });
  }
  readonly puedeRegenerar = computed(() => {
    const acta = this.acta();
    return (
      acta?.estado === 'RECHAZADO' &&
      acta.tipo !== 'VENTA' &&
      this.sesion.puede('inventario.actas.regenerar')
    );
  });
  /** Mientras nadie la firme, TI corrige el acta (datos y fotos) sin generar otra versión */
  readonly puedeEditar = computed(() => {
    const acta = this.acta();
    return (
      acta?.estado === 'PENDIENTE' &&
      acta.tipo !== 'VENTA' &&
      this.sesion.puede('inventario.actas.regenerar')
    );
  });
  /** Una pendiente que nadie va a firmar (la persona se fue, o se generó por error): TI la cierra sin firma */
  readonly puedeCerrarSinFirma = computed(() => this.puedeEditar());
  /** La persona la subió firmada en papel: TI mira el PDF y la acepta o no */
  readonly puedeRevisarPapel = computed(
    () => this.acta()?.estado === 'EN_REVISION' && this.sesion.puede('inventario.actas.regenerar'),
  );
  /** La imprimió y la firmó a mano: la sube la propia persona o TI */
  readonly puedeSubirFirmada = computed(() => {
    const acta = this.acta();
    return (
      acta?.estado === 'PENDIENTE' &&
      acta.tipo !== 'VENTA' &&
      (acta.esBeneficiario || this.sesion.puede('inventario.actas.regenerar')) &&
      this.informeEspera() === null
    );
  });
  /** TI de actas: la que sube en papel queda aprobada directo y puede cambiar el PDF de una ya aprobada */
  readonly esTi = computed(() => this.sesion.puede('inventario.actas.regenerar'));
  /** TI hace o corrige el informe técnico desde el acta (sin ir a la asignación) */
  readonly puedeHacerInforme = computed(() => this.sesion.puede('inventario.asignaciones.devolver'));
  readonly editandoInforme = signal(false);
  /** Las de administración (editar, cerrar, reabrir…) van en "Más acciones": no compiten con firmar o rechazar */
  readonly hayAccionesTi = computed(
    () =>
      (this.puedeCambiarPapel() && this.esTi()) ||
      this.puedeAnularVenta() ||
      this.puedeEditar() ||
      this.puedeReabrir() ||
      this.puedePedirFirma() ||
      this.puedeCerrarSinFirma(),
  );
  /**
   * Se subió el PDF equivocado: mientras está por revisar lo cambia quien la subió o TI; ya aprobada, solo TI (con
   * motivo). Las firmadas en el sistema no se tocan.
   */
  readonly puedeCambiarPapel = computed(() => {
    const acta = this.acta();
    if (!acta?.firmadaEnPapel || acta.tipo === 'VENTA') {
      return false;
    }
    return (
      (acta.estado === 'EN_REVISION' && (acta.esBeneficiario || this.esTi())) ||
      (acta.estado === 'APROBADO' && this.esTi())
    );
  });
  /** El diálogo de subir el acta en papel cambia el PDF que ya tiene */
  readonly cambiandoPapel = computed(() => this.acta()?.estado !== 'PENDIENTE');
  /** Una cerrada sin firma por error se reabre: vuelve a esperar la firma */
  readonly puedeReabrir = computed(
    () => this.acta()?.estado === 'SIN_FIRMA' && this.sesion.puede('inventario.actas.regenerar'),
  );
  /** Firmada en el sistema pero la firma salió mal (vacía, un punto): TI pide que la persona firme de nuevo */
  readonly puedePedirFirma = computed(() => {
    const acta = this.acta();
    return (
      acta?.estado === 'APROBADO' &&
      acta.tipo !== 'VENTA' &&
      !acta.firmadaEnPapel &&
      acta.firmas.length > 0 &&
      this.sesion.puede('inventario.actas.regenerar')
    );
  });
  readonly puedeAnularVenta = computed(() => {
    const acta = this.acta();
    return (
      acta?.tipo === 'VENTA' &&
      acta.estado === 'PENDIENTE' &&
      this.sesion.puede('inventario.equipos.vender')
    );
  });
  readonly puedePdf = computed(() => this.sesion.puede('inventario.actas.descargar-pdf'));
  readonly puedeVerTodas = computed(() => this.sesion.puede('inventario.actas.ver-todas'));

  // ── Datos del snapshot
  readonly equipo = computed<Dato[]>(() => {
    const e = this.acta()?.snapshot?.equipo ?? {};
    const almacenamiento = e['ssd_gb']
      ? `${e['ssd_gb']} GB SSD`
      : e['disco_duro_gb']
        ? unir([`${e['disco_duro_gb']} GB`, e['tipo_disco_duro']])
        : null;
    const datos: Dato[] = [
      { etiqueta: 'Etiqueta', valor: textoSnapshot(e['etiqueta']), mono: true },
      { etiqueta: 'Tipo', valor: textoSnapshot(e['tipo_activo'] ?? e['tipo']) },
      { etiqueta: 'Marca / Modelo', valor: unir([e['fabricante'], e['modelo']]) || null },
      { etiqueta: 'Número de serie', valor: textoSnapshot(e['numero_serie']), mono: true },
      { etiqueta: 'Color', valor: textoSnapshot(e['color']) },
      { etiqueta: 'Sistema operativo', valor: textoSnapshot(e['sistema_operativo']) },
      { etiqueta: 'Antivirus', valor: textoSnapshot(e['antivirus']) },
      { etiqueta: 'Procesador', valor: textoSnapshot(e['cpu']) },
      { etiqueta: 'RAM', valor: e['ram_gb'] ? `${e['ram_gb']} GB` : null },
      { etiqueta: 'Almacenamiento', valor: almacenamiento },
      { etiqueta: 'Nombre del PC', valor: textoSnapshot(e['nombre_pc']) },
    ];

    // Los opcionales solo si tienen valor (como v1)
    return datos.filter((dato, indice) => indice < 5 || dato.valor !== null);
  });

  readonly persona = computed<Dato[]>(() => {
    const snapshot = this.acta()?.snapshot;
    const p = snapshot?.persona ?? {};
    const empresa = snapshot?.empresa;
    const ubicacion = unir([p['ciudad'], p['departamento'], p['pais']], ', ');
    const datos: Dato[] = [
      { etiqueta: 'Nombre completo', valor: unir([p['nombres'], p['apellidos']]) || null },
      { etiqueta: 'Documento', valor: textoSnapshot(p['numero_documento']), mono: true },
      { etiqueta: 'Correo', valor: textoSnapshot(p['correo']) },
      { etiqueta: 'Cargo', valor: textoSnapshot(p['cargo']) },
      { etiqueta: 'Ubicación', valor: ubicacion || null },
      {
        etiqueta: 'Empresa',
        valor: empresa?.razon_social
          ? `${empresa.razon_social}${empresa.ruc ? ' · RUC ' + empresa.ruc : ''}`
          : null,
      },
      { etiqueta: 'Sede', valor: snapshot?.sede?.nombre ?? 'No asignada' },
    ];

    return datos.filter((dato) => dato.etiqueta !== 'Ubicación' || dato.valor !== null);
  });

  /** Franja de datos clave (ActaFactsStrip de v1) */
  readonly hechos = computed<Hecho[]>(() => {
    const acta = this.acta();
    if (!acta) {
      return [];
    }
    const snapshot = acta.snapshot;
    const equipo = snapshot?.equipo ?? {};
    const persona = snapshot?.persona ?? {};
    const hechos: Hecho[] = [
      {
        etiqueta: 'Equipo',
        valor: textoSnapshot(equipo['etiqueta']) ?? '—',
        detalle: unir([equipo['fabricante'], equipo['modelo']]) || 'Sin marca / modelo registrado',
        mono: true,
      },
      {
        etiqueta: 'Beneficiario',
        valor: unir([persona['nombres'], persona['apellidos']]) || '—',
        detalle: textoSnapshot(persona['correo']) ?? undefined,
      },
      {
        etiqueta: 'Empresa',
        valor: snapshot?.empresa?.razon_social ?? '—',
        detalle: snapshot?.empresa?.ruc ? `RUC ${snapshot.empresa.ruc}` : undefined,
      },
    ];

    if (acta.tipo === 'VENTA') {
      const cuotas = acta.cronograma?.length ?? 0;
      hechos.push({
        etiqueta: 'Precio de venta',
        valor: formatoMoneda(acta.precioVenta, acta.monedaVenta ?? 'PEN'),
        detalle:
          acta.snapshot?.venta?.modalidad === 'ABONO'
            ? 'Abono en cuenta'
            : cuotas
              ? `En ${cuotas} ${cuotas === 1 ? 'cuota' : 'cuotas'} por planilla`
              : undefined,
        aviso: true,
      });
    } else if (acta.tipo === 'DEVOLUCION') {
      if (this.cobraReparacion()) {
        hechos.push({
          etiqueta: 'Precio de reparación',
          valor: formatoMoneda(acta.costoReparacion, acta.monedaReparacion ?? 'PEN'),
          detalle: 'Avería por error del usuario · lo asume el colaborador',
          aviso: true,
        });
      } else {
        hechos.push({
          etiqueta: 'Motivo de devolución',
          valor: acta.motivoDevolucion
            ? (MOTIVOS_DEVOLUCION[acta.motivoDevolucion] ?? acta.motivoDevolucion)
            : '—',
          detalle:
            acta.causaAveria === 'FALLA_EQUIPO'
              ? 'Falla del equipo · sin costo para el colaborador'
              : undefined,
        });
      }
    } else if (snapshot?.valor_penalidad) {
      hechos.push({
        etiqueta: 'Penalidad por pérdida/daño',
        valor: formatoMoneda(snapshot.valor_penalidad, snapshot.moneda_penalidad ?? 'PEN'),
        detalle: 'Se cobra al beneficiario',
        aviso: true,
      });
    }

    return hechos;
  });

  // ── Vista: cabecera del equipo y del beneficiario, y los datos que no van en ellas
  protected readonly iniciales = iniciales;

  /** Lo que identifica al equipo (va en su cabecera, con la foto) */
  readonly equipoCabecera = computed(() => {
    const e = this.acta()?.snapshot?.equipo ?? {};
    const tipo = textoSnapshot(e['tipo_activo'] ?? e['tipo']);

    return {
      tipo,
      icono: iconoDelTipo(tipo),
      nombre: unir([e['fabricante'], e['modelo']]) || 'Equipo sin marca ni modelo',
      etiqueta: textoSnapshot(e['etiqueta']),
      serie: textoSnapshot(e['numero_serie']),
    };
  });
  readonly especificaciones = computed(() =>
    this.equipo().filter(
      (dato) => !['Etiqueta', 'Tipo', 'Marca / Modelo', 'Número de serie'].includes(dato.etiqueta),
    ),
  );
  readonly beneficiario = computed(() => {
    const p = this.acta()?.snapshot?.persona ?? {};

    return {
      nombre: unir([p['nombres'], p['apellidos']]) || '—',
      cargo: textoSnapshot(p['cargo']),
    };
  });
  readonly datosBeneficiario = computed(() =>
    this.persona().filter((dato) => !['Nombre completo', 'Cargo'].includes(dato.etiqueta)),
  );

  /** El monto que importa del acta (penalidad, precio de venta o de reparación), si tiene */
  readonly montoClave = computed(() => this.hechos().find((hecho) => hecho.aviso) ?? null);

  /** Franja de estado: qué pasa con el acta y qué toca hacer, según quién la mira */
  readonly estadoActual = computed<{
    tono: 'aviso' | 'info' | 'exito' | 'peligro';
    icono: string;
    titulo: string;
    texto: string;
  } | null>(() => {
    const acta = this.acta();
    if (!acta) {
      return null;
    }
    if (acta.estado === 'APROBADO') {
      return {
        tono: 'exito',
        icono: 'lucideCircleCheck',
        titulo: `Firmada${acta.aprobadoPor ? ' por ' + acta.aprobadoPor : ''}${acta.fechaAprobacion ? ' el ' + fechaLarga(acta.fechaAprobacion) : ''}`,
        texto: acta.firmadaEnPapel
          ? 'Firmada en papel: el PDF escaneado queda como respaldo.'
          : 'Firma digital registrada con la huella del documento para auditoría.',
      };
    }
    if (acta.estado === 'ANULADO') {
      return {
        tono: 'info',
        icono: 'lucideBan',
        titulo: `Anulada${acta.anuladoPor ? ' por ' + acta.anuladoPor : ''}${acta.fechaAnulacion ? ' el ' + fechaLarga(acta.fechaAnulacion) : ''}`,
        texto: `${acta.motivoAnulacion ? 'Motivo: ' + acta.motivoAnulacion + '. ' : ''}Estaba firmada${acta.aprobadoPor ? ' por ' + acta.aprobadoPor : ''}; ya no tiene efecto, pero se conserva con su PDF.`,
      };
    }
    if (acta.estado === 'SIN_FIRMA') {
      return {
        tono: 'info',
        icono: 'lucideBan',
        titulo: `Cerrada sin firma${acta.rechazadoPor ? ' por ' + acta.rechazadoPor : ''}`,
        texto: acta.motivoRechazo ? `Motivo: ${acta.motivoRechazo}` : 'Nadie la va a firmar.',
      };
    }
    if (acta.estado === 'EN_REVISION') {
      return {
        tono: 'info',
        icono: 'lucideFileText',
        titulo: 'Firmada en papel · por revisar',
        texto: acta.esBeneficiario
          ? 'Subiste el acta firmada a mano. TI revisará el PDF; cuando la acepte quedará aprobada.'
          : 'La persona subió el acta firmada a mano. Abre el PDF y revisa que sea esta acta y que esté firmada.',
      };
    }
    if (
      acta.estado === 'PENDIENTE' &&
      acta.motivoRechazo?.startsWith('No se aceptó el acta en papel')
    ) {
      return {
        tono: 'peligro',
        icono: 'lucideCircleX',
        titulo: 'El acta en papel que se subió no se aceptó',
        texto: `${acta.motivoRechazo.replace('No se aceptó el acta en papel: ', 'Motivo: ')}. Vuelve a subirla firmada o fírmala en el sistema.`,
      };
    }
    if (acta.estado === 'PENDIENTE' && acta.motivoRechazo?.startsWith(PIDIO_FIRMA)) {
      const motivo = acta.motivoRechazo.slice(PIDIO_FIRMA.length);
      return {
        tono: 'aviso',
        icono: 'lucideRotateCcw',
        titulo: acta.esBeneficiario
          ? 'TI te pide volver a firmar esta acta'
          : `Se pidió a ${this.beneficiario().nombre} firmar de nuevo`,
        texto: `Motivo: ${motivo}${acta.rechazadoPor ? ' (' + acta.rechazadoPor + ')' : ''}.${acta.esBeneficiario ? ' Revísala y dibuja tu firma completa.' : ''}`,
      };
    }
    if (acta.estado === 'RECHAZADO') {
      return {
        tono: 'peligro',
        icono: 'lucideCircleX',
        titulo: `Rechazada${acta.rechazadoPor ? ' por ' + acta.rechazadoPor : ''}`,
        texto: acta.motivoRechazo
          ? `Motivo: ${acta.motivoRechazo}`
          : 'El beneficiario rechazó el acta.',
      };
    }
    if (acta.esBeneficiario) {
      const monto = this.montoClave();
      return {
        tono: 'aviso',
        icono: 'lucideSignature',
        titulo: 'Esta acta espera tu firma',
        texto:
          'Revisa el equipo y tus datos. Al firmar aceptas los términos del acta' +
          (monto && acta.tipo === 'ENTREGA'
            ? `, incluida la penalidad de ${monto.valor} por pérdida o daño.`
            : '.'),
      };
    }

    return {
      tono: 'info',
      icono: 'lucideClock',
      titulo: `Esperando la firma de ${this.beneficiario().nombre}`,
      texto: `Enviada ${haceCuanto(acta.creadaEn)}${acta.creadaPor ? ' por ' + acta.creadaPor : ''}.`,
    };
  });

  readonly cobraReparacion = computed(() => {
    const acta = this.acta();
    return acta?.causaAveria === 'ERROR_USUARIO' && acta.costoReparacion !== null;
  });

  /** Los ítems que admite el equipo del acta, en el orden de la hoja (un periférico no tiene ninguno) */
  readonly clavesChecklist = computed(() => clavesDe(this.acta()?.checklist));
  readonly checklistCompletos = computed(() => {
    const checklist = this.acta()?.checklist;
    return checklist ? this.clavesChecklist().filter((clave) => checklist[clave]).length : 0;
  });

  /** Venta pagada por abono en cuenta (sin cuotas ni autorización de descuento) */
  readonly esAbono = computed(() => this.acta()?.snapshot?.venta?.modalidad === 'ABONO');
  readonly totalCronograma = computed(() =>
    (this.acta()?.cronograma ?? []).reduce((total, cuota) => total + Number(cuota.monto), 0),
  );

  /** Línea de tiempo (ActaTimeline de v1) */
  readonly pasos = computed<Paso[]>(() => {
    const acta = this.acta();
    if (!acta) {
      return [];
    }
    const pasos: Paso[] = [
      { etiqueta: 'Creada', fecha: acta.creadaEn, quien: acta.creadaPor, estado: 'hecho' },
    ];

    if (acta.estado === 'PENDIENTE') {
      // Volvió a esperar la firma: TI pidió firmar de nuevo o no aceptó el acta en papel (con su motivo)
      const devuelta = motivoDeVuelta(acta.motivoRechazo);
      if (devuelta) {
        pasos.push({
          etiqueta: devuelta.etiqueta,
          fecha: acta.fechaRechazo,
          quien: acta.rechazadoPor,
          motivo: devuelta.motivo,
          estado: 'rechazado',
        });
      }
      pasos.push({
        etiqueta: 'Pendiente de firma',
        fecha: null,
        texto: 'Esperando al beneficiario',
        estado: 'actual',
      });
      pasos.push({ etiqueta: 'Aprobada', fecha: null, estado: 'pendiente' });
    } else if (acta.estado === 'APROBADO') {
      pasos.push({
        etiqueta: 'Aprobada',
        fecha: acta.fechaAprobacion,
        quien: acta.aprobadoPor,
        texto: acta.firmadaEnPapel ? 'Firmada en papel · PDF escaneado' : null,
        hash: acta.hash,
        estado: 'hecho',
      });
    } else if (acta.estado === 'EN_REVISION') {
      pasos.push({
        etiqueta: 'Subida firmada en papel',
        fecha: acta.fechaAprobacion,
        quien: acta.aprobadoPor,
        estado: 'hecho',
      });
      pasos.push({
        etiqueta: 'Revisión de TI',
        fecha: null,
        texto: 'TI revisa el PDF',
        estado: 'actual',
      });
    } else if (acta.estado === 'ANULADO') {
      pasos.push({
        etiqueta: 'Aprobada',
        fecha: acta.fechaAprobacion,
        quien: acta.aprobadoPor,
        hash: acta.hash,
        estado: 'hecho',
      });
      pasos.push({
        etiqueta: 'Anulada',
        fecha: acta.fechaAnulacion ?? null,
        quien: acta.anuladoPor,
        motivo: acta.motivoAnulacion,
        estado: 'rechazado',
      });
    } else if (acta.estado === 'SIN_FIRMA') {
      pasos.push({
        etiqueta: 'Cerrada sin firma',
        fecha: acta.fechaRechazo,
        quien: acta.rechazadoPor,
        motivo: acta.motivoRechazo,
        estado: 'hecho',
      });
    } else {
      pasos.push({
        etiqueta: 'Rechazada',
        fecha: acta.fechaRechazo,
        quien: acta.rechazadoPor,
        motivo: acta.motivoRechazo,
        estado: 'rechazado',
      });
    }

    return pasos;
  });

  constructor() {
    // El componente se reutiliza al ir a otra versión del acta: se recarga cuando cambia el id
    effect(() => {
      const id = this.id();
      untracked(() => this.cargar(id));
    });

    // Si los términos caben sin desplazarse, ya están leídos
    effect(() => {
      const caja = this.cajaTerminos()?.nativeElement;
      if (caja && this.terminos()) {
        setTimeout(() => this.revisarLectura(caja));
      }
    });
  }

  urlFirma(firmaId: number): string {
    // Las imágenes no pasan por ApiService: llevan la base de la API a mano
    return `${this.apiUrl}${API}/${this.acta()!.id}/firmas/${firmaId}/imagen`;
  }

  urlEvidencia(evidenciaId: number): string {
    return `${this.apiUrl}${API}/${this.acta()!.id}/evidencias/${evidenciaId}/imagen`;
  }

  urlPdf(): string {
    return `${this.apiUrl}${API}/${this.acta()!.id}/pdf`;
  }

  accesoriosTexto(accesorios: string[] | null): string {
    return (accesorios ?? []).filter(Boolean).join(', ') || 'Ninguno';
  }

  motivoDevolucionTexto(motivo: string | null): string | null {
    return motivo ? (MOTIVOS_DEVOLUCION[motivo] ?? motivo) : null;
  }

  // ── Diálogos

  abrir(dialogo: Dialogo): void {
    const acta = this.acta()!;
    this.errores.set({});
    this.firma.set(null);
    this.observaciones = '';
    this.motivo = '';

    if (dialogo === 'aprobar') {
      this.pasoFirma.set('terminos');
      this.terminosLeidos.set(false);
      this.aceptaTerminos.set(false);
      if (!this.terminos()) {
        void this.cargarTerminos(acta.id);
      }
    }

    if (dialogo === 'regenerar') {
      const checklist = acta.checklist ?? {};
      this.checklistEditado.set(
        Object.fromEntries(clavesDe(checklist).map((clave) => [clave, !!checklist[clave]])),
      );
      this.observacionesAdmin = acta.observacionesAdmin ?? '';
      this.motivoDevolucion = acta.motivoDevolucion ?? '';
      this.estadoFisico = acta.estadoFisico ?? 'BUENO';
      this.accesorios = (acta.accesorios ?? []).join(', ');
    }

    this.dialogo.set(dialogo);
  }

  cerrar(): void {
    if (!this.guardando()) {
      this.dialogo.set(null);
    }
  }

  alternarChecklist(clave: ClaveChecklist): void {
    this.checklistEditado.update((checklist) => ({ ...checklist, [clave]: !checklist[clave] }));
  }

  /** Cuántos ítems del checklist editado están marcados, y si ya están todos */
  readonly marcadosChecklist = computed(
    () => this.clavesChecklist().filter((clave) => this.checklistEditado()[clave]).length,
  );
  readonly todoMarcadoChecklist = computed(
    () =>
      this.clavesChecklist().length > 0 &&
      this.marcadosChecklist() === this.clavesChecklist().length,
  );

  /** Marca (o desmarca) de una vez todo lo que admite el equipo */
  marcarTodoChecklist(): void {
    const valor = !this.todoMarcadoChecklist();
    this.checklistEditado.set(
      Object.fromEntries(this.clavesChecklist().map((clave) => [clave, valor])),
    );
  }

  async aprobar(): Promise<void> {
    if (!this.firma()) {
      return;
    }
    await this.enviar(async () => {
      this.acta.set(
        await this.http.post<DetalleActa>(`${API}/${this.acta()!.id}/aprobar`, {
          firma: this.firma(),
          observaciones: this.observaciones.trim() || null,
          aceptaTerminos: this.aceptaTerminos(),
        }),
      );
      avisos.exito('Acta aprobada y firmada.');
    });
  }

  async rechazar(): Promise<void> {
    await this.enviar(async () => {
      this.acta.set(
        await this.http.post<DetalleActa>(`${API}/${this.acta()!.id}/rechazar`, {
          motivo: this.motivo.trim(),
        }),
      );
      avisos.exito('Acta rechazada.');
    });
  }

  async aceptarPapel(): Promise<void> {
    await this.enviar(async () => {
      this.acta.set(
        await this.http.post<DetalleActa>(`${API}/${this.acta()!.id}/revision-papel`, {
          aceptar: true,
        }),
      );
      avisos.exito('Acta en papel aceptada: quedó aprobada.');
    });
  }

  async noAceptarPapel(): Promise<void> {
    await this.enviar(async () => {
      this.acta.set(
        await this.http.post<DetalleActa>(`${API}/${this.acta()!.id}/revision-papel`, {
          aceptar: false,
          motivo: this.motivo.trim(),
        }),
      );
      avisos.exito(
        'No se aceptó: el acta vuelve a esperar la firma y la persona recibió el motivo.',
      );
    });
  }

  elegirArchivoFirmado(evento: Event): void {
    const archivo = (evento.target as HTMLInputElement).files?.[0] ?? null;
    this.archivoFirmado.set(archivo);
  }

  async subirFirmada(): Promise<void> {
    const archivo = this.archivoFirmado();
    if (!archivo) {
      return;
    }
    const datos = new FormData();
    datos.append('archivo', archivo);
    datos.append('fechaFirma', this.fechaFirmaPapel);
    const cambiando = this.cambiandoPapel();
    if (cambiando && this.motivo.trim()) {
      datos.append('motivo', this.motivo.trim());
    }
    await this.enviar(async () => {
      const ruta = cambiando ? 'reemplazar-papel' : 'firmada-en-papel';
      const acta = await this.http.post<DetalleActa>(`${API}/${this.acta()!.id}/${ruta}`, datos);
      this.acta.set(acta);
      this.archivoFirmado.set(null);
      const queda =
        acta.estado === 'EN_REVISION'
          ? 'queda por revisar: TI verá que sea el acta y que esté firmada.'
          : 'quedó aprobada.';
      avisos.exito(
        cambiando ? `PDF cambiado: ${queda}` : `Acta firmada en papel registrada: ${queda}`,
      );
    });
  }

  /** Mientras el acta no se firme, TI deshace lo que decidió del informe: lo quita o vuelve a esperarlo */
  readonly puedeCambiarInforme = computed(
    () => this.puedeHacerInforme() && ['PENDIENTE', 'RECHAZADO'].includes(this.acta()?.estado ?? ''),
  );

  async deshacerInforme(que: 'sin-informe' | 'informe'): Promise<void> {
    const acta = this.acta()!;
    await this.enviar(async () => {
      await this.http.delete(
        `/api/inventario/asignaciones/${acta.asignacionId}/${que === 'informe' ? 'informe-tecnico' : 'sin-informe-tecnico'}`,
      );
      await this.cargarInformeTecnico(acta.id);
      avisos.exito(
        que === 'informe'
          ? 'Informe técnico quitado: el acta vuelve a esperarlo.'
          : 'Listo: el acta vuelve a esperar el informe técnico.',
      );
    });
  }

  /** TI sigue sin informe técnico: el acta deja de esperarlo y a la persona le llega que ya puede firmar */
  async seguirSinInforme(): Promise<void> {
    const acta = this.acta()!;
    await this.enviar(async () => {
      await this.http.post(`/api/inventario/asignaciones/${acta.asignacionId}/sin-informe-tecnico`, {});
      await this.cargarInformeTecnico(acta.id);
      avisos.exito('Listo: el acta ya no espera el informe técnico y la persona puede firmarla.');
    });
  }

  async reabrir(): Promise<void> {
    await this.enviar(async () => {
      this.acta.set(await this.http.post<DetalleActa>(`${API}/${this.acta()!.id}/reabrir`, {}));
      avisos.exito('Acta reabierta: vuelve a esperar la firma y la persona recibió el aviso.');
    });
  }

  async cerrarSinFirma(): Promise<void> {
    await this.enviar(async () => {
      this.acta.set(
        await this.http.post<DetalleActa>(`${API}/${this.acta()!.id}/cerrar-sin-firma`, {
          motivo: this.motivo.trim(),
        }),
      );
      avisos.exito('Acta cerrada sin firma: ya no espera la firma de nadie.');
    });
  }

  async pedirFirmaDeNuevo(): Promise<void> {
    await this.enviar(async () => {
      this.acta.set(
        await this.http.post<DetalleActa>(`${API}/${this.acta()!.id}/pedir-firma`, {
          motivo: this.motivo.trim(),
        }),
      );
      avisos.exito('Listo: el acta vuelve a esperar la firma y a la persona le llegó el aviso.');
    });
  }

  async anularVenta(): Promise<void> {
    await this.enviar(async () => {
      this.acta.set(
        await this.http.post<DetalleActa>(`${API}/${this.acta()!.id}/anular-venta`, {
          motivo: this.motivo.trim(),
        }),
      );
      avisos.exito('Venta anulada. El equipo vuelve a estar disponible.');
    });
  }

  /** Lo corregido en el diálogo de regenerar, como lo espera la API */
  private correccion(): Record<string, unknown> {
    return this.acta()!.tipo === 'ENTREGA'
      ? {
          checklist: this.checklistEditado(),
          observacionesAdmin: this.observacionesAdmin.trim(),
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

  async regenerar(): Promise<void> {
    const acta = this.acta()!;
    const cuerpo = this.correccion();

    await this.enviar(async () => {
      const { id } = await this.http.post<{ id: number }>(`${API}/${acta.id}/regenerar`, cuerpo);
      avisos.exito('Se generó una nueva versión del acta.');
      this.router.navigate(['/inventario/actas', id]);
    });
  }

  private async cargarTerminos(id: number): Promise<void> {
    try {
      this.terminos.set(await this.http.get<SeccionTerminos[]>(`${API}/${id}/terminos`));
    } catch (error) {
      avisos.error(error);
      this.dialogo.set(null);
    }
  }

  /** Al llegar al final del texto se habilita "Acepto" */
  revisarLectura(caja: HTMLElement): void {
    if (caja.scrollTop + caja.clientHeight >= caja.scrollHeight - 8) {
      this.terminosLeidos.set(true);
    }
  }

  /** Envía un diálogo: los errores 422 quedan en el formulario; el resto, en un aviso */
  private async enviar(accion: () => Promise<void>): Promise<void> {
    this.guardando.set(true);
    this.errores.set({});
    try {
      await accion();
      this.guardando.set(false);
      this.dialogo.set(null);
    } catch (error) {
      const errorApi = ErrorApi.desde(error);
      errorApi.estado === 422 ? this.errores.set(errorApi.errores) : avisos.error(errorApi);
    } finally {
      this.guardando.set(false);
    }
  }

  private async cargar(id: string): Promise<void> {
    this.acta.set(null);
    this.error.set(null);
    this.dialogo.set(null);
    this.editorAbierto.set(false);
    try {
      const acta = await this.http.get<DetalleActa>(`${API}/${encodeURIComponent(id)}`);
      this.acta.set(acta);
      this.terminos.set(null);
      this.informeTecnico.set(null);
      if (acta.tipo === 'DEVOLUCION') {
        // Antes de decidir qué se puede hacer: sin el informe (o sin validarlo) no se firma ni se sube en papel
        await this.cargarInformeTecnico(acta.id);
      }
      if (this.abrirEditor() === '1' && this.puedeEditar()) {
        this.editorAbierto.set(true);
      } else if (this.abrirEditor() === '1' && this.puedeRegenerar()) {
        // Rechazada: se corrige y se reenvía a firmar como nueva versión
        this.abrir('regenerar');
      } else if (
        this.abrirSubida() === '1' &&
        (this.puedeSubirFirmada() || this.puedeCambiarPapel())
      ) {
        this.abrir('papel');
      }
    } catch (error) {
      const errorApi = ErrorApi.desde(error);
      if (errorApi.estado === 404) {
        this.error.set('El acta no existe.');
      } else if (errorApi.estado === 403) {
        this.error.set('No tienes permiso para ver esta acta.');
      } else {
        this.error.set(errorApi.message);
      }
    }
  }
}
