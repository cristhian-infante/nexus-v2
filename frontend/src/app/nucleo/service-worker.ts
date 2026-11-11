import { Injectable, isDevMode } from '@angular/core';
import { toast } from '@spartan-ng/brain/sonner';
import { conMarca } from './marca';

/** Cada cuánto se revisa si hay una versión nueva con la aplicación abierta */
const REVISAR_CADA_MS = 30 * 60_000;

/** El archivo principal de un index.html ("main-ABCD1234.js"): cambia con cada versión publicada */
export function scriptPrincipal(html: string): string | null {
  return /<script[^>]*\ssrc="([^"]*main[^"]*\.js)"/.exec(html)?.[1] ?? null;
}

/**
 * La aplicación instalable: registra el service worker (public/sw.js: abre rápido, funciona sin red y muestra
 * las notificaciones push) y avisa "Hay una versión nueva · Actualizar" cuando se publicó otra versión mientras
 * Nexus estaba abierto. En desarrollo (ng serve) no se registra, para no guardar archivos que cambian a cada rato.
 */
@Injectable({ providedIn: 'root' })
export class ServiceWorkerNexus {
  private avisado = false;
  private readonly versionActual = scriptPrincipal(document.documentElement.outerHTML);

  /** Si hay service worker (la aplicación publicada en https o localhost) */
  disponible(): boolean {
    return !isDevMode() && 'serviceWorker' in navigator;
  }

  async registrar(): Promise<void> {
    if (!this.disponible()) {
      return;
    }
    try {
      const registro = await navigator.serviceWorker.register('/sw.js', { scope: '/' });
      const habiaControlador = !!navigator.serviceWorker.controller;
      // Un service worker nuevo tomó el control (se publicó otro sw.js)
      navigator.serviceWorker.addEventListener('controllerchange', () => {
        if (habiaControlador) {
          this.avisarVersionNueva();
        }
      });

      const revisar = (): void => {
        void registro.update().catch(() => undefined);
        void this.revisarVersion();
      };
      setInterval(revisar, REVISAR_CADA_MS);
      document.addEventListener('visibilitychange', () => {
        if (document.visibilityState === 'visible') {
          revisar();
        }
      });
    } catch (error) {
      console.warn('No se pudo registrar el service worker', error);
    }
  }

  /** Compara el index.html publicado con el que se está usando */
  private async revisarVersion(): Promise<void> {
    if (!this.versionActual || !navigator.onLine) {
      return;
    }
    try {
      const respuesta = await fetch('/index.html', { cache: 'no-store' });
      const publicada = respuesta.ok ? scriptPrincipal(await respuesta.text()) : null;
      if (publicada && publicada !== this.versionActual) {
        this.avisarVersionNueva();
      }
    } catch {
      // Sin conexión: se revisa la próxima vez
    }
  }

  private avisarVersionNueva(): void {
    if (this.avisado) {
      return;
    }
    this.avisado = true;
    toast.info(conMarca('Hay una versión nueva de Nexus'), {
      duration: Number.POSITIVE_INFINITY,
      action: { label: 'Actualizar', onClick: () => window.location.reload() },
    });
  }
}
