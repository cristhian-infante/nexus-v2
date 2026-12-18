import {
  Component,
  OnDestroy,
  OnInit,
  computed,
  effect,
  inject,
  input,
  linkedSignal,
  signal,
  untracked,
} from '@angular/core';
import { DatePipe } from '@angular/common';
import { FormsModule } from '@angular/forms';
import { Router, RouterLink } from '@angular/router';
import { NgIcon, provideIcons } from '@ng-icons/core';
import {
  lucideArrowLeft,
  lucideCamera,
  lucideCircleCheck,
  lucideClipboardPaste,
  lucideInfo,
  lucidePlus,
  lucideScanLine,
  lucideShoppingCart,
  lucideTag,
  lucideTrash2,
  lucideTriangleAlert,
} from '@ng-icons/lucide';
import { HlmButtonImports } from '@spartan-ng/helm/button';
import { HlmDialogImports } from '@spartan-ng/helm/dialog';
import { HlmInputImports } from '@spartan-ng/helm/input';
import { HlmLabelImports } from '@spartan-ng/helm/label';
import { HlmTextareaImports } from '@spartan-ng/helm/textarea';
import { PasosFormulario } from '../../compartido/pasos-formulario';
import { ApiService, ErrorApi } from '../../nucleo/api.service';
import { avisos } from '../../nucleo/avisos';
import { SelectorBuscable } from '../../compartido/selector-buscable';
import { EscanerCodigos, ValidarLectura } from '../../compartido/escaner-codigos';
import { borrarBorrador, claveDeBorrador, guardarBorrador, leerBorrador } from '../../compartido/borrador';
import { SesionService } from '../../nucleo/sesion.service';
import {
  CampoDeRed,
  DATOS_POR_CATEGORIA,
  OpcionesEquipo,
  SiguienteEtiqueta,
  formatearMac,
} from './equipos.modelo';

const API = '/api/inventario/equipos';

/** Equipos que se pueden crear de una vez (EquipoService.MAXIMO_POR_LOTE) */
export const MAXIMO_POR_LOTE = 200;

/** Lo que se guarda en el dispositivo mientras se arma el lote: una recarga (o el celular cerrando la pestaña al abrir la cámara) no lo borra */
export interface BorradorLote {
  /** "nueva", el id de la compra o null: solo se recupera en el mismo contexto */
  compra: string | null;
  paso: number;
  empresaId: number | null;
  sedeId: number | null;
  fabricanteId: number | null;
  tipoActivoId: number | null;
  modeloId: number | null;
  color: string;
  dominio: string;
  sistemaOperativoId: number | null;
  osLicenciado: boolean;
  aplicaciones: number[];
  notasCondicion: string;
  filas: FilaLote[];
  camposEscaneo: CampoDeCada[];
  saltados: string[];
}

/** Lo propio de cada equipo del lote */
export type CampoDeCada = 'numeroSerie' | 'imei2' | 'macWifi' | 'macEthernet';

export type FilaLote = Record<CampoDeCada, string>;

/** Una columna de la tabla del paso 2 (las que pide la categoría del tipo de activo) */
export interface ColumnaLote {
  campo: CampoDeCada;
  titulo: string;
  obligatoria: boolean;
  mac: boolean;
  ejemplo: string;
}

export function filaVacia(): FilaLote {
  return { numeroSerie: '', imei2: '', macWifi: '', macEthernet: '' };
}

/** Una fila sin nada escrito (se descarta al pasar a revisar) */
export function estaVacia(fila: FilaLote): boolean {
  return Object.values(fila).every((valor) => !valor.trim());
}

/** Una MAC sin separadores y en mayúsculas (como Mac.normalizar del backend) */
export function normalizarMac(mac: string): string {
  return mac.replace(/[^0-9a-f]/gi, '').toUpperCase();
}

/**
 * La MAC dentro de lo leído: las etiquetas traen "AA:BB:CC:DD:EE:FF", "AABBCCDDEEFF" o "MAC: …" (sin confundir
 * las letras de "MAC" con la MAC). null si no hay una.
 */
export function extraerMac(texto: string): string | null {
  const separada = texto.match(/(?<![0-9a-z])[0-9a-f]{2}([:.\-])(?:[0-9a-f]{2}\1){4}[0-9a-f]{2}(?![0-9a-z])/i);
  const junta = texto.match(/(?<![0-9a-z])[0-9a-f]{12}(?![0-9a-z])/i);
  const mac = separada?.[0] ?? junta?.[0];
  return mac ? normalizarMac(mac) : null;
}

/** Una serie no tiene esta forma: con separadores de MAC, o 12 caracteres hexadecimales con letras y números */
function pareceMac(texto: string): boolean {
  const limpio = texto.trim();
  return (
    /^[0-9a-f]{2}([:.\-])(?:[0-9a-f]{2}\1){4}[0-9a-f]{2}$/i.test(limpio) ||
    (/^[0-9a-f]{12}$/i.test(limpio) && /[a-f]/i.test(limpio) && /\d/.test(limpio))
  );
}

/** Un dato de un equipo del lote: la fila y el campo */
export interface DatoDelLote {
  fila: number;
  campo: CampoDeCada;
}

/**
 * Lo que toca escanear: el primer dato vacío yendo equipo por equipo (su serie, luego sus MAC; después el
 * siguiente), sin los que se saltaron. Si todos están llenos, el primero de un equipo nuevo.
 */
export function siguienteDato(
  filas: FilaLote[],
  campos: CampoDeCada[],
  saltados: ReadonlySet<string>,
): DatoDelLote | null {
  if (campos.length === 0) {
    return null;
  }
  for (let fila = 0; fila < filas.length; fila++) {
    for (const campo of campos) {
      if (!filas[fila][campo].trim() && !saltados.has(`${fila}:${campo}`)) {
        return { fila, campo };
      }
    }
  }

  return { fila: filas.length, campo: campos[0] };
}

