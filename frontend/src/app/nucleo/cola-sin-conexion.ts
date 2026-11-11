import { Injectable, computed, inject, signal } from '@angular/core';
import { Subject } from 'rxjs';
import { hayAlmacenEnDispositivo, lecturasEnDispositivo, pedidosEnDispositivo } from './almacen-dispositivo';
import { ApiService, ErrorApi } from './api.service';
import { avisos } from './avisos';
import { AlmacenPedidos, NuevoPedido, PedidoPendiente, aFormData, crearPedido, enviarPendientes, reemplazados } from './cola-sin-conexion.modelo';
import { SesionService } from './sesion.service';
import { conMarca } from './marca';

/**
 * Trabajo sin conexión: guarda en el dispositivo (IndexedDB) los pedidos que no se pudieron enviar y los envía
 * solos, en orden, al volver la conexión (con avisos de éxito o error). También guarda la última copia de lo que
 * se leyó, para poder abrirlo sin red. Cualquier pantalla lo puede usar: encola el pedido y muestra
 * {@link pendientesDe} mientras tanto.
 */
@Injectable({ providedIn: 'root' })
export class ColaSinConexion {
  private readonly api = inject(ApiService);
  private readonly sesion = inject(SesionService);
  private readonly almacen: AlmacenPedidos = pedidosEnDispositivo;

  private readonly conectado = signal(typeof navigator === 'undefined' ? true : navigator.onLine);
  private readonly lista = signal<PedidoPendiente[]>([]);
  private enviando = false;
  private iniciada = false;
  private carga: Promise<void> | null = null;

  /** Si el dispositivo tiene red (según el navegador) */
  readonly enLinea = this.conectado.asReadonly();
  /** Los pedidos guardados de la persona que entró */
  readonly pendientes = computed(() => this.lista().filter((p) => p.usuarioId === this.sesion.usuario()?.id));
  readonly sincronizando = signal(false);
  /** Cada pedido que el servidor aceptó, con su respuesta: la pantalla abierta se puede refrescar */
  readonly enviados = new Subject<{ pedido: PedidoPendiente; respuesta: unknown }>();

  /** Una vez por pestaña (desde el diseño principal): escucha la conexión y envía lo que quedó pendiente */
  iniciar(): void {
    if (this.iniciada || !hayAlmacenEnDispositivo()) {
      return;
    }
    this.iniciada = true;
    window.addEventListener('online', () => {
      this.conectado.set(true);
      void this.sincronizar();
    });
    window.addEventListener('offline', () => this.conectado.set(false));
    // Puede haber red sin llegar al servidor (el evento "online" no se repite): se reintenta cada minuto y al
    // volver a la pestaña
    setInterval(() => void this.sincronizar(), 60_000);
    document.addEventListener('visibilitychange', () => {
      if (document.visibilityState === 'visible') {
        void this.sincronizar();
      }
    });
    void this.preparada().then(() => this.sincronizar());
  }

  /** Espera a leer lo guardado en el dispositivo (para mostrarlo apenas se abre una pantalla) */
  preparada(): Promise<void> {
    this.carga ??= hayAlmacenEnDispositivo() ? this.recargar() : Promise.resolve();

    return this.carga;
  }

  /** Los pedidos guardados de un registro (p. ej. "informe-mantenimiento:5") */
  pendientesDe(grupo: string): PedidoPendiente[] {
    return this.pendientes().filter((p) => p.grupo === grupo);
  }

  /** Guarda el pedido en el dispositivo (reemplazando al anterior con la misma clave) */
  async encolar(nuevo: NuevoPedido): Promise<PedidoPendiente> {
    const usuario = this.sesion.usuario();
    if (!usuario) {
      throw new ErrorApi(401, 'Tu sesión no está activa.');
    }
    const pedido = crearPedido(nuevo, usuario.id, Date.now(), crypto.randomUUID());
    for (const anterior of reemplazados(await this.almacen.todos(), pedido)) {
      await this.almacen.borrar(anterior.id);
    }
    await this.almacen.guardar(pedido);
    await this.recargar();

    return pedido;
  }

