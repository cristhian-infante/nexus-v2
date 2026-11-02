import { AlmacenPedidos, PedidoPendiente } from './cola-sin-conexion.modelo';

/**
 * Lo que Nexus guarda en el dispositivo (IndexedDB) para trabajar sin conexión: los pedidos por enviar y la
 * última copia de lo que se leyó (p. ej. un informe abierto). Fotos incluidas: IndexedDB guarda los Blob tal cual.
 */
const BASE = 'nexus-dispositivo';
const PEDIDOS = 'pedidos';
const LECTURAS = 'lecturas';

let conexion: Promise<IDBDatabase> | null = null;

function abrir(): Promise<IDBDatabase> {
  conexion ??= new Promise<IDBDatabase>((resolver, rechazar) => {
    const pedido = indexedDB.open(BASE, 1);
    pedido.onupgradeneeded = () => {
      const base = pedido.result;
      if (!base.objectStoreNames.contains(PEDIDOS)) {
        base.createObjectStore(PEDIDOS, { keyPath: 'id' });
      }
      if (!base.objectStoreNames.contains(LECTURAS)) {
        base.createObjectStore(LECTURAS, { keyPath: 'clave' });
      }
    };
    pedido.onsuccess = () => resolver(pedido.result);
    pedido.onerror = () => {
      conexion = null;
      rechazar(pedido.error);
    };
  });

  return conexion;
}

async function operar<T>(almacen: string, modo: IDBTransactionMode, accion: (tabla: IDBObjectStore) => IDBRequest): Promise<T> {
  const base = await abrir();

  return new Promise<T>((resolver, rechazar) => {
    const transaccion = base.transaction(almacen, modo);
    const pedido = accion(transaccion.objectStore(almacen));
    transaccion.oncomplete = () => resolver(pedido.result as T);
    transaccion.onerror = () => rechazar(transaccion.error);
    transaccion.onabort = () => rechazar(transaccion.error);
  });
}

/** Si el navegador permite IndexedDB (en modo privado o en pruebas puede no estar) */
export function hayAlmacenEnDispositivo(): boolean {
  return typeof indexedDB !== 'undefined';
}

export const pedidosEnDispositivo: AlmacenPedidos = {
  todos: () => operar<PedidoPendiente[]>(PEDIDOS, 'readonly', (tabla) => tabla.getAll()),
  guardar: (pedido) => operar<void>(PEDIDOS, 'readwrite', (tabla) => tabla.put(pedido)),
  borrar: (id) => operar<void>(PEDIDOS, 'readwrite', (tabla) => tabla.delete(id)),
};

export const lecturasEnDispositivo = {
  async leer<T>(clave: string): Promise<{ valor: T; guardadoEn: number } | null> {
    const fila = await operar<{ clave: string; valor: T; guardadoEn: number } | undefined>(LECTURAS, 'readonly', (tabla) => tabla.get(clave));

    return fila ? { valor: fila.valor, guardadoEn: fila.guardadoEn } : null;
  },
  guardar: (clave: string, valor: unknown) => operar<void>(LECTURAS, 'readwrite', (tabla) => tabla.put({ clave, valor, guardadoEn: Date.now() })),
  /** Borra todo lo leído (al cerrar sesión: no queda nada de esa persona para la siguiente) */
  vaciar: () => operar<void>(LECTURAS, 'readwrite', (tabla) => tabla.clear()),
};
