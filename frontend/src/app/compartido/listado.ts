import { signal } from '@angular/core';
import { Pagina } from '../nucleo/api.service';

/** Pantalla de celular: ahí el listado crece al bajar en vez de cambiar de página (como una app) */
export function enCelular(): boolean {
  return (
    typeof window !== 'undefined' &&
    typeof window.matchMedia === 'function' &&
    window.matchMedia('(max-width: 767px)').matches
  );
}

/**
 * Estado de un listado paginado en el servidor: búsqueda (con espera mientras se escribe),
 * página actual, orden por columna y modo papelera. Cada pantalla le da la función que trae la
 * página; el orden va al servidor como "columna" o "-columna" (descendente).
 * En el celular, pedir la página siguiente la agrega debajo de lo que ya se ve ("cargar más").
 */
export class ListadoServidor<T> {
  readonly filas = signal<T[]>([]);
  readonly pagina = signal(1);
  readonly ultimaPagina = signal(1);
  readonly total = signal(0);
  readonly busqueda = signal('');
  /** "" = el orden por defecto de la pantalla; "etiqueta" o "-etiqueta" */
  readonly orden = signal('');
  readonly cargando = signal(false);

  private espera?: ReturnType<typeof setTimeout>;
  private pedidoActual = 0;
  /** Ya trajo datos alguna vez (refrescar no despierta listados que la pantalla no usó, como la papelera) */
  readonly yaCargo = signal(false);
  /** Las filas en pantalla vienen de varias páginas seguidas (desde la 1 hasta "pagina") */
  private acumulado = false;
  /** La página que pide la URL (?pagina=3): la primera carga va a ella en vez de a la 1 */
  private paginaPendiente: number | null = null;

  constructor(
    private readonly traer: (busqueda: string, pagina: number, orden: string) => Promise<Pagina<T>>,
  ) {}

  /** La primera carga abre esta página (la que traía el enlace) aunque la pantalla pida la 1 */
  restaurarPagina(pagina: number): void {
    this.paginaPendiente = pagina;
  }

  /**
   * @param enSilencio sin indicador de carga (al volver de un detalle: la tabla no parpadea)
   * @param agregar    suma las filas debajo de las que ya hay (cargar más) en vez de reemplazarlas
   */
  async cargar(pagina = this.pagina(), enSilencio = false, agregar = false): Promise<void> {
    if (this.paginaPendiente !== null) {
      if (!this.yaCargo() && pagina === 1 && !agregar) {
        pagina = this.paginaPendiente;
      }
      this.paginaPendiente = null;
    }
    const pedido = ++this.pedidoActual;
    if (!enSilencio) {
      this.cargando.set(true);
    }

    try {
      const resultado = await this.traer(this.busqueda(), pagina, this.orden());

      // Si llegó otro pedido mientras tanto (se siguió escribiendo), este se descarta
      if (pedido !== this.pedidoActual) {
        return;
      }

      this.filas.set(agregar ? [...this.filas(), ...resultado.datos] : resultado.datos);
      this.acumulado = agregar || (this.acumulado && enSilencio && pagina > 1);
      this.pagina.set(resultado.pagina);
      this.ultimaPagina.set(resultado.ultimaPagina);
      this.total.set(resultado.total);
      this.yaCargo.set(true);
    } finally {
      if (pedido === this.pedidoActual) {
        this.cargando.set(false);
      }
    }
  }

  /** Busca 300 ms después de la última tecla, desde la página 1. */
  buscar(texto: string): void {
    this.busqueda.set(texto);
    clearTimeout(this.espera);
    this.espera = setTimeout(() => this.cargar(1), 300);
  }

  /** Ascendente, luego descendente y luego el orden por defecto; vuelve a la página 1. */
  ordenarPor(columna: string): void {
    const actual = this.orden();
    this.orden.set(actual === columna ? '-' + columna : actual === '-' + columna ? '' : columna);
    this.cargar(1);
  }

  /**
   * Vuelve a traer la página en la que está, con su búsqueda y orden, sin indicador de carga. Si en
   * el celular se cargaron varias páginas, las vuelve a traer todas (así no se pierde lo que se veía).
   */
  async refrescar(): Promise<void> {
    if (!this.yaCargo()) {
      return;
    }
    if (this.acumulado && this.pagina() > 1) {
      const hasta = this.pagina();
      await this.cargar(1, true);
      for (let pagina = 2; pagina <= hasta && pagina <= this.ultimaPagina(); pagina++) {
        await this.cargar(pagina, true, true);
      }
      return;
    }
    await this.cargar(this.pagina(), true);
  }

  irA(pagina: number): void {
    if (pagina < 1 || pagina > this.ultimaPagina()) {
      return;
    }
    // En el celular, la página siguiente se agrega debajo (si ya se está cargando, se espera)
    if (enCelular() && pagina === this.pagina() + 1) {
      if (!this.cargando()) {
        this.cargar(pagina, false, true);
      }
      return;
    }
    this.cargar(pagina);
  }
}
