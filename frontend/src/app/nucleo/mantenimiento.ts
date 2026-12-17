import { HttpErrorResponse, HttpInterceptorFn } from '@angular/common/http';
import { Component, OnDestroy, OnInit, inject, signal } from '@angular/core';
import { catchError, throwError } from 'rxjs';
import { avisos } from './avisos';
import { CONFIGURACION } from './configuracion';

/** Cada cuánto se pregunta si el servidor ya volvió */
const REVISAR_CADA_MS = 5_000;

/** Mientras se publica una versión nueva el servidor no responde: se muestra el aviso en vez de errores sueltos */
export const enMantenimiento = signal(false);

/**
 * El servidor se está actualizando: nginx responde 503 con `mantenimiento: true` mientras el backend
 * se reinicia, y el proxy de la empresa responde 502 mientras se reinicia el frontend.
 */
export function esMantenimiento(error: unknown): boolean {
  if (!(error instanceof HttpErrorResponse)) {
    return false;
  }

  return (
    error.status === 502 ||
    (error.status === 503 &&
      (error.error as { mantenimiento?: boolean } | null)?.mantenimiento === true)
  );
}

/** Cualquier pedido que llegue en plena actualización enciende el aviso; el error sigue su curso */
export const interceptorMantenimiento: HttpInterceptorFn = (pedido, siguiente) =>
  siguiente(pedido).pipe(
    catchError((error: unknown) => {
      if (esMantenimiento(error)) {
        enMantenimiento.set(true);
      }

      return throwError(() => error);
    }),
  );

/**
 * Pantalla "Estamos actualizando Nexus": tapa la aplicación y pregunta cada 5 s si el servidor volvió.
 * Al volver solo se quita (sin recargar), para no perder lo que estaba escrito; si cambió la versión,
 * las pantallas nuevas se traen solas al navegar (version-nueva.ts).
 */
@Component({
  selector: 'nx-mantenimiento',
  template: `
    <div
      class="fixed inset-0 z-[100] flex items-center justify-center bg-background/90 p-4 backdrop-blur-sm"
      role="alertdialog"
      aria-modal="true"
      aria-labelledby="mantenimiento-titulo"
      aria-describedby="mantenimiento-texto"
    >
      <div class="w-full max-w-sm rounded-2xl border bg-card p-6 text-center shadow-lg">
        <div
          class="mx-auto mb-4 size-10 animate-spin rounded-full border-4 border-muted border-t-primary"
          aria-hidden="true"
        ></div>
        <h2 id="mantenimiento-titulo" class="text-lg font-semibold text-balance">
          Estamos actualizando Nexus
        </h2>
        <p id="mantenimiento-texto" class="mt-2 text-sm text-pretty text-muted-foreground">
          Se está publicando una versión nueva. En unos segundos vuelve a funcionar y este aviso se
          quita solo; lo que tenías escrito sigue en pantalla.
        </p>
        <button
          type="button"
          class="mt-5 inline-flex h-10 w-full items-center justify-center rounded-md border px-4 text-sm font-medium transition-colors hover:bg-muted disabled:opacity-50"
          [disabled]="revisando()"
          (click)="revisar()"
        >
          {{ revisando() ? 'Revisando...' : 'Reintentar ahora' }}
        </button>
      </div>
    </div>
  `,
})
export class AvisoMantenimiento implements OnInit, OnDestroy {
  private readonly apiUrl = inject(CONFIGURACION).apiUrl;
  private temporizador?: ReturnType<typeof setInterval>;

  readonly revisando = signal(false);

  ngOnInit(): void {
    this.temporizador = setInterval(() => void this.revisar(), REVISAR_CADA_MS);
  }

  ngOnDestroy(): void {
    clearInterval(this.temporizador);
  }

  /** Cualquier respuesta que no sea de mantenimiento (incluso "sin sesión") quiere decir que el servidor volvió */
  async revisar(): Promise<void> {
    if (this.revisando()) {
      return;
    }
    this.revisando.set(true);
    try {
      const respuesta = await fetch(`${this.apiUrl}/api/yo`, {
        credentials: 'include',
        cache: 'no-store',
      });
      if (![502, 503, 504].includes(respuesta.status)) {
        enMantenimiento.set(false);
        avisos.exito('Nexus ya está disponible. Si algo no se guardó, vuelve a intentarlo.');
      }
    } catch {
      // Sin respuesta todavía: se vuelve a preguntar
    } finally {
      this.revisando.set(false);
    }
  }
}
