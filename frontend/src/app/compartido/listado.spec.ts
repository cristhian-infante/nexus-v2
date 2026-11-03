import { HttpErrorResponse } from '@angular/common/http';
import { ErrorApi, Pagina } from '../nucleo/api.service';
import { ListadoServidor } from './listado';

const pagina = (datos: string[], numero = 1): Pagina<string> => ({ datos, pagina: numero, porPagina: 10, total: datos.length, ultimaPagina: 3 });

describe('ListadoServidor', () => {
  it('carga la página y guarda total y última página', async () => {
    const listado = new ListadoServidor<string>(async () => pagina(['Laptop', 'Monitor'], 2));

    await listado.cargar(2);

    expect(listado.filas()).toEqual(['Laptop', 'Monitor']);
    expect(listado.pagina()).toBe(2);
    expect(listado.ultimaPagina()).toBe(3);
  });

  it('descarta una respuesta vieja si llegó otro pedido después', async () => {
    let resolverLento!: (valor: Pagina<string>) => void;
    const pedidos = [new Promise<Pagina<string>>((r) => (resolverLento = r)), Promise.resolve(pagina(['Nuevo']))];
    const listado = new ListadoServidor<string>(() => pedidos.shift()!);

    const lento = listado.cargar(1);
    await listado.cargar(1);
    resolverLento(pagina(['Viejo']));
    await lento;

    expect(listado.filas()).toEqual(['Nuevo']);
  });

  it('no sale del rango de páginas', async () => {
    let pedidos = 0;
    const listado = new ListadoServidor<string>(async () => {
      pedidos++;
      return pagina([]);
    });

    listado.irA(0);
    listado.irA(2);
    await Promise.resolve();

    // ultimaPagina empieza en 1: la página 2 no existe todavía
    expect(pedidos).toBe(0);
  });
});

describe('ListadoServidor: orden', () => {
  it('alterna ascendente, descendente y por defecto, y vuelve a la página 1', async () => {
    const pedidos: [number, string][] = [];
    const listado = new ListadoServidor<string>(async (_busqueda, numero, orden) => {
      pedidos.push([numero, orden]);
      return pagina(['x'], numero);
    });
    await listado.cargar(3);

    listado.ordenarPor('etiqueta');
    listado.ordenarPor('etiqueta');
    listado.ordenarPor('etiqueta');
    listado.ordenarPor('estado');
    await Promise.resolve();

    expect(pedidos.map(([, orden]) => orden)).toEqual(['', 'etiqueta', '-etiqueta', '', 'estado']);
    expect(pedidos.slice(1).every(([numero]) => numero === 1)).toBe(true);
  });

  it('refrescar trae la misma página y orden sin indicador de carga', async () => {
    const vistos: boolean[] = [];
    const listado = new ListadoServidor<string>(async (_busqueda, numero) => {
      vistos.push(listado.cargando());
      return pagina(['x'], numero);
    });
    await listado.cargar(2);

    await listado.refrescar();

    expect(vistos).toEqual([true, false]);
    expect(listado.pagina()).toBe(2);
  });
});

describe('ErrorApi', () => {
  it('toma el primer mensaje de cada campo de un 422', () => {
    const error = ErrorApi.desde(
      new HttpErrorResponse({
        status: 422,
        error: { message: 'El campo nombre es obligatorio.', errors: { nombre: ['El campo nombre es obligatorio.'], abreviatura: ['Muy larga.', 'Otra'] } },
      }),
    );

    expect(error.estado).toBe(422);
    expect(error.errores).toEqual({ nombre: 'El campo nombre es obligatorio.', abreviatura: 'Muy larga.' });
  });

  it('da un mensaje claro sin conexión o sin permiso', () => {
    expect(ErrorApi.desde(new HttpErrorResponse({ status: 0 })).message).toBe('No se pudo conectar con el servidor.');
    expect(ErrorApi.desde(new HttpErrorResponse({ status: 403 })).message).toBe('No tienes permiso para esta acción.');
  });
});

describe('ListadoServidor: celular', () => {
  const comoCelular = (esCelular: boolean): void => {
    window.matchMedia = ((consulta: string) => ({ matches: esCelular, media: consulta })) as unknown as typeof window.matchMedia;
  };
  const matchMediaOriginal = window.matchMedia;
  afterEach(() => (window.matchMedia = matchMediaOriginal));

  it('agrega la página siguiente debajo en vez de reemplazarla', async () => {
    comoCelular(true);
    const listado = new ListadoServidor<string>(async (_busqueda, numero) => pagina([`fila ${numero}`], numero));
    await listado.cargar(1);

    listado.irA(2);
    await new Promise((r) => setTimeout(r));

    expect(listado.filas()).toEqual(['fila 1', 'fila 2']);
    expect(listado.pagina()).toBe(2);
  });

  it('al refrescar vuelve a traer todas las páginas que ya se veían', async () => {
    comoCelular(true);
    const pedidas: number[] = [];
    const listado = new ListadoServidor<string>(async (_busqueda, numero) => {
      pedidas.push(numero);
      return pagina([`fila ${numero}`], numero);
    });
    await listado.cargar(1);
    listado.irA(2);
    await new Promise((r) => setTimeout(r));
    pedidas.length = 0;

    await listado.refrescar();

    expect(pedidas).toEqual([1, 2]);
    expect(listado.filas()).toEqual(['fila 1', 'fila 2']);
  });

  it('en la computadora la página siguiente reemplaza a la actual', async () => {
    comoCelular(false);
    const listado = new ListadoServidor<string>(async (_busqueda, numero) => pagina([`fila ${numero}`], numero));
    await listado.cargar(1);

    listado.irA(2);
    await new Promise((r) => setTimeout(r));

    expect(listado.filas()).toEqual(['fila 2']);
  });
});