/**
 * Si lo leído sirve para ese dato, null; si no, el porqué: una serie que en realidad es la MAC (o al revés),
 * un IMEI que no tiene 15 dígitos, o algo que ya está en otro equipo del lote.
 */
export function revisarLectura(
  texto: string,
  dato: DatoDelLote,
  columna: ColumnaLote,
  filas: FilaLote[],
  movil: boolean,
): string | null {
  const limpio = texto.trim();
  const articulo = columna.mac ? 'la' : 'el';
  if (columna.mac) {
    const mac = extraerMac(limpio);
    if (!mac) {
      return `Eso no es una MAC (${limpio}): escanea ${articulo} ${columna.titulo}.`;
    }
    const enOtro = filas.findIndex((fila, i) =>
      (['macWifi', 'macEthernet'] as const).some(
        (campo) => !(i === dato.fila && campo === dato.campo) && fila[campo] && normalizarMac(fila[campo]) === mac,
      ),
    );
    if (enOtro >= 0) {
      return enOtro === dato.fila ? 'Esa MAC ya está en este equipo.' : `Esa MAC ya está en el equipo ${enOtro + 1}.`;
    }

    return null;
  }
  if (movil && !/^\d{15}$/.test(limpio)) {
    return `Eso no es un IMEI (15 dígitos): escanea ${articulo} ${columna.titulo}.`;
  }
  if (!movil && pareceMac(limpio)) {
    return `Eso parece una MAC: escanea ${articulo} ${columna.titulo}.`;
  }
  const valor = limpio.toUpperCase();
  const enOtro = filas.findIndex((fila, i) =>
    (['numeroSerie', 'imei2'] as const).some(
      (campo) => !(i === dato.fila && campo === dato.campo) && fila[campo].trim().toUpperCase() === valor,
    ),
  );
  if (enOtro >= 0) {
    const que = movil ? 'Ese IMEI' : 'Esa serie';
    return enOtro === dato.fila ? `${que} ya está en este equipo.` : `${que} ya está en el equipo ${enOtro + 1}.`;
  }

  return null;
}

/** Encabezados que se suelen copiar con las columnas de Excel ("N° de serie", "IMEI", "MAC WiFi"…): se saltan */
function esEncabezado(celdas: string[]): boolean {
  return celdas.some((celda) =>
    /^(n[°º.o]?\s*(de\s*)?)?(serie|series|imei\s*\d?|mac(\s*(wi-?fi|ethernet|lan))?)$/i.test(
      celda.trim(),
    ),
  );
}

/**
 * Lo copiado de Excel: una fila por línea y las columnas separadas por tabulador. Se quitan las líneas vacías del
 * final (Excel deja un salto de línea) y una fila de encabezados al inicio.
 */
export function leerPegado(texto: string): string[][] {
  const filas = texto
    .replace(/\r\n?/g, '\n')
    .split('\n')
    .map((linea) => linea.split('\t').map((celda) => celda.trim()));
  while (filas.length > 0 && filas[filas.length - 1].every((celda) => !celda)) {
    filas.pop();
  }
  if (filas.length > 0 && esEncabezado(filas[0])) {
    filas.shift();
  }

  return filas;
}

/**
 * Pone lo pegado en la tabla desde la fila y la columna donde se pegó (como Excel), creando las filas que falten.
 * Las MAC quedan con el formato AA:BB:CC:DD:EE:FF.
 */
export function pegarEnFilas(
  filas: FilaLote[],
  pegado: string[][],
  desdeFila: number,
  columnas: CampoDeCada[],
  desdeColumna: number,
): FilaLote[] {
  const resultado = filas.map((fila) => ({ ...fila }));
  pegado.forEach((celdas, j) => {
    const indice = desdeFila + j;
    while (resultado.length <= indice) {
      resultado.push(filaVacia());
    }
    celdas.forEach((valor, k) => {
      const campo = columnas[desdeColumna + k];
      if (campo) {
        resultado[indice][campo] =
          campo === 'macWifi' || campo === 'macEthernet' ? formatearMac(valor) : valor;
      }
    });
  });

  return resultado;
}

/**
 * Las etiquetas que tendrán los equipos del lote, desde la siguiente (OSFLAP0124 → OSFLAP0124, OSFLAP0125…), con
 * el mismo formato que el backend (al menos 4 dígitos). Vacío si no hay una etiqueta de partida.
 */
export function etiquetasDelLote(primera: string | null | undefined, cantidad: number): string[] {
  const partes = primera?.match(/^(.*?)(\d+)$/);
  if (!partes) {
    return [];
  }
  const [, prefijo, numero] = partes;

  return Array.from(
    { length: cantidad },
    (_, i) => prefijo + String(Number(numero) + i).padStart(4, '0'),
  );
}

/**
 * Qué está mal en cada fila, antes de crear: lo obligatorio vacío, MAC o IMEI 2 mal escritos, series/IMEI/MAC
 * repetidos dentro del lote y series ya registradas en el inventario.
 *
 * @param registradas series (en mayúsculas) que ya tiene algún equipo
 */
