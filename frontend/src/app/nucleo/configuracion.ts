import { InjectionToken } from '@angular/core';

/**
 * Configuración que se lee al arrancar desde /config.json: un mismo build sirve para pruebas y
 * producción, solo cambia ese archivo (en Docker se monta o se genera al iniciar el contenedor).
 */
export interface ConfiguracionNexus {
  /** URL de la API de Spring Boot, sin barra final */
  apiUrl: string;
  entra: {
    /** Application (client) ID de la app de Nexus v2 en Microsoft Entra */
    clientId: string;
    tenantId: string;
    /** Scope que expone la API, por ejemplo "api://nexus/acceso" */
    apiScope: string;
  };
}

export const CONFIGURACION = new InjectionToken<ConfiguracionNexus>('ConfiguracionNexus');

export async function cargarConfiguracion(): Promise<ConfiguracionNexus> {
  const respuesta = await fetch('config.json', { cache: 'no-store' });

  if (!respuesta.ok) {
    throw new Error('No se pudo leer config.json');
  }

  return respuesta.json();
}
