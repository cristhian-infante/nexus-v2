import { DecimalPipe, Location } from '@angular/common';
import { Component, OnInit, computed, inject, input, signal } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { Router, RouterLink } from '@angular/router';
import { HlmButtonImports } from '@spartan-ng/helm/button';
import { HlmInputImports } from '@spartan-ng/helm/input';
import { HlmLabelImports } from '@spartan-ng/helm/label';
import { HlmTableImports } from '@spartan-ng/helm/table';
import { HlmTextareaImports } from '@spartan-ng/helm/textarea';
import { navegacion } from '../../nucleo/conservar-listados';
import { SesionService } from '../../nucleo/sesion.service';
import { ApiService, ErrorApi } from '../../nucleo/api.service';
import { avisos } from '../../nucleo/avisos';
import { API_COMPRAS, simboloMoneda } from './compras';
import { SelectorBuscable } from '../../compartido/selector-buscable';
import { VisorDocumento, nombreDeDocumento } from '../../compartido/visor-documento';
import { NgIcon, provideIcons } from '@ng-icons/core';
import { lucideCopyPlus, lucideEye, lucideFileText, lucideLink, lucideUpload, lucideX } from '@ng-icons/lucide';

/** Los PDF subidos a ORVEX se enlazan así (los demás documentos son enlaces de otros sitios) */
const RUTA_PDF_SUBIDO = '/api/operaciones/compras/archivos/';

type CampoPrecio = 'precioCompraSoles' | 'precioCompraDolares' | 'precioAlquilerSoles' | 'precioAlquilerDolares';

interface ItemCompra {
  equipoId: number;
  etiqueta: string;
  descripcion: string | null;
  numeroSerie: string | null;
  modeloId: number | null;
  empresaId: number | null;
  precioCompraSoles: number | null;
  precioCompraDolares: number | null;
  precioAlquilerSoles: number | null;
  precioAlquilerDolares: number | null;
  garantiaMeses: number | null;
  observaciones: string;
}

interface EquipoComprable {
  id: number;
  etiqueta: string;
  descripcion: string | null;
  numeroSerie: string | null;
  empresaId: number | null;
  modeloId: number | null;
}

/**
 * Lo escrito en la compra mientras se crean sus equipos con "Crear varios" (se guarda en la pestaña y se recupera
 * al volver). Va por compra: "nueva" o su id.
 */
export function claveCompraEnCurso(id: string | null | undefined): string {
  return `nexus.compra-en-curso.${id || 'nueva'}`;
}

/** Las etiquetas que vienen en ?agregar=ETQ1,ETQ2 (sin vacías ni repetidas) */
export function etiquetasParaAgregar(agregar: string | null | undefined): string[] {
  return [...new Set((agregar ?? '').split(',').map((etiqueta) => etiqueta.trim()).filter((etiqueta) => etiqueta))];
}

interface CompraEnCurso {
  numeroDocumento: string;
  fechaCompra: string;
  proveedor: string;
  proveedorContacto: string;
  proveedorTelefono: string;
  tipoCompra: string;
  moneda: string;
  subtotal: number | null;
  modoIgv: 'porcentaje' | 'monto';
  porcentajeIgv: number | null;
  igvMonto: number | null;
  condicionesGarantia: string;
  documentos: string[];
  items: ItemCompra[];
}

/** IGV del Perú (porcentaje por defecto de una compra nueva) */
const IGV_PERU = 18;

/** Redondeo a centavos (como los montos que guarda el servidor) */
export function redondear(monto: number): number {
  return Math.round(monto * 100) / 100;
}

/** Suma de precios en centavos (sin los restos de sumar decimales); los vacíos no suman */
/** El valor que comparten todos los equipos de un modelo (undefined si tienen distintos o no hay ninguno) */
export function valorComun(valores: Set<number | null>): number | null | undefined {
  return valores.size === 1 ? [...valores][0] : undefined;
}