export function problemasDelLote(
  filas: FilaLote[],
  columnas: ColumnaLote[],
  registradas: Set<string>,
  movil: boolean,
): Partial<Record<CampoDeCada, string>>[] {
  const problemas = filas.map(() => ({}) as Partial<Record<CampoDeCada, string>>);
  // Valor → dónde aparece (las series y los IMEI se comparan entre sí, las MAC entre sí)
  const apariciones = new Map<string, { fila: number; campo: CampoDeCada }[]>();

  filas.forEach((fila, i) => {
    for (const columna of columnas) {
      const valor = fila[columna.campo].trim();
      if (!valor) {
        if (columna.obligatoria) {
          problemas[i][columna.campo] =
            columna.campo === 'numeroSerie'
              ? movil
                ? 'Falta el IMEI.'
                : 'Falta el número de serie.'
              : `Falta la ${columna.titulo}.`;
        }
        continue;
      }
      if (columna.mac && normalizarMac(valor).length !== 12) {
        problemas[i][columna.campo] = 'La MAC debe tener 12 caracteres hexadecimales.';
        continue;
      }
      if (columna.campo === 'imei2' && !/^\d{15}$/.test(valor)) {
        problemas[i][columna.campo] = 'El IMEI 2 tiene 15 dígitos.';
        continue;
      }
      const clave = columna.mac ? 'MAC:' + normalizarMac(valor) : 'SERIE:' + valor.toUpperCase();
      apariciones.set(clave, [
        ...(apariciones.get(clave) ?? []),
        { fila: i, campo: columna.campo },
      ]);
      if (!columna.mac && registradas.has(valor.toUpperCase())) {
        problemas[i][columna.campo] = movil
          ? 'Ese IMEI ya está registrado en el inventario.'
          : 'Ya está registrada en el inventario.';
      }
    }
  });

  for (const lugares of apariciones.values()) {
    if (lugares.length < 2) {
      continue;
    }
    const enFilas = [...new Set(lugares.map((l) => l.fila + 1))];
    for (const { fila, campo } of lugares) {
      problemas[fila][campo] ??=
        enFilas.length === 1
          ? 'Se repite en esta misma fila.'
          : `Repetido en el lote (filas ${enFilas.join(', ')}).`;
    }
  }

  return problemas;
}

/**
 * "Crear varios": los equipos de una compra en tres pasos. 1) Lo común, una sola vez (empresa, sede, modelo,
 * color, sistema...). 2) Lo de cada equipo en una tabla que se llena pegando columnas de Excel, escaneando (el
 * lector manda Enter y se salta a la fila siguiente) o a mano. 3) Revisar las etiquetas y los problemas, y crear
 * todos en una sola transacción. Con ?compra=nueva o ?compra={id} se llegó desde una compra y se vuelve a ella.
 */
@Component({
  selector: 'nx-crear-lote',
  imports: [
    DatePipe,
    SelectorBuscable,
    EscanerCodigos,
    FormsModule,
    RouterLink,
    NgIcon,
    PasosFormulario,
    HlmButtonImports,
    HlmDialogImports,
    HlmInputImports,
    HlmLabelImports,
    HlmTextareaImports,
  ],
  providers: [
    provideIcons({
      lucideArrowLeft,
      lucideCamera,
      lucideCircleCheck,
      lucideClipboardPaste,
      lucideInfo,
      lucidePlus,
      lucideScanLine,
      lucideShoppingCart,
      lucideTag,
      lucideTrash2,
      lucideTriangleAlert,
    }),
  ],
  templateUrl: './crear-lote.html',
})
export class CrearLote implements OnInit, OnDestroy {
  /** De la URL: "nueva" o el id de la compra que se estaba llenando; al terminar se vuelve a ella */
  readonly compra = input<string>();

  private readonly http = inject(ApiService);
  private readonly router = inject(Router);
  private readonly sesion = inject(SesionService);

  protected readonly nombresPasos = ['Datos comunes', 'Series de cada equipo', 'Revisar y crear'];
  protected readonly maximo = MAXIMO_POR_LOTE;

  readonly paso = signal(1);
  readonly opciones = signal<OpcionesEquipo | null>(null);
  readonly siguienteEtiqueta = signal<SiguienteEtiqueta | null>(null);
  /** Errores del paso 1 y los que responde el servidor (los de cada fila: equipos.3.numeroSerie) */
  readonly errores = signal<Record<string, string>>({});
  readonly guardando = signal(false);
  readonly comprobando = signal(false);
  /** Las etiquetas creadas: abre la ventana del final */
  readonly creadas = signal<string[] | null>(null);

  // Lo común
  readonly empresaId = signal<number | null>(null);
  readonly sedeId = signal<number | null>(null);
  readonly fabricanteId = signal<number | null>(null);
  readonly tipoActivoId = signal<number | null>(null);
  readonly modeloId = signal<number | null>(null);
  readonly color = signal('');
  readonly dominio = signal('');
  readonly sistemaOperativoId = signal<number | null>(null);
  readonly osLicenciado = signal(false);
  readonly aplicaciones = signal<Set<number>>(new Set());
  readonly notasCondicion = signal('');

  // Lo de cada equipo
  readonly filas = signal<FilaLote[]>([filaVacia()]);
  readonly textoPegado = signal('');
  /** Series del lote que ya tiene algún equipo (en mayúsculas), comprobadas al pasar a revisar */
  readonly registradas = signal<Set<string>>(new Set());

  /** Cascada del formulario individual: fabricante → tipos que fabrica → modelos de ese fabricante y tipo */
  readonly tiposDelFabricante = computed(() => {
    const opciones = this.opciones();
    const fabricante = opciones?.fabricantes.find((f) => f.id === this.fabricanteId());

    return fabricante
      ? (opciones?.tiposActivo ?? []).filter((t) => fabricante.tipoActivoIds.includes(t.id))
      : [];
  });
  readonly modelosDisponibles = computed(() =>
    (this.opciones()?.modelos ?? []).filter(
      (m) => m.fabricanteId === this.fabricanteId() && m.tipoActivoId === this.tipoActivoId(),
    ),
  );

  /** Sin tipo se piden los datos de una computadora (como el backend) */
  readonly categoria = computed(
    () =>
      this.opciones()?.tiposActivo.find((t) => t.id === this.tipoActivoId())?.categoria ??
      'COMPUTO',
  );
  readonly datosDeLaCategoria = computed(() => DATOS_POR_CATEGORIA[this.categoria()]);
  /** Dominio, MAC WiFi y sistema operativo solo son obligatorios en una computadora */
  readonly esComputadora = computed(() => this.categoria() === 'COMPUTO');
  readonly esMovil = computed(() => this.categoria() === 'MOVIL');

  lleva(campo: CampoDeRed): boolean {
    return this.datosDeLaCategoria().campos.includes(campo);
  }

