import { Injectable, inject, signal } from '@angular/core';
import { Router } from '@angular/router';
import { toast } from '@spartan-ng/brain/sonner';

const CLAVE_SONIDO = 'nexus.sonidoAvisos';

/** Lo que llega por tiempo real para mostrar (Eventos.notificacion del backend) */
export interface AvisoEntrante {
  titulo: string;
  mensaje: string;
  url: string | null;
}

/** Dónde se muestra un aviso según dónde está el usuario */
export type DondeMostrar = 'nada' | 'pantalla' | 'escritorio';

/**
 * Decide cómo avisar, como WhatsApp: si ya está viendo esa pantalla (el chat del ticket), no se
 * muestra nada (solo suena); si está en Nexus, un aviso en la pantalla; si está en otra pestaña o
 * en otra aplicación y dio permiso, la notificación del sistema.
 */
export function dondeMostrar(urlDelAviso: string | null, rutaActual: string, enPrimerPlano: boolean, permisoEscritorio: boolean): DondeMostrar {
  if (urlDelAviso && enPrimerPlano && rutaDe(urlDelAviso) === rutaActual) {
    return 'nada';
  }

  return !enPrimerPlano && permisoEscritorio ? 'escritorio' : 'pantalla';
}

/** "/soporte/tickets/7" de una URL completa o relativa */
function rutaDe(url: string): string {
  return new URL(url, 'http://nexus').pathname;
}

function leerPreferencia(): boolean {
  try {
    return localStorage.getItem(CLAVE_SONIDO) !== 'no';
  } catch {
    return true;
  }
}

/**
 * Avisos en tiempo real con sonido y en el escritorio (como WhatsApp Web). El sonido se arma con
 * Web Audio (sin archivos) y el navegador solo lo permite después del primer clic o tecla, así que
 * el audio se prepara en esa primera interacción.
 */
@Injectable({ providedIn: 'root' })
export class AvisosEnPantalla {
  private readonly router = inject(Router);
  private audio?: AudioContext;

  readonly sonidoActivo = signal(leerPreferencia());
  readonly permisoEscritorio = signal<NotificationPermission | 'no-soportado'>(typeof Notification === 'undefined' ? 'no-soportado' : Notification.permission);

  constructor() {
    const preparar = () => {
      this.prepararAudio();
      document.removeEventListener('pointerdown', preparar);
      document.removeEventListener('keydown', preparar);
    };
    document.addEventListener('pointerdown', preparar);
    document.addEventListener('keydown', preparar);
  }

  mostrar(aviso: AvisoEntrante): void {
    const enPrimerPlano = document.visibilityState === 'visible' && document.hasFocus();
    const donde = dondeMostrar(aviso.url, location.pathname, enPrimerPlano, this.permisoEscritorio() === 'granted');
    this.sonar();

    if (donde === 'escritorio') {
      const notificacion = new Notification(aviso.titulo, { body: aviso.mensaje, icon: '/favicon-96x96.png', tag: aviso.url ?? undefined });
      notificacion.onclick = () => {
        window.focus();
        this.ir(aviso.url);
        notificacion.close();
      };
    } else if (donde === 'pantalla') {
      toast(aviso.titulo, {
        description: aviso.mensaje,
        duration: 7000,
        action: aviso.url ? { label: 'Ver', onClick: () => this.ir(aviso.url) } : undefined,
      });
    }
  }

  /** Pide permiso para las notificaciones del sistema (debe venir de un clic del usuario). */
  async activarEscritorio(): Promise<void> {
    if (typeof Notification === 'undefined') {
      return;
    }
    this.permisoEscritorio.set(await Notification.requestPermission());
  }

  alternarSonido(): void {
    this.sonidoActivo.update((activo) => !activo);
    try {
      localStorage.setItem(CLAVE_SONIDO, this.sonidoActivo() ? 'si' : 'no');
    } catch {
      // Sin almacenamiento: la preferencia dura hasta recargar
    }
    if (this.sonidoActivo()) {
      this.sonar();
    }
  }

  /** Dos notas cortas y suaves (un "ding" como el de los mensajes) */
  private sonar(): void {
    const audio = this.audio;
    if (!this.sonidoActivo() || !audio || audio.state !== 'running') {
      return;
    }
    const inicio = audio.currentTime;
    for (const [frecuencia, retraso] of [
      [880, 0],
      [1318.5, 0.12],
    ]) {
      const oscilador = audio.createOscillator();
      const volumen = audio.createGain();
      oscilador.type = 'sine';
      oscilador.frequency.value = frecuencia;
      volumen.gain.setValueAtTime(0, inicio + retraso);
      volumen.gain.linearRampToValueAtTime(0.18, inicio + retraso + 0.015);
      volumen.gain.exponentialRampToValueAtTime(0.001, inicio + retraso + 0.35);
      oscilador.connect(volumen).connect(audio.destination);
      oscilador.start(inicio + retraso);
      oscilador.stop(inicio + retraso + 0.4);
    }
  }

  private prepararAudio(): void {
    if (typeof AudioContext === 'undefined') {
      return;
    }
    this.audio ??= new AudioContext();
    if (this.audio.state === 'suspended') {
      void this.audio.resume();
    }
  }

  private ir(url: string | null): void {
    if (url) {
      const destino = new URL(url, window.location.origin);
      this.router.navigateByUrl(destino.pathname + destino.search);
    }
  }
}
