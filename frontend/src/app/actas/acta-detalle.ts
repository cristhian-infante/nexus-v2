import { DatePipe } from '@angular/common';
import { Component, ElementRef, computed, effect, inject, input, signal, untracked, viewChild } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { Router, RouterLink } from '@angular/router';
import { NgIcon, provideIcons } from '@ng-icons/core';
import { lucideBan, lucidePencil, lucidePrinter, lucideRefreshCw, lucideSignature, lucideX } from '@ng-icons/lucide';
import { HlmButtonImports } from '@spartan-ng/helm/button';
import { HlmDialogImports } from '@spartan-ng/helm/dialog';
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
  MOTIVOS_DEVOLUCION,
  TIPOS_ACTA,
  fechaLarga,
  formatoMoneda,
  periodoTexto,
  textoSnapshot,
  unir,
} from './actas.modelo';
import { FirmaCanvas } from './firma-canvas';
import { SelectorBuscable } from '../compartido/selector-buscable';
import { FotoElegida, FotosConCategoria } from '../compartido/fotos-con-categoria';

type Dialogo = 'aprobar' | 'rechazar' | 'regenerar' | 'editar' | 'anular';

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

/**
 * Estilos solo para leer el documento en pantalla (el PDF usa los suyos): una hoja A4 centrada y, en el
 * celular, las columnas apiladas para leerlo sin hacer zoom.
 */
const ESTILO_EN_PANTALLA = `<style>
  @media screen {
    html { background: #fff; }
    body { max-width: 210mm; margin: 0 auto; padding: 24px 28px; font-size: 10pt; }
    .pagina-2 { margin-top: 28px; padding-top: 28px; border-top: 1px dashed #bbb; }
  }
  @media screen and (max-width: 640px) {
    body { padding: 16px; }
    .columnas, .columnas > tbody, .columnas > tbody > tr, .col-izq, .col-der, .firmas, .firmas > tbody, .firmas > tbody > tr, .firma-col { display: block; width: 100% !important; }
    .col-sep, .firma-sep { display: none; }
    .col-der, .firma-col + .firma-col { margin-top: 12px; }
    .encabezado td { font-size: 7.5pt; }
  }
</style>`;
const CLAVES_CHECKLIST = Object.keys(ETIQUETAS_CHECKLIST) as ClaveChecklist[];

/** Ficha de un acta (como show.tsx de v1): datos, checklist, devolución o venta, firmas y acciones. */
@Component({
  selector: 'nx-acta-detalle',
  imports: [SelectorBuscable, FotosConCategoria, RouterLink, DatePipe, FormsModule, NgIcon, FirmaCanvas, HlmButtonImports, HlmDialogImports, HlmLabelImports, HlmTextareaImports],
  providers: [provideIcons({ lucideBan, lucidePencil, lucidePrinter, lucideRefreshCw, lucideSignature, lucideX })],
  templateUrl: './acta-detalle.html',
})
export class ActaDetalle {
  /** De la ruta /inventario/actas/:id */
  readonly id = input.required<string>();
  /** ?editar=1 (desde Calidad de datos): abre enseguida el editor si el acta todavía se puede editar */
  readonly abrirEditor = input<string | undefined>(undefined, { alias: 'editar' });

  private readonly http = inject(ApiService);
  private readonly sesion = inject(SesionService);
  private readonly router = inject(Router);
  protected readonly apiUrl = inject(CONFIGURACION).apiUrl;

  protected readonly tipos = TIPOS_ACTA;
  protected readonly estados = ESTADOS_ACTA;
  protected readonly etiquetasChecklist = ETIQUETAS_CHECKLIST;
  protected readonly clavesChecklist = CLAVES_CHECKLIST;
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
  observaciones = '';
  motivo = '';
  readonly checklistEditado = signal<Checklist>({ usuario_admin: false, vpn: false, office: false, siga: false, antivirus: false });
  observacionesAdmin = '';
  motivoDevolucion = '';
  estadoFisico = 'BUENO';
  accesorios = '';

  /** Al editar un acta pendiente: fotos nuevas y las existentes que se quitarán al guardar */
  readonly fotosNuevas = signal<FotoElegida[]>([]);
  readonly fotosQuitadas = signal<number[]>([]);

  // ── El documento que se firma (el mismo del PDF), para leerlo en pantalla
  readonly verDocumento = signal(false);
  readonly documentoHtml = signal<string | null>(null);
  readonly cargandoDocumento = signal(false);
  private readonly marcoDocumento = viewChild<ElementRef<HTMLIFrameElement>>('marcoDocumento');
  /** Al firmar: el usuario confirma que leyó el documento */
  aceptaDocumento = false;

  readonly ampliada = signal<{ id: number; categoria: string; notas: string | null } | null>(null);

