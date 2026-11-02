import {
  AlmacenPedidos,
  NuevoPedido,
  PedidoPendiente,
  aFormData,
  crearPedido,
  enviarPendientes,
  porEnviar,
  reemplazados,
  siFalla,
} from './cola-sin-conexion.modelo';

/** Un almacén en memoria (en el navegador es IndexedDB) */
function almacenEnMemoria(inicial: PedidoPendiente[] = []): AlmacenPedidos & { filas: Map<string, PedidoPendiente> } {
  const filas = new Map(inicial.map((p) => [p.id, p]));

  return {
    filas,
    todos: async () => [...filas.values()],
    guardar: async (pedido) => void filas.set(pedido.id, pedido),
    borrar: async (id) => void filas.delete(id),
  };
}

const guardarInforme: NuevoPedido = {
  grupo: 'informe-mantenimiento:5',
  clave: 'informe-mantenimiento:5:guardar',
  descripcion: 'Informe MT-00005',
  metodo: 'PUT',
  ruta: '/api/inventario/mantenimientos/informes/5',
  cuerpo: { tipo: 'json', datos: { descripcion: 'Ventilador sucio' } },
};

const foto: NuevoPedido = {
  grupo: 'informe-mantenimiento:5',
  clave: null,
  descripcion: 'Informe MT-00005 (foto)',
  metodo: 'POST',
  ruta: '/api/inventario/mantenimientos/informes/5/evidencias',
  cuerpo: { tipo: 'formulario', campos: [{ nombre: 'categoria', valor: 'FRONTAL' }] },
};

/** Un error como el de ErrorApi */
function errorHttp(estado: number, mensaje = 'Error'): Error & { estado: number } {
  return Object.assign(new Error(mensaje), { estado });
}

describe('cola sin conexión', () => {
  it('el formulario guardado otra vez reemplaza al anterior; las fotos se acumulan', () => {
    const primero = crearPedido(guardarInforme, 7, 1, 'a');
    const foto1 = crearPedido(foto, 7, 2, 'b');
    const deOtraPersona = crearPedido(guardarInforme, 8, 3, 'c');
    const segundo = crearPedido({ ...guardarInforme, cuerpo: { tipo: 'json', datos: { descripcion: 'Ventilador limpio' } } }, 7, 4, 'd');

    expect(reemplazados([primero, foto1, deOtraPersona], segundo).map((p) => p.id)).toEqual(['a']);
    expect(reemplazados([primero, foto1], crearPedido(foto, 7, 5, 'e'))).toEqual([]);
  });

  it('envía solo lo de la persona que entró, sin los rechazados y en el orden en que se hizo', () => {
    const lista = [
      crearPedido(foto, 7, 30, 'c'),
      crearPedido(guardarInforme, 7, 10, 'a'),
      { ...crearPedido(foto, 7, 20, 'b'), error: 'La foto no es válida.' },
      crearPedido(foto, 8, 5, 'z'),
    ];

    expect(porEnviar(lista, 7).map((p) => p.id)).toEqual(['a', 'c']);
  });

  it('reintenta lo que es falta de conexión, de sesión o del servidor; lo demás queda rechazado', () => {
    expect([0, 401, 408, 429, 500, 502, 503].map(siFalla)).toEqual(Array(7).fill('reintentar'));
    expect([400, 403, 404, 409, 413, 422].map(siFalla)).toEqual(Array(6).fill('rechazado'));
  });

  it('envía en orden y borra cada pedido recién cuando el servidor lo acepta', async () => {
    const almacen = almacenEnMemoria([crearPedido(foto, 7, 2, 'b'), crearPedido(guardarInforme, 7, 1, 'a')]);
    const orden: string[] = [];
    const respuestas: unknown[] = [];

    const resultado = await enviarPendientes(
      almacen,
      7,
      async (pedido) => {
        orden.push(pedido.id);
        expect(almacen.filas.has(pedido.id)).toBe(true);
        return { id: pedido.id };
      },
      (_pedido, respuesta) => respuestas.push(respuesta),
    );

    expect(orden).toEqual(['a', 'b']);
    expect(respuestas).toEqual([{ id: 'a' }, { id: 'b' }]);
    expect(resultado.enviados).toHaveLength(2);
    expect(resultado.detenido).toBeNull();
    expect(almacen.filas.size).toBe(0);
  });

  it('sin conexión se detiene y conserva todo lo que falta, sin saltarse el orden', async () => {
    const almacen = almacenEnMemoria([crearPedido(guardarInforme, 7, 1, 'a'), crearPedido(foto, 7, 2, 'b'), crearPedido(foto, 7, 3, 'c')]);
    const intentados: string[] = [];

    const resultado = await enviarPendientes(almacen, 7, async (pedido) => {
      intentados.push(pedido.id);
      if (pedido.id === 'b') {
        throw errorHttp(0, 'No se pudo conectar con el servidor.');
      }
    });

    expect(intentados).toEqual(['a', 'b']);
    expect(resultado.detenido).toEqual({ estado: 0, mensaje: 'No se pudo conectar con el servidor.' });
    expect([...almacen.filas.keys()].sort()).toEqual(['b', 'c']);
    expect(almacen.filas.get('b')?.error).toBeNull();
  });

  it('lo que el servidor rechaza queda marcado con su motivo y sigue con los demás', async () => {
    const almacen = almacenEnMemoria([crearPedido(foto, 7, 1, 'a'), crearPedido(guardarInforme, 7, 2, 'b')]);

    const resultado = await enviarPendientes(almacen, 7, async (pedido) => {
      if (pedido.id === 'a') {
        throw errorHttp(422, 'El archivo debe ser una imagen.');
      }
    });

    expect(resultado.rechazados.map((r) => [r.pedido.id, r.mensaje])).toEqual([['a', 'El archivo debe ser una imagen.']]);
    expect(resultado.enviados.map((p) => p.id)).toEqual(['b']);
    expect(almacen.filas.get('a')).toMatchObject({ error: 'El archivo debe ser una imagen.', intentos: 1 });

    // Ya no se reintenta solo: espera a que la persona lo revise
    const otraVez = await enviarPendientes(almacen, 7, async () => {
      throw new Error('no debería enviarse');
    });
    expect(otraVez.enviados).toEqual([]);
    expect(otraVez.rechazados).toEqual([]);
  });

  it('arma el formulario con los textos y los archivos guardados', () => {
    const imagen = new Blob(['jpg'], { type: 'image/jpeg' });
    const datos = aFormData([
      { nombre: 'archivo', archivo: imagen, nombreArchivo: 'frente.jpg' },
      { nombre: 'categoria', valor: 'FRONTAL' },
    ]);

    expect(datos.get('categoria')).toBe('FRONTAL');
    expect((datos.get('archivo') as File).name).toBe('frente.jpg');
  });
});