export function sumarPrecios(precios: (number | null)[]): number {
  return precios.reduce<number>((suma, precio) => suma + Math.round(Number(precio ?? 0) * 100), 0) / 100;
}

/**
 * Si el IGV guardado es un porcentaje entero del subtotal (18 %, 10 %…), ese porcentaje: el formulario lo
 * muestra así. Si no (o no hay IGV), null: se muestra como monto, tal cual se guardó.
 */
export function porcentajeRedondo(subtotal: number | null, igv: number | null): number | null {
  if (!subtotal || igv === null) {
    return null;
  }
  const porcentaje = Math.round((Number(igv) / Number(subtotal)) * 100);

  return redondear((Number(subtotal) * porcentaje) / 100) === Number(igv) ? porcentaje : null;
}

/** La columna de precio de cada ítem según el tipo y la moneda (como el servidor y v1) */
export function campoDePrecio(tipo: string, moneda: string): CampoPrecio {
  return `${tipo === 'ALQUILER' ? 'precioAlquiler' : 'precioCompra'}${moneda === 'USD' ? 'Dolares' : 'Soles'}` as CampoPrecio;
}

/** Alta y edición de una compra o alquiler (create/edit de v1), con sus equipos, montos y documentos. */
@Component({
  selector: 'nx-compra-formulario',
  imports: [
    SelectorBuscable,
    DecimalPipe,
    FormsModule,
    RouterLink,
    NgIcon,
    VisorDocumento,
    HlmButtonImports,
    HlmInputImports,
    HlmLabelImports,
    HlmTableImports,
    HlmTextareaImports,
  ],
  providers: [provideIcons({ lucideCopyPlus, lucideEye, lucideFileText, lucideLink, lucideUpload, lucideX })],
  templateUrl: './compra-formulario.html',
})
export class CompraFormulario implements OnInit {
  /** Con id es edición (/operaciones/compras/:id/editar) */
  readonly id = input<string>();
  /** De vuelta de "Crear varios": las etiquetas de los equipos creados (?agregar=ETQ1,ETQ2); vacío si se canceló */
  readonly creadosEnLote = input<string | undefined>(undefined, { alias: 'agregar' });

