import { registerLocaleData } from '@angular/common';
import { provideHttpClient, withXsrfConfiguration } from '@angular/common/http';
import localeEsPe from '@angular/common/locales/es-PE';
import { ApplicationConfig, LOCALE_ID, provideBrowserGlobalErrorListeners } from '@angular/core';
import { provideRouter, withComponentInputBinding } from '@angular/router';
import { routes } from './app.routes';
import { CONFIGURACION, ConfiguracionNexus } from './nucleo/configuracion';

/** Fechas en español de Perú ("viernes 23 de octubre"); los números usan los mismos separadores que en-US */
registerLocaleData(localeEsPe);

export function crearConfiguracionApp(configuracion: ConfiguracionNexus): ApplicationConfig {
  return {
    providers: [
      provideBrowserGlobalErrorListeners(),
      provideRouter(routes, withComponentInputBinding()),
      // La sesión va en cookie (login con Microsoft en el servidor, como v1). El token CSRF que deja
      // Spring en la cookie XSRF-TOKEN se devuelve solo en el encabezado X-XSRF-TOKEN.
      provideHttpClient(withXsrfConfiguration({ cookieName: 'XSRF-TOKEN', headerName: 'X-XSRF-TOKEN' })),
      { provide: LOCALE_ID, useValue: 'es-PE' },
      { provide: CONFIGURACION, useValue: configuracion },
    ],
  };
}
