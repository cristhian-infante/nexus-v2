import { provideHttpClient, withXsrfConfiguration } from '@angular/common/http';
import { ApplicationConfig, provideBrowserGlobalErrorListeners } from '@angular/core';
import { provideRouter, withComponentInputBinding } from '@angular/router';
import { routes } from './app.routes';
import { CONFIGURACION, ConfiguracionNexus } from './nucleo/configuracion';

export function crearConfiguracionApp(configuracion: ConfiguracionNexus): ApplicationConfig {
  return {
    providers: [
      provideBrowserGlobalErrorListeners(),
      provideRouter(routes, withComponentInputBinding()),
      // La sesión va en cookie (login con Microsoft en el servidor, como v1). El token CSRF que deja
      // Spring en la cookie XSRF-TOKEN se devuelve solo en el encabezado X-XSRF-TOKEN.
      provideHttpClient(withXsrfConfiguration({ cookieName: 'XSRF-TOKEN', headerName: 'X-XSRF-TOKEN' })),
      { provide: CONFIGURACION, useValue: configuracion },
    ],
  };
}