  private readonly http = inject(ApiService);
  private readonly router = inject(Router);
  private readonly location = inject(Location);
  private readonly sesion = inject(SesionService);
  /** "Crear equipos nuevos" lleva a "Crear varios" (necesita permiso para crear equipos) */
  readonly puedeCrearEquipos = computed(() => this.sesion.puede('inventario.equipos.crear'));
  protected readonly simbolo = simboloMoneda;
  protected readonly tipos = [
    { valor: 'COMPRA', nombre: 'Compra' },
    { valor: 'ALQUILER', nombre: 'Alquiler' },
  ];
  /** De dónde se llegó al formulario: si fue del detalle de la compra, volver lo deja ahí (con el botón Atrás) */
  private readonly desde = navegacion.desde.split(/[?#]/)[0];

  numeroDocumento = '';
  fechaCompra = new Date().toISOString().slice(0, 10);
  proveedor = '';
  proveedorContacto = '';
  proveedorTelefono = '';
  readonly tipoCompra = signal('COMPRA');
  readonly moneda = signal('PEN');
  readonly subtotal = signal<number | null>(null);
  /** El IGV se ingresa como porcentaje del subtotal (18 % por defecto) o como monto; al servidor va el monto */
  readonly modoIgv = signal<'porcentaje' | 'monto'>('porcentaje');
  readonly porcentajeIgv = signal<number | null>(IGV_PERU);
  readonly igvMonto = signal<number | null>(null);
  protected readonly modosIgv = [
    { valor: 'porcentaje' as const, nombre: '%' },
    { valor: 'monto' as const, nombre: 'Monto' },
  ];
  readonly igv = computed<number | null>(() => {
    if (this.modoIgv() === 'monto') {
      return this.igvMonto();
    }
    const subtotal = this.subtotal();
    const porcentaje = this.porcentajeIgv();

    return subtotal === null || porcentaje === null ? null : redondear(Number(subtotal) * Number(porcentaje) / 100);
  });
  /** Con el IGV como monto, a cuánto equivale en porcentaje (referencia) */
  readonly porcentajeDelMonto = computed(() => {
    const subtotal = Number(this.subtotal() ?? 0);
    const monto = this.igvMonto();

    return subtotal > 0 && monto !== null ? (Number(monto) / subtotal) * 100 : null;
  });
  condicionesGarantia = '';
  readonly documentos = signal<string[]>(['']);
  readonly items = signal<ItemCompra[]>([]);

  readonly empresas = signal<{ id: number; nombre: string }[]>([]);
  readonly encontrados = signal<EquipoComprable[]>([]);
  readonly textoBusqueda = signal('');

  /** "Aplicar a todos": lo que se llene se pone en todos los equipos (o en los filtrados) */
  masivo = { empresaId: null as number | null, precio: null as number | null, garantiaMeses: null as number | null };
  /** A qué equipos se aplica: null = todos (o los filtrados); si no, solo los de ese modelo */
  /** El modelo elegido en "A qué equipos": también filtra la tabla a sus equipos */
  readonly modeloMasivo = signal<string | null>(null);

  /** El modelo de un equipo, para agrupar (fabricante y modelo, o "Sin modelo") */
  private modeloDe(item: ItemCompra): string {
    return item.descripcion?.trim() || 'Sin modelo';
  }

  /** Los modelos de la compra, con cuántos equipos y el precio que tienen (si todos tienen el mismo) */
  readonly modelos = computed(() => {
    type Grupo = { nombre: string; cantidad: number; precios: Set<number | null>; empresas: Set<number | null>; garantias: Set<number | null> };
    const grupos = new Map<string, Grupo>();
    for (const item of this.items()) {
      const nombre = this.modeloDe(item);
      const grupo = grupos.get(nombre) ?? { nombre, cantidad: 0, precios: new Set(), empresas: new Set(), garantias: new Set() };
      grupo.cantidad++;
      grupo.precios.add(item[this.campo()] ?? null);
      grupo.empresas.add(item.empresaId ?? null);
      grupo.garantias.add(item.garantiaMeses ?? null);
      grupos.set(nombre, grupo);
    }
    const comun = valorComun;
    return [...grupos.values()]
      .map((g) => ({ nombre: g.nombre, cantidad: g.cantidad, precio: comun(g.precios), empresaId: comun(g.empresas), garantiaMeses: comun(g.garantias) }))
      .sort((a, b) => b.cantidad - a.cantidad || a.nombre.localeCompare(b.nombre));
  });

  /**
   * Elegir un modelo filtra la tabla a sus equipos y propone su empresa, precio y garantía actuales (los que tienen todos
   * sus equipos; si difieren, queda vacío = sin cambiar)
   */
  elegirModeloMasivo(nombre: string | null): void {
    this.modeloMasivo.set(nombre);
    const modelo = this.modelos().find((m) => m.nombre === nombre);
    this.masivo = {
      empresaId: modelo?.empresaId ?? null,
      precio: modelo?.precio ?? null,
      garantiaMeses: modelo?.garantiaMeses ?? null,
    };
  }

  /** Sin subtotal (compra antigua o aún sin llenar): se puede tomar la suma de los equipos */
  usarSumaComoSubtotal(): void {
    this.subtotal.set(this.sumaItems());
  }
  /** Filtro de los equipos ya agregados (con muchos equipos) */
  readonly filtroItems = signal('');
  /** Los equipos que se ven, con su posición en la lista (los cambios y los errores van por posición) */
  readonly filtradosPorTexto = computed(() => {
    const texto = this.filtroItems().trim().toLowerCase();
    return this.items()
      .map((item, indice) => ({ item, indice }))
      .filter(({ item }) => !texto || [item.etiqueta, item.descripcion, item.numeroSerie, item.observaciones].some((valor) => valor?.toLowerCase().includes(texto)));
  });
  /** Y, con un modelo elegido en "A qué equipos", solo los suyos */
  readonly itemsFiltrados = computed(() => {
    const modelo = this.modeloMasivo();
    return modelo === null ? this.filtradosPorTexto() : this.filtradosPorTexto().filter(({ item }) => this.modeloDe(item) === modelo);
  });
  readonly errores = signal<Record<string, string>>({});
  readonly guardando = signal(false);
  private espera?: ReturnType<typeof setTimeout>;

  readonly campo = computed(() => campoDePrecio(this.tipoCompra(), this.moneda()));
  // En centavos: sumar decimales deja restos (137166.02 + … = 137166.0200000001) y el aviso de que la suma
  // supera el total saltaba con montos iguales
  readonly total = computed(() => redondear(Number(this.subtotal() ?? 0) + Number(this.igv() ?? 0)));
  readonly sumaItems = computed(() => sumarPrecios(this.items().map((item) => item[this.campo()])));
  /** Los precios de los equipos son los de la orden de compra, sin IGV: suman el subtotal */
  readonly subtotalSinIgv = computed(() => redondear(Number(this.subtotal() ?? 0)));
  /** Cuánto supera la suma de los equipos al subtotal (0 si no lo supera) */
  readonly excedente = computed(() => Math.max(0, redondear(this.sumaItems() - this.subtotalSinIgv())));
  /** Por cuánto se multiplica un precio sin IGV para tenerlo con IGV (1 si no hay IGV) */
  readonly factorIgv = computed(() => {
    const subtotal = Number(this.subtotal() ?? 0);
    return subtotal > 0 && Number(this.igv() ?? 0) > 0 ? this.total() / subtotal : 1;
  });

  /** El precio con IGV, solo como referencia (null si no hay IGV o no hay precio) */
  conIgv(precio: number | null | undefined): number | null {
    return precio && this.factorIgv() !== 1 ? redondear(Number(precio) * this.factorIgv()) : null;
  }

  async ngOnInit(): Promise<void> {
    try {
      this.empresas.set(await this.http.get<{ id: number; nombre: string }[]>(`${API_COMPRAS}/empresas`));
      if (this.id()) {
        await this.cargar();
      }
      if (this.creadosEnLote() !== undefined) {
        this.recuperarCompraEnCurso();
        await this.agregarCreados(etiquetasParaAgregar(this.creadosEnLote()));
        // Sin el parámetro: al recargar no se vuelve a intentar
        this.router.navigate([], { queryParams: { agregar: null }, queryParamsHandling: 'merge', replaceUrl: true });
      }
    } catch (error) {
      avisos.error(error);
    }
  }

  /** Guarda lo escrito y va a "Crear varios"; al terminar, vuelve aquí con los equipos creados ya agregados */
  crearEquiposNuevos(): void {
    const enCurso: CompraEnCurso = {
      numeroDocumento: this.numeroDocumento,
      fechaCompra: this.fechaCompra,
      proveedor: this.proveedor,
      proveedorContacto: this.proveedorContacto,
      proveedorTelefono: this.proveedorTelefono,
      tipoCompra: this.tipoCompra(),
      moneda: this.moneda(),
      subtotal: this.subtotal(),
      modoIgv: this.modoIgv(),
      porcentajeIgv: this.porcentajeIgv(),
      igvMonto: this.igvMonto(),
      condicionesGarantia: this.condicionesGarantia,
      documentos: this.documentos(),
      items: this.items(),
    };
    try {
      sessionStorage.setItem(claveCompraEnCurso(this.id()), JSON.stringify(enCurso));
    } catch {
      // Sin almacenamiento: al volver solo se agregan los equipos
    }
    this.router.navigate(['/inventario/equipos/lote'], { queryParams: { compra: this.id() || 'nueva' } });
  }

  /** Lo que se había escrito antes de ir a "Crear varios" (una sola vez: luego se borra) */
  private recuperarCompraEnCurso(): void {
    const clave = claveCompraEnCurso(this.id());
    let enCurso: CompraEnCurso | null = null;
    try {
      enCurso = JSON.parse(sessionStorage.getItem(clave) ?? 'null') as CompraEnCurso | null;
      sessionStorage.removeItem(clave);
    } catch {
      return;
    }
    if (!enCurso) {
      return;
    }
    this.numeroDocumento = enCurso.numeroDocumento;
    this.fechaCompra = enCurso.fechaCompra;
    this.proveedor = enCurso.proveedor;
    this.proveedorContacto = enCurso.proveedorContacto;
    this.proveedorTelefono = enCurso.proveedorTelefono;
    this.tipoCompra.set(enCurso.tipoCompra);
    this.moneda.set(enCurso.moneda);
    this.subtotal.set(enCurso.subtotal);
    this.modoIgv.set(enCurso.modoIgv);
    this.porcentajeIgv.set(enCurso.porcentajeIgv);
    this.igvMonto.set(enCurso.igvMonto);
    this.condicionesGarantia = enCurso.condicionesGarantia;
    this.documentos.set(enCurso.documentos.length ? enCurso.documentos : ['']);
    this.items.set(enCurso.items);
  }

  /** Agrega los equipos recién creados (los que ya estaban en la lista no se repiten) */
  private async agregarCreados(etiquetas: string[]): Promise<void> {
    if (etiquetas.length === 0) {
      return;
    }
    const encontrados = await this.http.get<EquipoComprable[]>(`${API_COMPRAS}/equipos`, { etiquetas: etiquetas.join(','), compraId: this.id() ?? null });
    const yaEstan = new Set(this.items().map((item) => item.equipoId));
    const nuevos = encontrados.filter((equipo) => !yaEstan.has(equipo.id));
    nuevos.forEach((equipo) => this.agregar(equipo));
    if (nuevos.length > 0) {
      avisos.exito(`Se ${nuevos.length === 1 ? 'agregó 1 equipo' : 'agregaron ' + nuevos.length + ' equipos'} a la compra: completa sus precios.`);
    }
    if (encontrados.length < etiquetas.length) {
      avisos.error('Algunos equipos no se agregaron porque ya están en otra compra.');
    }
  }

  private async cargar(): Promise<void> {
    const c = await this.http.get<{
      numeroDocumento: string; fechaCompra: string; proveedor: string; proveedorContacto: string | null; proveedorTelefono: string | null;
      tipoCompra: string; moneda: string; subtotal: number | null; igv: number | null; condicionesGarantia: string | null;
      documentos: string[];
      items: (Omit<ItemCompra, 'descripcion' | 'modeloId' | 'observaciones' | 'etiqueta' | 'numeroSerie'> & {
        etiqueta: string | null;
        equipo: string | null;
        numeroSerie: string | null;
        observaciones: string | null;
      })[];
    }>(`${API_COMPRAS}/${this.id()}`);
    this.numeroDocumento = c.numeroDocumento;
    this.fechaCompra = c.fechaCompra;
    this.proveedor = c.proveedor;
    this.proveedorContacto = c.proveedorContacto ?? '';
    this.proveedorTelefono = c.proveedorTelefono ?? '';
    this.tipoCompra.set(c.tipoCompra);
    this.moneda.set(c.moneda);
    this.subtotal.set(c.subtotal);
    const porcentaje = porcentajeRedondo(c.subtotal, c.igv);
    this.modoIgv.set(porcentaje === null ? 'monto' : 'porcentaje');
    this.porcentajeIgv.set(porcentaje ?? IGV_PERU);
    this.igvMonto.set(c.igv);
    this.condicionesGarantia = c.condicionesGarantia ?? '';
    this.documentos.set(c.documentos.length > 0 ? c.documentos : ['']);
    this.items.set(
      c.items.map((i) => ({ ...i, etiqueta: i.etiqueta ?? '—', descripcion: i.equipo, numeroSerie: i.numeroSerie ?? null, modeloId: null, observaciones: i.observaciones ?? '' })),
    );
  }

  buscarEquipos(texto: string): void {
    this.textoBusqueda.set(texto);
    clearTimeout(this.espera);
    if (texto.trim().length < 2) {
      this.encontrados.set([]);
      return;
    }
    this.espera = setTimeout(async () => {
      const elegidos = new Set(this.items().map((i) => i.equipoId));
      const encontrados = await this.http.get<EquipoComprable[]>(`${API_COMPRAS}/equipos`, { buscar: texto.trim(), compraId: this.id() ?? null });
      this.encontrados.set(encontrados.filter((e) => !elegidos.has(e.id)));
    }, 300);
  }

  /** Si ya hay un equipo del mismo modelo, se copian su empresa, precios y garantía (plantilla de v1). */
  agregar(equipo: EquipoComprable): void {
    const plantilla = this.items().find((i) => i.modeloId !== null && i.modeloId === equipo.modeloId);
    this.items.update((items) => [
      ...items,
      {
        equipoId: equipo.id,
        etiqueta: equipo.etiqueta,
        descripcion: equipo.descripcion,
        numeroSerie: equipo.numeroSerie,
        modeloId: equipo.modeloId,
        empresaId: plantilla?.empresaId ?? equipo.empresaId,
        precioCompraSoles: plantilla?.precioCompraSoles ?? null,
        precioCompraDolares: plantilla?.precioCompraDolares ?? null,
        precioAlquilerSoles: plantilla?.precioAlquilerSoles ?? null,
        precioAlquilerDolares: plantilla?.precioAlquilerDolares ?? null,
        garantiaMeses: plantilla?.garantiaMeses ?? null,
        observaciones: '',
      },
    ]);
    this.encontrados.update((lista) => lista.filter((e) => e.id !== equipo.id));
  }

  cambiarItem<K extends keyof ItemCompra>(indice: number, campo: K, valor: ItemCompra[K]): void {
    this.items.update((items) => items.map((item, i) => (i === indice ? { ...item, [campo]: valor } : item)));
  }

  hayMasivo(): boolean {
    return this.masivo.empresaId !== null || this.masivo.precio !== null || this.masivo.garantiaMeses !== null;
  }

  aplicarATodos(): void {
    const { empresaId, precio, garantiaMeses } = this.masivo;
    const modelo = this.modeloMasivo();
    const destino = new Set(this.itemsFiltrados().map((fila) => fila.indice));
    const campo = this.campo();
    this.items.update((items) =>
      items.map((item, indice) =>
        destino.has(indice)
          ? {
              ...item,
              ...(empresaId !== null ? { empresaId } : {}),
              ...(precio !== null ? { [campo]: precio } : {}),
              ...(garantiaMeses !== null ? { garantiaMeses } : {}),
            }
          : item,
      ),
    );
    avisos.exito(`Se aplicó a ${destino.size} ${destino.size === 1 ? 'equipo' : 'equipos'}${modelo ? ' ' + modelo : ''}.`);
    // El modelo queda elegido (y la tabla filtrada) para revisar lo aplicado; sus valores ya son los nuevos
    this.elegirModeloMasivo(modelo);
  }

  /** Al editar, si se llegó desde el detalle de la compra, se vuelve a él con el Atrás (no al listado) */
  private vinoDelDetalle(): boolean {
    return !!this.id() && this.desde === `/operaciones/compras/${this.id()}`;
  }

  volver(evento: Event): void {
    if (this.vinoDelDetalle()) {
      evento.preventDefault();
      this.location.back();
    }
  }

  quitar(indice: number): void {
    this.items.update((items) => items.filter((_, i) => i !== indice));
  }

  /** Al cambiar de modo se conserva el valor: el monto calculado pasa a monto, y el monto a su porcentaje */
  cambiarModoIgv(modo: 'porcentaje' | 'monto'): void {
    if (modo === this.modoIgv()) {
      return;
    }
    if (modo === 'monto') {
      this.igvMonto.set(this.igv());
    } else {
      const porcentaje = this.porcentajeDelMonto();
      this.porcentajeIgv.set(porcentaje === null ? IGV_PERU : Math.round(porcentaje * 100) / 100);
    }
    this.modoIgv.set(modo);
  }

  // ── Documentos: enlaces y PDF subidos, con vista previa
  /** El documento abierto en el visor */
  readonly documentoAbierto = signal<string | null>(null);
  readonly subiendo = signal(false);
  protected readonly nombreDocumento = nombreDeDocumento;

  esPdfSubido(url: string): boolean {
    return url.startsWith(RUTA_PDF_SUBIDO);
  }

  /** Un enlace se puede previsualizar cuando ya parece un enlace completo */
  sePuedeVer(url: string): boolean {
    return this.esPdfSubido(url) || /^https?:\/\/\S+\.\S+/.test(url.trim());
  }

  quitarDocumento(indice: number): void {
    this.documentos.update((docs) => {
      const quedan = docs.filter((_, j) => j !== indice);
      return quedan.length ? quedan : [''];
    });
  }

  /** Sube los PDF elegidos y los agrega a los documentos (ocupan el lugar de un enlace vacío, si hay) */
  async subirPdf(entrada: HTMLInputElement): Promise<void> {
    const archivos = Array.from(entrada.files ?? []);
    entrada.value = '';
    if (!archivos.length) {
      return;
    }
    this.subiendo.set(true);
    try {
      for (const archivo of archivos) {
        const envio = new FormData();
        envio.append('archivo', archivo);
        const subido = await this.http.post<{ url: string; nombre: string }>(`${API_COMPRAS}/archivos`, envio);
        this.documentos.update((docs) => [...docs.filter((d) => d.trim() !== ''), subido.url]);
      }
      avisos.exito(archivos.length === 1 ? 'PDF subido: se guarda con la compra.' : `${archivos.length} PDF subidos: se guardan con la compra.`);
    } catch (error) {
      avisos.error(error);
    } finally {
      this.subiendo.set(false);
    }
  }

  cambiarDocumento(indice: number, valor: string): void {
    this.documentos.update((docs) => docs.map((d, i) => (i === indice ? valor : d)));
  }

  error(campo: string): string | undefined {
    return this.errores()[campo];
  }

  async guardar(): Promise<void> {
    this.guardando.set(true);
    this.errores.set({});
    const datos = {
      numeroDocumento: this.numeroDocumento,
      fechaCompra: this.fechaCompra,
      proveedor: this.proveedor,
      proveedorContacto: this.proveedorContacto,
      proveedorTelefono: this.proveedorTelefono,
      tipoCompra: this.tipoCompra(),
      moneda: this.moneda(),
      subtotal: this.subtotal(),
      igv: this.igv(),
      condicionesGarantia: this.condicionesGarantia,
      documentos: this.documentos(),
      items: this.items().map(({ etiqueta: _e, descripcion: _d, numeroSerie: _s, modeloId: _m, ...item }) => item),
    };
    try {
      if (this.id()) {
        await this.http.put(`${API_COMPRAS}/${this.id()}`, datos);
        avisos.exito('Compra actualizada.');
        // De vuelta al detalle sin dejar el formulario en el historial (el detalle se vuelve a cargar)
        if (this.vinoDelDetalle()) {
          this.location.back();
        } else {
          this.router.navigate(['/operaciones/compras', this.id()], { replaceUrl: true });
        }
      } else {
        const { id } = await this.http.post<{ id: number }>(API_COMPRAS, datos);
        avisos.exito('Compra registrada.');
        this.router.navigate(['/operaciones/compras', id]);
      }
    } catch (error) {
      const errorApi = ErrorApi.desde(error);
      errorApi.estado === 422 ? (this.errores.set(errorApi.errores), avisos.error(errorApi)) : avisos.error(errorApi);
    } finally {
      this.guardando.set(false);
    }
  }
}