  // ── Permisos y acciones visibles
  readonly puedeFirmar = computed(() => this.acta()?.estado === 'PENDIENTE' && this.acta()!.esBeneficiario);
  readonly puedeRegenerar = computed(() => {
    const acta = this.acta();
    return acta?.estado === 'RECHAZADO' && acta.tipo !== 'VENTA' && this.sesion.puede('inventario.actas.regenerar');
  });
  /** Mientras nadie la firme, TI corrige el acta (datos y fotos) sin generar otra versión */
  readonly puedeEditar = computed(() => {
    const acta = this.acta();
    return acta?.estado === 'PENDIENTE' && acta.tipo !== 'VENTA' && this.sesion.puede('inventario.actas.regenerar');
  });
  readonly puedeAnularVenta = computed(() => {
    const acta = this.acta();
    return acta?.tipo === 'VENTA' && acta.estado === 'PENDIENTE' && this.sesion.puede('inventario.equipos.vender');
  });
  readonly puedePdf = computed(() => this.sesion.puede('inventario.actas.descargar-pdf'));
  readonly puedeVerTodas = computed(() => this.sesion.puede('inventario.actas.ver-todas'));

  // ── Datos del snapshot
  readonly equipo = computed<Dato[]>(() => {
    const e = this.acta()?.snapshot?.equipo ?? {};
    const almacenamiento = e['ssd_gb'] ? `${e['ssd_gb']} GB SSD` : e['disco_duro_gb'] ? unir([`${e['disco_duro_gb']} GB`, e['tipo_disco_duro']]) : null;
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
      { etiqueta: 'Empresa', valor: empresa?.razon_social ? `${empresa.razon_social}${empresa.ruc ? ' · RUC ' + empresa.ruc : ''}` : null },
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
      { etiqueta: 'Equipo', valor: textoSnapshot(equipo['etiqueta']) ?? '—', detalle: unir([equipo['fabricante'], equipo['modelo']]) || 'Sin marca / modelo registrado', mono: true },
      { etiqueta: 'Beneficiario', valor: unir([persona['nombres'], persona['apellidos']]) || '—', detalle: textoSnapshot(persona['correo']) ?? undefined },
      { etiqueta: 'Empresa', valor: snapshot?.empresa?.razon_social ?? '—', detalle: snapshot?.empresa?.ruc ? `RUC ${snapshot.empresa.ruc}` : undefined },
    ];

    if (acta.tipo === 'VENTA') {
      const cuotas = acta.cronograma?.length ?? 0;
      hechos.push({
        etiqueta: 'Precio de venta',
        valor: formatoMoneda(acta.precioVenta, acta.monedaVenta ?? 'PEN'),
        detalle: acta.snapshot?.venta?.modalidad === 'ABONO'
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
          valor: acta.motivoDevolucion ? (MOTIVOS_DEVOLUCION[acta.motivoDevolucion] ?? acta.motivoDevolucion) : '—',
          detalle: acta.causaAveria === 'FALLA_EQUIPO' ? 'Falla del equipo · sin costo para el colaborador' : undefined,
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

  readonly cobraReparacion = computed(() => {
    const acta = this.acta();
    return acta?.causaAveria === 'ERROR_USUARIO' && acta.costoReparacion !== null;
  });

  readonly checklistCompletos = computed(() => {
    const checklist = this.acta()?.checklist;
    return checklist ? CLAVES_CHECKLIST.filter((clave) => checklist[clave]).length : 0;
  });

  /** Venta pagada por abono en cuenta (sin cuotas ni autorización de descuento) */
  readonly esAbono = computed(() => this.acta()?.snapshot?.venta?.modalidad === 'ABONO');
  readonly totalCronograma = computed(() => (this.acta()?.cronograma ?? []).reduce((total, cuota) => total + Number(cuota.monto), 0));

  /** Línea de tiempo (ActaTimeline de v1) */
  readonly pasos = computed<Paso[]>(() => {
    const acta = this.acta();
    if (!acta) {
      return [];
    }
    const pasos: Paso[] = [{ etiqueta: 'Creada', fecha: acta.creadaEn, quien: acta.creadaPor, estado: 'hecho' }];

    if (acta.estado === 'PENDIENTE') {
      pasos.push({ etiqueta: 'Pendiente de firma', fecha: null, texto: 'Esperando al beneficiario', estado: 'actual' });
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
    } else {
      pasos.push({ etiqueta: 'Rechazada', fecha: acta.fechaRechazo, quien: acta.rechazadoPor, motivo: acta.motivoRechazo, estado: 'rechazado' });
    }

    return pasos;
  });

  constructor() {
    // El componente se reutiliza al ir a otra versión del acta: se recarga cuando cambia el id
    effect(() => {
      const id = this.id();
      untracked(() => this.cargar(id));
    });

    // El documento se pide al mostrarlo (quien firma lo ve abierto de entrada)
    effect(() => {
      const acta = this.acta();
      if (acta && this.verDocumento() && this.documentoHtml() === null && !untracked(() => this.cargandoDocumento())) {
        untracked(() => this.cargarDocumento(acta.id));
      }
    });

    // El HTML va al iframe por código (sin pasar por el sanitizador): es el documento que arma el backend, sin scripts
    effect(() => {
      const marco = this.marcoDocumento()?.nativeElement;
      const html = this.documentoHtml();
      if (marco && html) {
        marco.srcdoc = html.replace('</head>', ESTILO_EN_PANTALLA + '</head>');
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
    this.aceptaDocumento = false;

    if (dialogo === 'regenerar' || dialogo === 'editar') {
      this.fotosNuevas.set([]);
      this.fotosQuitadas.set([]);
      const checklist = acta.checklist ?? {};
      this.checklistEditado.set(Object.fromEntries(CLAVES_CHECKLIST.map((clave) => [clave, !!checklist[clave]])) as Checklist);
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

  async aprobar(): Promise<void> {
    if (!this.firma()) {
      return;
    }
    await this.enviar(async () => {
      this.acta.set(
        await this.http.post<DetalleActa>(`${API}/${this.acta()!.id}/aprobar`, {
          firma: this.firma(),
          observaciones: this.observaciones.trim() || null,
          aceptaDocumento: this.aceptaDocumento,
        }),
      );
      this.documentoHtml.set(null);
      avisos.exito('Acta aprobada y firmada.');
    });
  }

  async rechazar(): Promise<void> {
    await this.enviar(async () => {
      this.acta.set(await this.http.post<DetalleActa>(`${API}/${this.acta()!.id}/rechazar`, { motivo: this.motivo.trim() }));
      avisos.exito('Acta rechazada.');
    });
  }

  async anularVenta(): Promise<void> {
    await this.enviar(async () => {
      this.acta.set(await this.http.post<DetalleActa>(`${API}/${this.acta()!.id}/anular-venta`, { motivo: this.motivo.trim() }));
      avisos.exito('Venta anulada. El equipo vuelve a estar disponible.');
    });
  }

  /** Lo corregido en el diálogo de regenerar o editar, como lo espera la API */
  private correccion(): Record<string, unknown> {
    return this.acta()!.tipo === 'ENTREGA'
      ? { checklist: this.checklistEditado(), observacionesAdmin: this.observacionesAdmin.trim() }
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

  alternarQuitada(evidenciaId: number): void {
    this.fotosQuitadas.update((ids) => (ids.includes(evidenciaId) ? ids.filter((id) => id !== evidenciaId) : [...ids, evidenciaId]));
  }

  /** Guarda los datos corregidos, quita las fotos marcadas y sube las nuevas; el acta sigue pendiente de firma */
  async editar(): Promise<void> {
    const acta = this.acta()!;
    const cuerpo = this.correccion();

    await this.enviar(async () => {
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
      this.acta.set(await this.http.get<DetalleActa>(`${API}/${acta.id}`));
      this.fotosNuevas.set([]);
      this.fotosQuitadas.set([]);
      avisos.exito('Acta actualizada. Sigue pendiente de firma.');
    });
  }

  private async cargarDocumento(id: number): Promise<void> {
    this.cargandoDocumento.set(true);
    try {
      this.documentoHtml.set((await this.http.get<{ html: string }>(`${API}/${id}/documento`)).html);
    } catch (error) {
      avisos.error(error);
      this.verDocumento.set(false);
    } finally {
      this.cargandoDocumento.set(false);
    }
  }

  /** El iframe toma el alto del documento: se lee con el scroll de la página, sin un scroll dentro de otro */
  ajustarDocumento(marco: HTMLIFrameElement): void {
    const documento = marco.contentDocument;
    if (documento?.body) {
      marco.style.height = `${documento.documentElement.scrollHeight}px`;
    }
  }

  /** Desde el diálogo de firma: cierra el diálogo y lleva al documento */
  leerDocumento(): void {
    this.dialogo.set(null);
    this.verDocumento.set(true);
    setTimeout(() => document.getElementById('documento-acta')?.scrollIntoView({ behavior: 'smooth', block: 'start' }), 50);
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
    try {
      this.acta.set(await this.http.get<DetalleActa>(`${API}/${encodeURIComponent(id)}`));
      this.documentoHtml.set(null);
      // Quien debe firmar ve el documento abierto; el resto lo abre si quiere
      this.verDocumento.set(this.puedeFirmar());
      if (this.abrirEditor() === '1' && this.puedeEditar()) {
        this.abrir('editar');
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
