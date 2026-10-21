import { provideHttpClient, withInterceptorsFromDi } from '@angular/common/http';
import { ApplicationConfig, provideBrowserGlobalErrorListeners } from '@angular/core';
import { provideRouter, withComponentInputBinding } from '@angular/router';
import { IPublicClientApplication } from '@azure/msal-browser';
import { routes } from './app.routes';
import { proveedoresDeAutenticacion } from './nucleo/autenticacion';
import { CONFIGURACION, ConfiguracionNexus } from './nucleo/configuracion';

export function crearConfiguracionApp(configuracion: ConfiguracionNexus, msal: IPublicClientApplication): ApplicationConfig {
  return {
    providers: [
      provideBrowserGlobalErrorListeners(),
      provideRouter(routes, withComponentInputBinding()),
      // El interceptor de MSAL es de clase: se registra con withInterceptorsFromDi
      provideHttpClient(withInterceptorsFromDi()),
      { provide: CONFIGURACION, useValue: configuracion },
      ...proveedoresDeAutenticacion(msal, configuracion),
    ],
  };
}
