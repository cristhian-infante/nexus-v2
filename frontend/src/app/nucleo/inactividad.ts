import { DOCUMENT } from '@angular/common';
import { DestroyRef, Injectable, NgZone, inject } from '@angular/core';
import { ApiService } from './api.service';
import { avisos } from './avisos';
import { ColaSinConexion } from './cola-sin-conexion';
import { SesionService } from './sesion.service';

/** Minutos sin usar Nexus para cerrar la sesión (igual que el vencimiento de la sesión en el servidor) */
export const MINUTOS_DE_INACTIVIDAD = 20;
/** Cuánto antes del cierre se avisa */
const MINUTOS_DE_AVISO = 1;

/** Última actividad compartida entre pestañas: trabajar en una no deja que las otras cierren la sesión */
const CLAVE = 'nexus.ultimaActividad';
const EVENTOS = ['pointerdown', 'pointermove', 'keydown', 'wheel', 'touchstart', 'scroll'] as const;

export type EstadoInactividad = 'activo' | 'aviso' | 'cerrar';

/** Qué toca según cuánto pasó desde la última actividad */
export function estadoInactividad(ultimaActividad: number, ahora: number): EstadoInactividad {
  const minutos = (ahora - ultimaActividad) / 60_000;
  if (minutos >= MINUTOS_DE_INACTIVIDAD) {
    return 'cerrar';
  }

  return minutos >= MINUTOS_DE_INACTIVIDAD - MINUTOS_DE_AVISO ? 'aviso' : 'activo';
}

/**
 * Cierra la sesión tras 20 minutos sin mover el mouse, escribir ni tocar la pantalla, avisando un
 * minuto antes. Se vigila desde el navegador porque la conexión de tiempo real mantiene viva la sesión
 * del servidor aunque nadie use la aplicación.
 */
@Injectable({ providedIn: 'root' })
export class InactividadService {
  private readonly api = inject(ApiService);
  private readonly sesion = inject(SesionService);
  private readonly cola = inject(ColaSinConexion);
  private readonly documento = inject(DOCUMENT);
  private readonly zona = inject(NgZone);

  private ultimaActividad = Date.now();
  private ultimaGuardada = 0;
  private avisado = false;
  private cerrando = false;

  /** Empieza a vigilar mientras viva el componente que lo llama (el diseño general) */
  vigilar(destruir: DestroyRef): void {
    this.registrarActividad();
    const alActuar = (): void => this.registrarActividad();
    // Fuera de Angular: moverse por la pantalla no debe disparar la detección de cambios
    this.zona.runOutsideAngular(() => {
      EVENTOS.forEach((evento) => this.documento.addEventListener(evento, alActuar, { passive: true, capture: true }));
    });
    const reloj = setInterval(() => this.revisar(), 15_000);

    destruir.onDestroy(() => {
      EVENTOS.forEach((evento) => this.documento.removeEventListener(evento, alActuar, { capture: true }));
      clearInterval(reloj);
    });
  }

  private registrarActividad(): void {
    const ahora = Date.now();
    this.ultimaActividad = ahora;
    this.avisado = false;
    // Se comparte cada 10 s como mucho para no escribir en cada movimiento del mouse
    if (ahora - this.ultimaGuardada > 10_000) {
      this.ultimaGuardada = ahora;
      try {
        localStorage.setItem(CLAVE, String(ahora));
      } catch {
        // Sin almacenamiento: cada pestaña cuenta por su cuenta
      }
    }
  }

  private revisar(): void {
    const estado = estadoInactividad(Math.max(this.ultimaActividad, this.actividadDeOtrasPestanas()), Date.now());
    if (estado === 'cerrar') {
      this.zona.run(() => this.cerrarSesion());
    } else if (estado === 'aviso' && !this.avisado) {
      this.avisado = true;
      this.zona.run(() => avisos.info('Tu sesión se cerrará en 1 minuto por inactividad. Mueve el mouse o presiona una tecla para seguir.'));
    }
  }

  private actividadDeOtrasPestanas(): number {
    try {
      return Number(localStorage.getItem(CLAVE)) || 0;
    } catch {
      return 0;
    }
  }

  private async cerrarSesion(): Promise<void> {
    if (this.cerrando) {
      return;
    }
    this.cerrando = true;
    // Lo pendiente de enviar queda en el dispositivo (se envía al volver a entrar); la copia para abrir sin
    // conexión, no. Las notificaciones push siguen llegando a este dispositivo.
    this.sesion.olvidar();
    await this.cola.olvidarLecturas();
    await this.api.post('/api/salir').catch(() => undefined);
    const motivo = encodeURIComponent(`Tu sesión se cerró tras ${MINUTOS_DE_INACTIVIDAD} minutos sin actividad. Vuelve a ingresar para continuar.`);
    // Carga completa: no queda nada de la sesión anterior en memoria
    window.location.replace(`/ingresar?motivo=${motivo}`);
  }
}