  readonly columnas = computed<ColumnaLote[]>(() => {
    const movil = this.esMovil();
    const columnas: ColumnaLote[] = [
      {
        campo: 'numeroSerie',
        titulo: movil ? 'IMEI 1' : 'N° de serie',
        obligatoria: true,
        mac: false,
        ejemplo: movil ? '15 dígitos' : 'PF3ABC12',
      },
    ];
    if (movil) {
      columnas.push({
        campo: 'imei2',
        titulo: 'IMEI 2',
        obligatoria: false,
        mac: false,
        ejemplo: 'Si es doble SIM',
      });
    }
    if (this.lleva('macWifi')) {
      columnas.push({
        campo: 'macWifi',
        titulo: 'MAC WiFi',
        obligatoria: this.esComputadora(),
        mac: true,
        ejemplo: 'AA:BB:CC:DD:EE:FF',
      });
    }
    if (this.lleva('macEthernet')) {
      columnas.push({
        campo: 'macEthernet',
        titulo: 'MAC Ethernet',
        obligatoria: false,
        mac: true,
        ejemplo: 'AA:BB:CC:DD:EE:FF',
      });
    }

    return columnas;
  });

  readonly problemas = computed(() => {
    const problemas = problemasDelLote(
      this.filas(),
      this.columnas(),
      this.registradas(),
      this.esMovil(),
    );
    // Lo que respondió el servidor, si no se ve ya otro problema en esa celda
    const errores = this.errores();
    problemas.forEach((deLaFila, i) => {
      for (const columna of this.columnas()) {
        deLaFila[columna.campo] ??= errores[`equipos.${i}.${columna.campo}`];
        if (!deLaFila[columna.campo]) {
          delete deLaFila[columna.campo];
        }
      }
    });

    return problemas;
  });
  tieneProblemas(fila: number): boolean {
    return Object.keys(this.problemas()[fila] ?? {}).length > 0;
  }

  readonly filasConProblemas = computed(
    () => this.problemas().filter((p) => Object.keys(p).length > 0).length,
  );
  /** Errores del servidor que no son de una fila (lo común): se corrigen en el paso 1 */
  readonly erroresComunes = computed(() =>
    Object.entries(this.errores()).filter(([campo]) => !campo.startsWith('equipos.')),
  );

  readonly etiquetas = computed(() =>
    etiquetasDelLote(this.siguienteEtiqueta()?.etiqueta, this.filas().length),
  );

  readonly nombreDe = {
    empresa: () => this.opciones()?.empresas.find((e) => e.id === this.empresaId())?.nombre ?? '—',
    sede: () => this.opciones()?.sedes.find((s) => s.id === this.sedeId())?.nombre ?? '—',
    modelo: () => {
      const fabricante =
        this.opciones()?.fabricantes.find((f) => f.id === this.fabricanteId())?.nombre ?? '';
      const tipo =
        this.opciones()?.tiposActivo.find((t) => t.id === this.tipoActivoId())?.nombre ?? '';
      const modelo = this.opciones()?.modelos.find((m) => m.id === this.modeloId())?.nombre ?? '';
      return `${tipo} ${fabricante} ${modelo}`.trim() || '—';
    },
    sistema: () =>
      this.opciones()?.sistemasOperativos.find((s) => s.id === this.sistemaOperativoId())?.nombre ??
      null,
    aplicaciones: () =>
      (this.opciones()?.aplicaciones ?? [])
        .filter((a) => this.aplicaciones().has(a.id))
        .map((a) => a.nombre)
        .join(', '),
  };

  /** Desde una compra en edición se vuelve a ella; si no, se registra una compra nueva */
  readonly compraEnEdicion = computed(() => {
    const compra = this.compra();
    return compra && compra !== 'nueva' ? compra : null;
  });
  readonly puedeRegistrarCompra = computed(() =>
    this.sesion.puede(
      this.compraEnEdicion() ? 'operaciones.compras.editar' : 'operaciones.compras.crear',
    ),
  );

  constructor() {
    // Vista previa de la primera etiqueta cuando hay empresa y tipo
    effect(() => {
      this.empresaId();
      this.tipoActivoId();
      untracked(() => this.actualizarSiguienteEtiqueta());
    });
    // Cada cambio (cada lectura del escáner incluida) queda guardado en el dispositivo
    effect(() => {
      this.datosDelBorrador();
      untracked(() => this.guardarLuego());
    });
  }

  async ngOnInit(): Promise<void> {
    try {
      this.opciones.set(await this.http.get<OpcionesEquipo>(`${API}/opciones`));
    } catch (error) {
      avisos.error(error);
    }
    // Recién con las opciones se sabe qué columnas lleva el tipo: entonces se recupera lo avanzado
    this.recuperarBorrador();
    this.listo = true;
    window.addEventListener('pagehide', this.alOcultar);
    document.addEventListener('visibilitychange', this.alOcultar);
  }

  ngOnDestroy(): void {
    window.removeEventListener('pagehide', this.alOcultar);
    document.removeEventListener('visibilitychange', this.alOcultar);
    clearTimeout(this.espera);
    this.guardarBorradorAhora();
  }

  // ── Borrador: lo avanzado sobrevive a una recarga

  private readonly claveBorrador = claveDeBorrador('equipos-lote', this.sesion.usuario()?.id);
  /** Cuándo se recuperó lo avanzado (para el aviso con "Empezar de cero") */
  readonly recuperadoEn = signal<string | null>(null);
  /** Hasta recuperar el borrador no se guarda nada (si no, se pisaría con el formulario vacío) */
  private listo = false;
  private terminado = false;
  private espera?: ReturnType<typeof setTimeout>;
  private readonly alOcultar = () => {
    if (document.visibilityState === 'hidden' || !document.visibilityState) {
      clearTimeout(this.espera);
      this.guardarBorradorAhora();
    }
  };

