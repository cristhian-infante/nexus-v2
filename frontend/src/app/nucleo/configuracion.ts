import { InjectionToken } from '@angular/core';

/**
 * Configuración que se lee al arrancar desde /config.json: un mismo build sirve para pruebas y
 * producción, solo cambia ese archivo.
 */
export interface ConfiguracionNexus {
  /**
   * URL de la API. Vacía = el mismo origen que Angular (en desarrollo, el proxy de "ng serve"
   * lleva /api, /oauth2 y /auth al backend). Así la cookie de sesión y la del token CSRF valen.
   */
  apiUrl: string;
}

export const CONFIGURACION = new InjectionToken<ConfiguracionNexus>('ConfiguracionNexus');

export async function cargarConfiguracion(): Promise<ConfiguracionNexus> {
  const respuesta = await fetch('config.json', { cache: 'no-store' });

  if (!respuesta.ok) {
    throw new Error('No se pudo leer config.json');
  }

  return respuesta.json();
}