  /** Quita un pedido guardado (p. ej. uno que el servidor rechazó y la persona descarta) */
  async descartar(id: string): Promise<void> {
    await this.almacen.borrar(id);
    await this.recargar();
  }

  /** Vuelve a intentar un pedido rechazado (después de corregir lo que hacía falta) */
  async reintentar(id: string): Promise<void> {
    const pedido = (await this.almacen.todos()).find((p) => p.id === id);
    if (pedido) {
      await this.almacen.guardar({ ...pedido, error: null });
      await this.sincronizar();
    }
  }

  /** Envía lo pendiente de quien entró. Con varias pestañas abiertas, solo una envía a la vez. */
  async sincronizar(): Promise<void> {
    const usuario = this.sesion.usuario();
    if (!usuario || this.enviando || !this.conectado() || !hayAlmacenEnDispositivo()) {
      return;
    }
    this.enviando = true;
    try {
      const enviar = (): Promise<void> => this.enviarDe(usuario.id);
      const candados = navigator.locks;
      await (candados ? candados.request('nexus-cola-sin-conexion', { ifAvailable: true }, (candado) => (candado ? enviar() : undefined)) : enviar());
    } finally {
      this.enviando = false;
      await this.recargar();
    }
  }

  // ── Copias de lo leído (por persona)

  async guardarLectura(clave: string, valor: unknown): Promise<void> {
    const usuario = this.sesion.usuario();
    if (usuario && hayAlmacenEnDispositivo()) {
      await lecturasEnDispositivo.guardar(`${usuario.id}:${clave}`, valor).catch(() => undefined);
    }
  }

  async leerLectura<T>(clave: string): Promise<{ valor: T; guardadoEn: number } | null> {
    const usuario = this.sesion.usuario();
    if (!usuario || !hayAlmacenEnDispositivo()) {
      return null;
    }

    return lecturasEnDispositivo.leer<T>(`${usuario.id}:${clave}`).catch(() => null);
  }

  /** Al cerrar sesión: se borran las copias leídas (los pedidos pendientes quedan para cuando vuelva a entrar) */
  async olvidarLecturas(): Promise<void> {
    if (hayAlmacenEnDispositivo()) {
      await lecturasEnDispositivo.vaciar().catch(() => undefined);
    }
  }

  /** Si el error es por falta de conexión (el pedido no llegó al servidor) */
  static sinConexion(error: unknown): boolean {
    return ErrorApi.desde(error).estado === 0;
  }

  private async enviarDe(usuarioId: number): Promise<void> {
    if (!this.lista().some((p) => p.usuarioId === usuarioId && p.error === null)) {
      return;
    }
    this.sincronizando.set(true);
    try {
      const resultado = await enviarPendientes(
        this.almacen,
        usuarioId,
        (pedido) => this.enviar(pedido),
        (pedido, respuesta) => this.enviados.next({ pedido, respuesta }),
      );

      if (resultado.enviados.length > 0) {
        const que = [...new Set(resultado.enviados.map((p) => p.descripcion))].join(', ');
        avisos.exito(`Se envió lo guardado en este dispositivo: ${que}.`);
      }
      for (const { pedido, mensaje } of resultado.rechazados) {
        avisos.error(new ErrorApi(422, `${pedido.descripcion}: ${mensaje}`));
      }
      if (resultado.detenido?.estado === 401) {
        avisos.error(new ErrorApi(401, conMarca('Vuelve a ingresar a Nexus para enviar lo guardado en este dispositivo.')));
      }
    } finally {
      this.sincronizando.set(false);
    }
  }

  private enviar(pedido: PedidoPendiente): Promise<unknown> {
    const cuerpo = pedido.cuerpo.tipo === 'json' ? pedido.cuerpo.datos : aFormData(pedido.cuerpo.campos);
    switch (pedido.metodo) {
      case 'POST':
        return this.api.post(pedido.ruta, cuerpo);
      case 'PUT':
        return this.api.put(pedido.ruta, cuerpo);
      case 'PATCH':
        return this.api.patch(pedido.ruta, cuerpo);
      case 'DELETE':
        return this.api.delete(pedido.ruta);
    }
  }

  private async recargar(): Promise<void> {
    this.lista.set(await this.almacen.todos().catch(() => []));
  }
}