  private readonly datosDelBorrador = computed<BorradorLote>(() => ({
    compra: this.compra() ?? null,
    paso: this.paso(),
    empresaId: this.empresaId(),
    sedeId: this.sedeId(),
    fabricanteId: this.fabricanteId(),
    tipoActivoId: this.tipoActivoId(),
    modeloId: this.modeloId(),
    color: this.color(),
    dominio: this.dominio(),
    sistemaOperativoId: this.sistemaOperativoId(),
    osLicenciado: this.osLicenciado(),
    aplicaciones: [...this.aplicaciones()],
    notasCondicion: this.notasCondicion(),
    filas: this.filas(),
    camposEscaneo: this.camposEscaneo(),
    saltados: [...this.saltados()],
  }));

  private guardarLuego(): void {
    clearTimeout(this.espera);
    this.espera = setTimeout(() => this.guardarBorradorAhora(), 400);
  }

  private guardarBorradorAhora(): void {
    if (!this.listo || this.terminado) {
      return;
    }
    const datos = this.datosDelBorrador();
    const algoEscrito =
      datos.empresaId || datos.fabricanteId || datos.color.trim() || datos.filas.some((fila) => !estaVacia(fila));
    if (algoEscrito) {
      guardarBorrador(this.claveBorrador, datos);
    } else {
      borrarBorrador(this.claveBorrador);
    }
  }

  private recuperarBorrador(): void {
    const borrador = leerBorrador<BorradorLote>(this.claveBorrador);
    const b = borrador?.datos;
    if (!borrador || !b || b.compra !== (this.compra() ?? null)) {
      return;
    }
    this.empresaId.set(b.empresaId);
    this.sedeId.set(b.sedeId);
    this.fabricanteId.set(b.fabricanteId);
    this.tipoActivoId.set(b.tipoActivoId);
    this.modeloId.set(b.modeloId);
    this.color.set(b.color ?? '');
    this.dominio.set(b.dominio ?? '');
    this.sistemaOperativoId.set(b.sistemaOperativoId);
    this.osLicenciado.set(!!b.osLicenciado);
    this.aplicaciones.set(new Set(b.aplicaciones ?? []));
    this.notasCondicion.set(b.notasCondicion ?? '');
    this.filas.set(b.filas?.length ? b.filas.map((fila) => ({ ...filaVacia(), ...fila })) : [filaVacia()]);
    // Las columnas ya son las del tipo recuperado: lo elegido para escanear se pone encima
    const columnas = this.columnas().map((columna) => columna.campo);
    this.camposEscaneo();
    const campos = (b.camposEscaneo ?? []).filter((campo) => columnas.includes(campo));
    if (campos.length) {
      this.camposEscaneo.set(campos);
    }
    this.saltados.set(new Set(b.saltados ?? []));
    // Al paso 3 se vuelve por el 2: hay que comprobar las series otra vez
    this.paso.set(Math.min(2, Math.max(1, b.paso)));
    this.recuperadoEn.set(borrador.guardadoEn);
  }

  /** Borra lo avanzado y empieza un lote nuevo */
  empezarDeCero(): void {
    borrarBorrador(this.claveBorrador);
    this.recuperadoEn.set(null);
    this.empresaId.set(null);
    this.sedeId.set(null);
    this.fabricanteId.set(null);
    this.tipoActivoId.set(null);
    this.modeloId.set(null);
    this.color.set('');
    this.dominio.set('');
    this.sistemaOperativoId.set(null);
    this.osLicenciado.set(false);
    this.aplicaciones.set(new Set());
    this.notasCondicion.set('');
    this.filas.set([filaVacia()]);
    this.registradas.set(new Set());
    this.errores.set({});
    this.olvidarEscaneo();
    this.irAPaso(1);
  }

  private actualizarSiguienteEtiqueta(): void {
    const empresaId = this.empresaId();
    const tipoActivoId = this.tipoActivoId();
    if (!empresaId || !tipoActivoId) {
      this.siguienteEtiqueta.set(null);
      return;
    }
    this.http
      .get<SiguienteEtiqueta>(`${API}/siguiente-etiqueta`, { empresaId, tipoActivoId })
      .then((s) => this.siguienteEtiqueta.set(s))
      .catch(() => this.siguienteEtiqueta.set(null));
  }

  // ── Paso 1: lo común

  elegirFabricante(valor: string): void {
    this.fabricanteId.set(valor ? Number(valor) : null);
    this.tipoActivoId.set(null);
    this.modeloId.set(null);
  }

  /** Al cambiar de tipo, lo que la nueva categoría no lleva se limpia (como el formulario individual) */
  elegirTipo(valor: string): void {
    this.tipoActivoId.set(valor ? Number(valor) : null);
    this.modeloId.set(null);
    if (!this.lleva('dominio')) {
      this.dominio.set('');
    }
    if (!this.lleva('sistemaOperativo')) {
      this.sistemaOperativoId.set(null);
      this.osLicenciado.set(false);
    }
    if (!this.lleva('aplicaciones')) {
      this.aplicaciones.set(new Set());
    }
    const campos = this.columnas().map((c) => c.campo);
    this.filas.update((filas) =>
      filas.map((fila) => ({
        numeroSerie: fila.numeroSerie,
        imei2: campos.includes('imei2') ? fila.imei2 : '',
        macWifi: campos.includes('macWifi') ? fila.macWifi : '',
        macEthernet: campos.includes('macEthernet') ? fila.macEthernet : '',
      })),
    );
  }

  alternarAplicacion(id: number): void {
    this.aplicaciones.update((actuales) => {
      const nuevas = new Set(actuales);
      nuevas.has(id) ? nuevas.delete(id) : nuevas.add(id);
      return nuevas;
    });
  }

  error(campo: string): string | undefined {
    return this.errores()[campo];
  }

