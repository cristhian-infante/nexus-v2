import { signal } from '@angular/core';
import { Pagina } from '../nucleo/api.service';

/**
 * Estado de un listado paginado en el servidor: búsqueda (con espera mientras se escribe),
 * página actual, orden por columna y modo papelera. Cada pantalla le da la función que trae la
 * página; el orden va al servidor como "columna" o "-columna" (descendente).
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
  private cargado = false;

  constructor(private readonly traer: (busqueda: string, pagina: number, orden: string) => Promise<Pagina<T>>) {}

  /** @param enSilencio sin indicador de carga (al volver de un detalle: la tabla no parpadea) */
  async cargar(pagina = this.pagina(), enSilencio = false): Promise<void> {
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

      this.filas.set(resultado.datos);
      this.pagina.set(resultado.pagina);
      this.ultimaPagina.set(resultado.ultimaPagina);
      this.total.set(resultado.total);
      this.cargado = true;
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

  /** Vuelve a traer la página en la que está, con su búsqueda y orden, sin indicador de carga. */
  async refrescar(): Promise<void> {
    if (this.cargado) {
      await this.cargar(this.pagina(), true);
    }
  }

  irA(pagina: number): void {
    if (pagina >= 1 && pagina <= this.ultimaPagina()) {
      this.cargar(pagina);
    }
  }
}
