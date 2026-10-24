import { Injectable, OnDestroy, inject } from '@angular/core';
import { CONFIGURACION } from './configuracion';

/** Un evento del servidor: "notificacion" o "ticket" (ver Eventos.java) */
export interface EventoTiempoReal {
  tipo: 'notificacion' | 'ticket';
  datos: Record<string, unknown>;
}

type Oyente = (evento: EventoTiempoReal) => void;

/**
 * Conexión de tiempo real (lo que en v1 hacía Reverb): una sola por pestaña, a /api/eventos con la
 * cookie de sesión. El navegador la reabre solo si se corta. Las pantallas se suscriben con
 * escuchar() y recargan lo suyo por la API.
 */
@Injectable({ providedIn: 'root' })
export class TiempoRealService implements OnDestroy {
  private readonly url = `${inject(CONFIGURACION).apiUrl}/api/eventos`;
  private readonly oyentes = new Set<Oyente>();
  private fuente?: EventSource;

  /** Abre la conexión (una sola vez; se llama al entrar a la aplicación). */
  conectar(): void {
    if (this.fuente || typeof EventSource === 'undefined') {
      return;
    }
    this.fuente = new EventSource(this.url, { withCredentials: true });
    for (const tipo of ['notificacion', 'ticket'] as const) {
      this.fuente.addEventListener(tipo, (mensaje) => {
        const datos = JSON.parse((mensaje as MessageEvent<string>).data) as Record<string, unknown>;
        this.oyentes.forEach((oyente) => oyente({ tipo, datos }));
      });
    }
  }

  /** Recibe los eventos hasta llamar a la función que devuelve. */
  escuchar(oyente: Oyente): () => void {
    this.oyentes.add(oyente);
    return () => this.oyentes.delete(oyente);
  }

  ngOnDestroy(): void {
    this.fuente?.close();
  }
}

/** Agrupa varios eventos seguidos en una sola recarga (como el debounce de 400 ms de v1). */
export function agrupar(accion: () => void, espera = 400): () => void {
  let temporizador: ReturnType<typeof setTimeout> | undefined;

  return () => {
    clearTimeout(temporizador);
    temporizador = setTimeout(accion, espera);
  };
}