  /** Lo obligatorio del paso 1, con las mismas reglas del alta individual */
  private erroresDelPaso1(): Record<string, string> {
    const errores: Record<string, string> = {};
    const requeridos: [string, unknown, string][] = [
      ['empresaId', this.empresaId(), 'Elige la empresa.'],
      ['sedeId', this.sedeId(), 'Elige la sede.'],
      ['fabricanteId', this.fabricanteId(), 'Elige el fabricante.'],
      ['tipoActivoId', this.tipoActivoId(), 'Elige el tipo de activo.'],
      ['modeloId', this.modeloId(), 'Elige el modelo.'],
      ['color', this.color().trim(), 'Escribe el color.'],
    ];
    if (this.esComputadora()) {
      requeridos.push(
        ['dominio', this.dominio().trim(), 'Escribe el dominio.'],
        ['sistemaOperativoId', this.sistemaOperativoId(), 'Elige el sistema operativo.'],
      );
    }
    for (const [campo, valor, mensaje] of requeridos) {
      if (!valor) {
        errores[campo] = mensaje;
      }
    }

    return errores;
  }

  // ── Paso 2: lo de cada equipo

  idCelda(fila: number, columna: number): string {
    return `lote-celda-${fila}-${columna}`;
  }

  private enfocar(fila: number, columna: number): void {
    setTimeout(() => {
      const celda = document.getElementById(this.idCelda(fila, columna)) as HTMLInputElement | null;
      celda?.focus();
      celda?.select();
    });
  }

  cambiarCelda(
    indice: number,
    campo: CampoDeCada,
    valor: string,
    entrada?: HTMLInputElement,
  ): void {
    const limpio = campo === 'macWifi' || campo === 'macEthernet' ? formatearMac(valor) : valor;
    if (entrada && entrada.value !== limpio) {
      entrada.value = limpio;
    }
    this.filas.update((filas) =>
      filas.map((fila, i) => (i === indice ? { ...fila, [campo]: limpio } : fila)),
    );
    this.quitarError(`equipos.${indice}.${campo}`);
  }

  private quitarError(clave: string): void {
    if (clave in this.errores()) {
      this.errores.update(({ [clave]: _, ...resto }) => resto);
    }
  }

  // ── Escanear con la cámara, equipo por equipo: su serie, luego su MAC (las elegidas), y el siguiente

  readonly escaneando = signal(false);
  /** Qué se escanea de cada equipo: por defecto lo obligatorio (serie y, en computadoras, la MAC WiFi) */
  readonly camposEscaneo = linkedSignal<CampoDeCada[]>(() =>
    this.columnas()
      .filter((columna) => columna.obligatoria)
      .map((columna) => columna.campo),
  );
  /** Las columnas elegidas, en el orden en que se piden */
  readonly columnasEscaneo = computed(() =>
    this.columnas().filter((columna) => this.camposEscaneo().includes(columna.campo)),
  );
  /** Los datos que la persona saltó (el equipo no los tiene), como "fila:campo" */
  private readonly saltados = signal<ReadonlySet<string>>(new Set());
  /** Lo hecho al escanear, para deshacer lo último */
  private readonly historial = signal<{ dato: DatoDelLote; salto: boolean }[]>([]);

  /** Lo que toca escanear ahora */
  readonly datoActual = computed(() => {
    const dato = siguienteDato(
      this.filas(),
      this.columnasEscaneo().map((columna) => columna.campo),
      this.saltados(),
    );
    return dato && dato.fila < MAXIMO_POR_LOTE ? dato : null;
  });
  private readonly columnaActual = computed(() => {
    const dato = this.datoActual();
    return dato ? this.columnas().find((columna) => columna.campo === dato.campo) : undefined;
  });

  readonly instruccionEscaneo = computed(() => {
    const dato = this.datoActual();
    const columna = this.columnaActual();
    if (!dato || !columna) {
      return { texto: `Llegaste al máximo de ${MAXIMO_POR_LOTE} equipos: pulsa Terminar.` };
    }
    const elegidas = this.columnasEscaneo();
    const posicion = elegidas.findIndex((c) => c.campo === dato.campo) + 1;
    return {
      antes: `Equipo ${dato.fila + 1}${elegidas.length > 1 ? ` · dato ${posicion} de ${elegidas.length}` : ''}`,
      texto: `Escanea ${columna.mac ? 'la' : 'el'} ${columna.titulo}`,
    };
  });
  readonly puedeSaltarDato = computed(() => this.columnaActual()?.obligatoria === false);
  readonly puedeDeshacerEscaneo = computed(() => this.historial().length > 0);

  /** "primero el N° de serie y luego la MAC WiFi": para explicar el orden antes de abrir la cámara */
  readonly ordenEscaneo = computed(() => {
    const nombres = this.columnasEscaneo().map((c) => `${c.mac ? 'la' : 'el'} ${c.titulo}`);
    if (nombres.length <= 1) {
      return nombres[0] ?? '';
    }
    return `primero ${nombres.slice(0, -1).join(', ')} y luego ${nombres[nombres.length - 1]}`;
  });

  seEscanea(campo: CampoDeCada): boolean {
    return this.camposEscaneo().includes(campo);
  }

  /** Su número en el orden del escaneo (1, 2…), o 0 si no se escanea */
  ordenDe(campo: CampoDeCada): number {
    return this.columnasEscaneo().findIndex((columna) => columna.campo === campo) + 1;
  }

  /** Agrega o quita un dato del escaneo; siempre queda al menos uno */
  alternarCampoEscaneo(campo: CampoDeCada): void {
    const actuales = this.camposEscaneo();
    if (actuales.includes(campo)) {
      if (actuales.length > 1) {
        this.camposEscaneo.set(actuales.filter((c) => c !== campo));
      }
    } else {
      this.camposEscaneo.set([...actuales, campo]);
    }
  }

  abrirCamara(): void {
    this.historial.set([]);
    this.escaneando.set(true);
  }

  readonly validarLectura: ValidarLectura = (texto) => {
    const dato = this.datoActual();
    const columna = this.columnaActual();
    if (!dato || !columna) {
      return `Se pueden crear hasta ${MAXIMO_POR_LOTE} equipos a la vez.`;
    }
    return revisarLectura(texto, dato, columna, this.filas(), this.esMovil());
  };

