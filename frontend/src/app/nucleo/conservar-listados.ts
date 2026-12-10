import { ComponentRef } from '@angular/core';
import {
  ActivatedRouteSnapshot,
  BaseRouteReuseStrategy,
  DetachedRouteHandle,
} from '@angular/router';

/**
 * Lo último que se sabe de la navegación en curso (lo actualiza app.config con los eventos del
 * router; la estrategia no puede inyectar el Router porque el Router la inyecta a ella).
 */
export const navegacion = {
  /** URL de la que se sale */
  desde: '',
  /** 'popstate' si es el botón Atrás/Adelante del navegador */
  disparador: '' as string,
  /** Desplazamiento a devolver al listado que se acaba de reenganchar */
  desplazamientoPendiente: null as number | null,
};

/**
 * Parámetros de la URL que solo guardan cómo se mira un listado (búsqueda, página, orden y filtros, ver
 * conservarEnUrl): no hacen otra pantalla, así que no cuentan para reconocer la guardada. Así el enlace
 * "Volver" (sin parámetros) encuentra la tabla tal como se dejó.
 */
export const PARAMETROS_DE_LISTADO = new Set<string>(['busqueda', 'pagina', 'orden']);

interface Guardado {
  handle: DetachedRouteHandle;
  desplazamiento: number;
}

/**
 * Listados que se conservan tal cual (búsqueda, filtros, página, orden, desplazamiento) al entrar a
 * un registro y volver. Las rutas lo piden con data: { conservar: true }. Se vuelve al listado
 * guardado con el botón Atrás o desde una pantalla que cuelga de él (p. ej. de
 * inventario/equipos/OSFLAP0001 a inventario/equipos); entrar desde el menú lo abre de cero.
 * Si su detalle no cuelga de su URL (Todas las actas está en inventario/actas/todas y cada acta en
 * inventario/actas/15), la ruta dice de dónde se vuelve con data: { volverDesde: '/inventario/actas/' }.
 */
export class ConservarListados extends BaseRouteReuseStrategy {
  private readonly guardados = new Map<string, Guardado>();

  override shouldDetach(ruta: ActivatedRouteSnapshot): boolean {
    return ruta.data['conservar'] === true;
  }

  override store(ruta: ActivatedRouteSnapshot, handle: DetachedRouteHandle | null): void {
    const clave = ConservarListados.clave(ruta);
    if (handle) {
      this.descartar(clave);
      this.guardados.set(clave, { handle, desplazamiento: window.scrollY });
    } else {
      this.guardados.delete(clave);
    }
  }

  override shouldAttach(ruta: ActivatedRouteSnapshot): boolean {
    const clave = ConservarListados.clave(ruta);
    if (!this.guardados.has(clave)) {
      return false;
    }
    const camino = clave.split('?')[0];
    const desde = navegacion.desde.split(/[?#]/)[0];
    if (navegacion.disparador === 'popstate' || desde.startsWith(camino + '/')) {
      return true;
    }
    const volverDesde = ruta.data['volverDesde'] as string | undefined;
    if (volverDesde && desde.startsWith(volverDesde) && desde !== camino) {
      return true;
    }

    // Se entra de nuevo (menú, enlace): el guardado ya no sirve
    this.descartar(clave);
    return false;
  }

  override retrieve(ruta: ActivatedRouteSnapshot): DetachedRouteHandle | null {
    if (ruta.data['conservar'] !== true) {
      return null;
    }
    const guardado = this.guardados.get(ConservarListados.clave(ruta));
    if (guardado) {
      navegacion.desplazamientoPendiente = guardado.desplazamiento;
    }

    return guardado?.handle ?? null;
  }

  /** La URL de la ruta ("/inventario/equipos?vista=x"): cada vista con parámetros se guarda aparte. */
  private static clave(ruta: ActivatedRouteSnapshot): string {
    const camino = ruta.pathFromRoot
      .flatMap((r) => r.url.map((segmento) => segmento.path))
      .join('/');
    const parametros = new URLSearchParams(
      Object.entries(ruta.queryParams)
        .filter(([clave]) => !PARAMETROS_DE_LISTADO.has(clave))
        .map(([clave, valor]) => [clave, String(valor)]),
    ).toString();

    return '/' + camino + (parametros ? '?' + parametros : '');
  }

  /** Destruye la pantalla guardada (si no, quedaría viva en memoria). */
  private descartar(clave: string): void {
    const guardado = this.guardados.get(clave);
    if (guardado) {
      (guardado.handle as { componentRef?: ComponentRef<unknown> }).componentRef?.destroy();
      this.guardados.delete(clave);
    }
  }
}
