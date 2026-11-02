/**
 * Lógica pura de la cola de pedidos sin conexión (sin Angular ni IndexedDB, para probarla aparte): qué se
 * guarda, qué reemplaza a qué, en qué orden se envía y qué errores se reintentan.
 */

/** Un campo de un formulario con archivos: texto o archivo (Blob, que IndexedDB guarda tal cual) */
export type CampoFormulario = { nombre: string; valor: string } | { nombre: string; archivo: Blob; nombreArchivo: string };

export type CuerpoPendiente = { tipo: 'json'; datos: unknown } | { tipo: 'formulario'; campos: CampoFormulario[] };

/** Un pedido a la API guardado en el dispositivo para enviarlo al volver la conexión */
export interface PedidoPendiente {
  id: string;
  /** De quién es: solo se envía con la sesión de esa persona */
  usuarioId: number;
  /** El registro al que pertenece (p. ej. "informe-mantenimiento:5"), para mostrarlo en su pantalla */
  grupo: string;
  /**
   * Pedidos con la misma clave se reemplazan: solo vale el último (p. ej. el formulario guardado varias veces).
   * Sin clave, se acumulan (p. ej. cada foto).
   */
  clave: string | null;
  /** Qué es, para los avisos: "Informe MT-00012 (guardar)" */
  descripcion: string;
  metodo: 'POST' | 'PUT' | 'PATCH' | 'DELETE';
  ruta: string;
  cuerpo: CuerpoPendiente;
  creadoEn: number;
  intentos: number;
  /** Si el servidor lo rechazó (p. ej. una validación): ya no se reintenta solo, la persona decide */
  error: string | null;
}

/** Lo que pide quien encola: lo demás lo completa la cola */
export type NuevoPedido = Pick<PedidoPendiente, 'grupo' | 'clave' | 'descripcion' | 'metodo' | 'ruta' | 'cuerpo'>;

/** Dónde se guardan los pedidos (IndexedDB en el navegador; en memoria en las pruebas) */
export interface AlmacenPedidos {
  todos(): Promise<PedidoPendiente[]>;
  guardar(pedido: PedidoPendiente): Promise<void>;
  borrar(id: string): Promise<void>;
}

/** Arma el pedido completo */
export function crearPedido(nuevo: NuevoPedido, usuarioId: number, ahora: number, id: string): PedidoPendiente {
  return { ...nuevo, id, usuarioId, creadoEn: ahora, intentos: 0, error: null };
}

/** Los pedidos que el nuevo reemplaza (misma clave y misma persona): se borran al guardarlo */
export function reemplazados(lista: PedidoPendiente[], nuevo: PedidoPendiente): PedidoPendiente[] {
  return nuevo.clave === null ? [] : lista.filter((p) => p.id !== nuevo.id && p.clave === nuevo.clave && p.usuarioId === nuevo.usuarioId);
}

/** Los que se envían solos, en el orden en que se hicieron: de esa persona y sin error del servidor */
export function porEnviar(lista: PedidoPendiente[], usuarioId: number): PedidoPendiente[] {
  return lista.filter((p) => p.usuarioId === usuarioId && p.error === null).sort((a, b) => a.creadoEn - b.creadoEn || a.id.localeCompare(b.id));
}

/**
 * Qué hacer si el envío falla, según el estado HTTP:
 * - sin conexión (0), sesión vencida (401), el servidor caído o saturado (408, 429, 5xx): se reintenta más
 *   tarde y se detiene la cola (el orden importa);
 * - cualquier otro (422, 403, 404, 409...): el servidor no lo acepta tal cual, queda marcado para que la
 *   persona lo revise y la cola sigue con los demás.
 */
export function siFalla(estado: number): 'reintentar' | 'rechazado' {
  return estado === 0 || estado === 401 || estado === 408 || estado === 429 || estado >= 500 ? 'reintentar' : 'rechazado';
}

export interface ResultadoEnvio {
  enviados: PedidoPendiente[];
  rechazados: { pedido: PedidoPendiente; mensaje: string }[];
  /** Se detuvo por falta de conexión o de sesión: lo que falta se enviará después */
  detenido: { estado: number; mensaje: string } | null;
}

/**
 * Envía los pedidos pendientes de una persona, uno por uno y en orden: cada uno se borra recién cuando el
 * servidor lo acepta.
 *
 * @param enviar hace el pedido; si falla, lanza un error con `estado` (HTTP, 0 sin conexión) y `message`
 * @param alEnviar se llama con la respuesta de cada pedido aceptado (p. ej. para refrescar la pantalla)
 */
export async function enviarPendientes(
  almacen: AlmacenPedidos,
  usuarioId: number,
  enviar: (pedido: PedidoPendiente) => Promise<unknown>,
  alEnviar: (pedido: PedidoPendiente, respuesta: unknown) => void = () => undefined,
): Promise<ResultadoEnvio> {
  const resultado: ResultadoEnvio = { enviados: [], rechazados: [], detenido: null };

  for (const pedido of porEnviar(await almacen.todos(), usuarioId)) {
    try {
      const respuesta = await enviar(pedido);
      await almacen.borrar(pedido.id);
      resultado.enviados.push(pedido);
      alEnviar(pedido, respuesta);
    } catch (error) {
      const { estado, mensaje } = leerError(error);
      if (siFalla(estado) === 'reintentar') {
        resultado.detenido = { estado, mensaje };
        break;
      }
      await almacen.guardar({ ...pedido, intentos: pedido.intentos + 1, error: mensaje });
      resultado.rechazados.push({ pedido, mensaje });
    }
  }

  return resultado;
}

function leerError(error: unknown): { estado: number; mensaje: string } {
  const conEstado = error as { estado?: unknown; status?: unknown; message?: unknown } | null;
  const estado = typeof conEstado?.estado === 'number' ? conEstado.estado : typeof conEstado?.status === 'number' ? conEstado.status : 0;
  const mensaje = typeof conEstado?.message === 'string' && conEstado.message ? conEstado.message : 'No se pudo enviar.';

  return { estado, mensaje };
}

/** Arma el FormData de un pedido con archivos */
export function aFormData(campos: CampoFormulario[]): FormData {
  const datos = new FormData();
  for (const campo of campos) {
    if ('archivo' in campo) {
      datos.append(campo.nombre, campo.archivo, campo.nombreArchivo);
    } else {
      datos.append(campo.nombre, campo.valor);
    }
  }

  return datos;
}
