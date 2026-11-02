import { Injectable, inject, signal } from '@angular/core';
import { ApiService } from './api.service';
import { ServiceWorkerNexus } from './service-worker';

/**
 * Estado del interruptor "Notificaciones en este dispositivo":
 * - no-disponible: el navegador no tiene push (o en iPhone falta agregar Nexus a la pantalla de inicio)
 * - sin-configurar: el servidor no tiene claves VAPID
 * - bloqueadas: la persona negó el permiso en el navegador (se cambia en la configuración del sitio)
 * - apagadas / activas
 */
export type EstadoPush = 'cargando' | 'no-disponible' | 'sin-configurar' | 'bloqueadas' | 'apagadas' | 'activas';

/** De quién es la suscripción de este navegador: si entra otra persona, no recibe los avisos de la anterior */
const DUENO = 'nexus.push.usuario';

/** "BAbc..." (base64url) → los bytes que pide pushManager.subscribe */
export function claveABytes(base64url: string): Uint8Array<ArrayBuffer> {
  const relleno = '='.repeat((4 - (base64url.length % 4)) % 4);
  const binario = atob((base64url + relleno).replace(/-/g, '+').replace(/_/g, '/'));
  const bytes = new Uint8Array(new ArrayBuffer(binario.length));
  for (let i = 0; i < binario.length; i++) {
    bytes[i] = binario.charCodeAt(i);
  }

  return bytes;
}

/** Notificaciones push (Web Push) en este navegador o celular: los mismos avisos de la campana. */
@Injectable({ providedIn: 'root' })
export class NotificacionesPush {
  private readonly api = inject(ApiService);
  private readonly serviceWorker = inject(ServiceWorkerNexus);

  readonly estado = signal<EstadoPush>('cargando');

  /** En iPhone/iPad las notificaciones solo funcionan con Nexus agregado a la pantalla de inicio */
  readonly esIphoneEnNavegador =
    /iphone|ipad|ipod/i.test(navigator.userAgent) && !window.matchMedia?.('(display-mode: standalone)').matches;

  private soportado(): boolean {
    return this.serviceWorker.disponible() && 'PushManager' in window && 'Notification' in window;
  }

  /** Lee el estado actual (al abrir el perfil) */
  async revisar(usuarioId: number): Promise<void> {
    if (!this.soportado()) {
      this.estado.set('no-disponible');
      return;
    }
    const clave = await this.clave().catch(() => null);
    if (!clave) {
      this.estado.set('sin-configurar');
      return;
    }
    if (Notification.permission === 'denied') {
      this.estado.set('bloqueadas');
      return;
    }
    const suscripcion = await this.suscripcionActual();
    this.estado.set(suscripcion && dueno() === usuarioId ? 'activas' : 'apagadas');
  }

  /** Pide permiso al navegador, suscribe este dispositivo y lo registra en el servidor */
  async activar(usuarioId: number): Promise<void> {
    const clave = await this.clave();
    if (!clave) {
      this.estado.set('sin-configurar');
      return;
    }
    const permiso = await Notification.requestPermission();
    if (permiso !== 'granted') {
      this.estado.set(permiso === 'denied' ? 'bloqueadas' : 'apagadas');
      return;
    }
    const registro = await navigator.serviceWorker.ready;
    let suscripcion = await registro.pushManager.getSubscription();
    if (!suscripcion) {
      suscripcion = await registro.pushManager.subscribe({ userVisibleOnly: true, applicationServerKey: claveABytes(clave) });
    }
    await this.api.post('/api/push/suscripciones', suscripcion.toJSON());
    guardarDueno(usuarioId);
    this.estado.set('activas');
  }

  /** Deja de recibir avisos en este dispositivo */
  async desactivar(): Promise<void> {
    const suscripcion = await this.suscripcionActual();
    if (suscripcion) {
      await this.api.post('/api/push/suscripciones/baja', { endpoint: suscripcion.endpoint }).catch(() => undefined);
      await suscripcion.unsubscribe().catch(() => false);
    }
    guardarDueno(null);
    if (this.estado() !== 'no-disponible') {
      this.estado.set('apagadas');
    }
  }

  /**
   * Al entrar: si este navegador ya estaba suscrito por la misma persona, se vuelve a registrar (por si el
   * servidor la borró o cambió de clave); si era de otra persona, se quita para que no reciba sus avisos.
   */
  async alEntrar(usuarioId: number): Promise<void> {
    if (!this.soportado() || Notification.permission !== 'granted') {
      return;
    }
    const suscripcion = await this.suscripcionActual();
    if (!suscripcion) {
      return;
    }
    if (dueno() === usuarioId) {
      await this.api.post('/api/push/suscripciones', suscripcion.toJSON()).catch(() => undefined);
    } else {
      await suscripcion.unsubscribe().catch(() => false);
      guardarDueno(null);
    }
  }

  private async clave(): Promise<string | null> {
    const respuesta = await this.api.get<{ activo: boolean; clavePublica: string | null }>('/api/push/clave');

    return respuesta.activo ? respuesta.clavePublica : null;
  }

  private async suscripcionActual(): Promise<PushSubscription | null> {
    const registro = await navigator.serviceWorker.getRegistration();

    return registro ? registro.pushManager.getSubscription() : null;
  }
}

function dueno(): number | null {
  try {
    return Number(localStorage.getItem(DUENO)) || null;
  } catch {
    return null;
  }
}

function guardarDueno(usuarioId: number | null): void {
  try {
    if (usuarioId === null) {
      localStorage.removeItem(DUENO);
    } else {
      localStorage.setItem(DUENO, String(usuarioId));
    }
  } catch {
    // Sin almacenamiento: al entrar otra vez se tomará como de otra persona y se quitará
  }
}