  /** Lo leído (ya revisado) va al dato que toca; si es de un equipo nuevo, se agrega la fila */
  escaneado(texto: string): void {
    const dato = this.datoActual();
    const columna = this.columnaActual();
    if (!dato || !columna) {
      return;
    }
    if (dato.fila >= this.filas().length) {
      this.filas.update((filas) => [...filas, filaVacia()]);
    }
    const valor = columna.mac ? (extraerMac(texto) ?? texto) : texto.trim();
    this.cambiarCelda(dato.fila, dato.campo, valor);
    this.historial.update((historial) => [...historial, { dato, salto: false }]);
  }

  /** Este equipo no tiene ese dato (solo los que no son obligatorios): se pasa al siguiente */
  saltarDato(): void {
    const dato = this.datoActual();
    if (!dato || !this.puedeSaltarDato()) {
      return;
    }
    this.saltados.update((saltados) => new Set(saltados).add(`${dato.fila}:${dato.campo}`));
    this.historial.update((historial) => [...historial, { dato, salto: true }]);
  }

  /** Borra lo último que se leyó (o se saltó): vuelve a pedirse */
  deshacerEscaneo(): void {
    const ultimo = this.historial().at(-1);
    if (!ultimo) {
      return;
    }
    this.historial.update((historial) => historial.slice(0, -1));
    const { fila, campo } = ultimo.dato;
    if (ultimo.salto) {
      this.saltados.update((saltados) => {
        const quedan = new Set(saltados);
        quedan.delete(`${fila}:${campo}`);
        return quedan;
      });
      return;
    }
    if (fila < this.filas().length) {
      this.cambiarCelda(fila, campo, '');
    }
  }

  /** Al mover o reemplazar filas, lo saltado y el historial ya no corresponden */
  private olvidarEscaneo(): void {
    this.saltados.set(new Set());
    this.historial.set([]);
  }

  /** Si el equipo ya tiene todo lo obligatorio (para la marca de cada tarjeta) */
  completa(indice: number): boolean {
    const fila = this.filas()[indice];
    return this.columnas().every((columna) => !columna.obligatoria || !!fila[columna.campo].trim());
  }

  /** Las columnas de la lista en pantallas anchas: #, un dato por columna y quitar */
  readonly plantillaColumnas = computed(
    () => `2rem repeat(${this.columnas().length}, minmax(0, 1fr)) 2.25rem`,
  );

  /**
   * Enter (lo manda la pistola lectora al final de cada lectura): al siguiente dato del mismo equipo y, después
   * del último, al primero del equipo siguiente. Así la pistola también va serie → MAC → siguiente equipo.
   */
  siguienteCelda(evento: Event, fila: number, columna: number): void {
    evento.preventDefault();
    if (columna < this.columnas().length - 1) {
      this.enfocar(fila, columna + 1);
      return;
    }
    if (fila === this.filas().length - 1) {
      if (this.filas().length >= MAXIMO_POR_LOTE) {
        avisos.error(`Se pueden crear hasta ${MAXIMO_POR_LOTE} equipos a la vez.`);
        return;
      }
      this.filas.update((filas) => [...filas, filaVacia()]);
    }
    this.enfocar(fila + 1, 0);
  }

  /** Pegar varias celdas de Excel en una celda llena la tabla desde ahí; un solo valor se pega como siempre */
  pegarEnCelda(evento: ClipboardEvent, fila: number, columna: number): void {
    const texto = evento.clipboardData?.getData('text/plain') ?? '';
    if (!/[\t\n]/.test(texto.replace(/[\r\n]+$/, ''))) {
      return;
    }
    evento.preventDefault();
    this.pegar(leerPegado(texto), fila, columna);
  }

  /** El área "Pegar desde Excel": reemplaza la tabla con lo pegado */
  armarDesdeTexto(): void {
    const pegado = leerPegado(this.textoPegado());
    if (pegado.length === 0) {
      avisos.error('Pega primero las columnas copiadas de Excel.');
      return;
    }
    this.filas.set([]);
    this.pegar(pegado, 0, 0);
    this.textoPegado.set('');
  }

  private pegar(pegado: string[][], fila: number, columna: number): void {
    let filas = pegarEnFilas(
      this.filas(),
      pegado,
      fila,
      this.columnas().map((c) => c.campo),
      columna,
    );
    if (filas.length > MAXIMO_POR_LOTE) {
      avisos.error(
        `Se pueden crear hasta ${MAXIMO_POR_LOTE} equipos a la vez: se tomaron las primeras ${MAXIMO_POR_LOTE} filas.`,
      );
      filas = filas.slice(0, MAXIMO_POR_LOTE);
    }
    this.filas.set(filas.length ? filas : [filaVacia()]);
    this.limpiarErroresDeFilas();
    this.olvidarEscaneo();
    avisos.exito(`Se pegaron ${pegado.length} ${pegado.length === 1 ? 'fila' : 'filas'}.`);
  }

  agregarFila(): void {
    if (this.filas().length >= MAXIMO_POR_LOTE) {
      avisos.error(`Se pueden crear hasta ${MAXIMO_POR_LOTE} equipos a la vez.`);
      return;
    }
    this.filas.update((filas) => [...filas, filaVacia()]);
    this.enfocar(this.filas().length - 1, 0);
  }

  quitarFila(indice: number): void {
    this.filas.update((filas) => {
      const quedan = filas.filter((_, i) => i !== indice);
      return quedan.length ? quedan : [filaVacia()];
    });
    this.limpiarErroresDeFilas();
    this.olvidarEscaneo();
  }

  /** Al cambiar las filas de lugar, los errores del servidor por fila ya no corresponden */
  private limpiarErroresDeFilas(): void {
    this.errores.update((errores) =>
      Object.fromEntries(
        Object.entries(errores).filter(([campo]) => !campo.startsWith('equipos.')),
      ),
    );
  }

