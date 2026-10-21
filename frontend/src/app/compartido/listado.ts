import { signal } from '@angular/core';
import { Pagina } from '../nucleo/api.service';

/**
 * Estado de un listado paginado en el servidor: búsqueda (con espera mientras se escribe),
 * página actual y modo papelera. Cada pantalla le da la función que trae la página.
 */
export class ListadoServidor<T> {
  readonly filas = signal<T[]>([]);
  readonly pagina = signal(1);
  readonly ultimaPagina = signal(1);
  readonly total = signal(0);
  readonly busqueda = signal('');
  readonly cargando = signal(false);

  private espera?: ReturnType<typeof setTimeout>;
  private pedidoActual = 0;

  constructor(private readonly traer: (busqueda: string, pagina: number) => Promise<Pagina<T>>) {}

  async cargar(pagina = this.pagina()): Promise<void> {
    const pedido = ++this.pedidoActual;
    this.cargando.set(true);

    try {
      const resultado = await this.traer(this.busqueda(), pagina);

      // Si llegó otro pedido mientras tanto (se siguió escribiendo), este se descarta
      if (pedido !== this.pedidoActual) {
        return;
      }

      this.filas.set(resultado.datos);
      this.pagina.set(resultado.pagina);
      this.ultimaPagina.set(resultado.ultimaPagina);
      this.total.set(resultado.total);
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

  irA(pagina: number): void {
    if (pagina >= 1 && pagina <= this.ultimaPagina()) {
      this.cargar(pagina);
    }
  }
}