  // ── Navegación entre pasos

  async siguiente(): Promise<void> {
    if (this.paso() === 1) {
      const errores = this.erroresDelPaso1();
      this.errores.set(errores);
      if (Object.keys(errores).length > 0) {
        avisos.error('Completa los datos marcados.');
        return;
      }
      if (this.siguienteEtiqueta()?.aviso) {
        avisos.error(this.siguienteEtiqueta()!.aviso!);
        return;
      }
      this.irAPaso(2);
      this.enfocar(0, 0);
      return;
    }

    if (this.paso() === 2) {
      const llenas = this.filas().filter((fila) => !estaVacia(fila));
      if (llenas.length === 0) {
        avisos.error(
          this.esMovil()
            ? 'Escribe, pega o escanea al menos un IMEI.'
            : 'Escribe, pega o escanea al menos un número de serie.',
        );
        return;
      }
      if (llenas.length !== this.filas().length) {
        this.filas.set(llenas);
        this.limpiarErroresDeFilas();
      }
      await this.comprobarSeries();
      this.actualizarSiguienteEtiqueta();
      this.irAPaso(3);
    }
  }

  irAPaso(paso: number): void {
    this.paso.set(paso);
    window.scrollTo({ top: 0, behavior: 'smooth' });
  }

  /** Marca las series que ya tiene algún equipo (el backend lo vuelve a validar al crear) */
  private async comprobarSeries(): Promise<void> {
    const series = this.filas()
      .flatMap((fila) => [fila.numeroSerie.trim(), fila.imei2.trim()])
      .filter((serie) => serie);
    this.comprobando.set(true);
    try {
      const { registradas } = await this.http.post<{ registradas: string[] }>(
        `${API}/series-registradas`,
        { series },
      );
      this.registradas.set(new Set(registradas.map((serie) => serie.trim().toUpperCase())));
    } catch {
      // Sin la comprobación se sigue: al crear, el servidor la hace igual
      this.registradas.set(new Set());
    } finally {
      this.comprobando.set(false);
    }
  }

  // ── Paso 3: crear

  async crear(): Promise<void> {
    if (this.filasConProblemas() > 0) {
      avisos.error('Corrige las filas marcadas en rojo antes de crear.');
      return;
    }
    this.guardando.set(true);
    const datos = {
      empresaId: this.empresaId(),
      sedeId: this.sedeId(),
      fabricanteId: this.fabricanteId(),
      tipoActivoId: this.tipoActivoId(),
      modeloId: this.modeloId(),
      color: this.color(),
      dominio: this.lleva('dominio') ? this.dominio() : '',
      sistemaOperativoId: this.lleva('sistemaOperativo') ? this.sistemaOperativoId() : null,
      osLicenciado: this.lleva('sistemaOperativo') && this.osLicenciado(),
      aplicaciones: this.lleva('aplicaciones') ? [...this.aplicaciones()] : [],
      notasCondicion: this.notasCondicion(),
      equipos: this.filas().map((fila) => ({
        numeroSerie: fila.numeroSerie.trim(),
        imei2: this.esMovil() ? fila.imei2.trim() : '',
        macWifi: this.lleva('macWifi') ? fila.macWifi : '',
        macEthernet: this.lleva('macEthernet') ? fila.macEthernet : '',
      })),
    };

    try {
      const { etiquetas } = await this.http.post<{ etiquetas: string[] }>(`${API}/lote`, datos);
      this.errores.set({});
      // Ya se crearon: lo avanzado no se vuelve a ofrecer (salvo que se arme otro lote)
      this.terminado = true;
      clearTimeout(this.espera);
      borrarBorrador(this.claveBorrador);
      this.recuperadoEn.set(null);
      this.creadas.set(etiquetas);
    } catch (error) {
      const errorApi = ErrorApi.desde(error);
      if (errorApi.estado === 422) {
        this.errores.set(errorApi.errores);
        avisos.error('No se creó ningún equipo: corrige lo marcado y vuelve a intentarlo.');
      } else {
        avisos.error(errorApi);
      }
    } finally {
      this.guardando.set(false);
    }
  }

  /** "OSFLAP0124 … OSFLAP0173" (o la única) */
  rango(etiquetas: string[]): string {
    return etiquetas.length === 1
      ? etiquetas[0]
      : `${etiquetas[0]} … ${etiquetas[etiquetas.length - 1]}`;
  }

  // ── Al terminar

  /** A la compra (nueva o la que se editaba) con estos equipos ya agregados */
  registrarCompra(): void {
    const agregar = (this.creadas() ?? []).join(',');
    const compra = this.compraEnEdicion();
    this.router.navigate(
      compra ? ['/operaciones/compras', compra, 'editar'] : ['/operaciones/compras/nueva'],
      { queryParams: { agregar } },
    );
  }

  /** Uno: su ficha. Varios: el listado con su modelo y empresa */
  verEquipos(): void {
    const etiquetas = this.creadas() ?? [];
    if (etiquetas.length === 1) {
      this.router.navigate(['/inventario/equipos', etiquetas[0]]);
      return;
    }
    this.router.navigate(['/inventario/equipos'], {
      queryParams: { modeloId: this.modeloId(), empresaId: this.empresaId() },
    });
  }

  /** Otro lote con los mismos datos comunes (se pueden cambiar en el paso 1) */
  crearOtroLote(): void {
    this.terminado = false;
    this.creadas.set(null);
    this.filas.set([filaVacia()]);
    this.registradas.set(new Set());
    this.errores.set({});
    this.actualizarSiguienteEtiqueta();
    this.irAPaso(1);
  }

  /** De vuelta a la compra sin agregar nada (su borrador se recupera) */
  volverALaCompra(): void {
    const compra = this.compraEnEdicion();
    this.router.navigate(
      compra ? ['/operaciones/compras', compra, 'editar'] : ['/operaciones/compras/nueva'],
      { queryParams: { agregar: '' } },
    );
  }
}
