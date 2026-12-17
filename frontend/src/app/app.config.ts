import { registerLocaleData } from '@angular/common';
import { provideHttpClient, withInterceptors, withXsrfConfiguration } from '@angular/common/http';
import localeEsPe from '@angular/common/locales/es-PE';
import {
  ApplicationConfig,
  LOCALE_ID,
  inject,
  provideAppInitializer,
  provideBrowserGlobalErrorListeners,
} from '@angular/core';
import {
  NavigationError,
  NavigationStart,
  RouteReuseStrategy,
  Router,
  TitleStrategy,
  provideRouter,
  withComponentInputBinding,
  withNavigationErrorHandler,
} from '@angular/router';
import { provideSpartanHlm } from '@spartan-ng/helm/utils';
import { routes } from './app.routes';
import { recargarSiEsOtraVersion } from './nucleo/version-nueva';
import { CONFIGURACION, ConfiguracionNexus } from './nucleo/configuracion';
import { interceptorMantenimiento } from './nucleo/mantenimiento';
import { ConservarListados, navegacion } from './nucleo/conservar-listados';
import { TituloConMarca } from './nucleo/marca';

/** Fechas en español de Perú ("viernes 23 de octubre"); los números usan los mismos separadores que en-US */
registerLocaleData(localeEsPe);

export function crearConfiguracionApp(configuracion: ConfiguracionNexus): ApplicationConfig {
  return {
    providers: [
      provideBrowserGlobalErrorListeners(),
      // Las ventanas (diálogos, menús) van debajo de los avisos: si no, un error al guardar en una ventana no se ve
      provideSpartanHlm(),
      // Si se publicó una versión nueva con la pestaña abierta, la pantalla pedida ya no existe: se recarga con la nueva
      provideRouter(
        routes,
        withComponentInputBinding(),
        withNavigationErrorHandler((error: NavigationError) => {
          recargarSiEsOtraVersion(error);
        }),
      ),
      // Los listados quedan tal cual al entrar a un registro y volver (data: { conservar: true })
      { provide: RouteReuseStrategy, useClass: ConservarListados },
      // Los títulos dicen "· Nexus": se muestran con el nombre configurado (APP_NOMBRE)
      { provide: TitleStrategy, useClass: TituloConMarca },
      provideAppInitializer(() => {
        const router = inject(Router);
        router.events.subscribe((evento) => {
          if (evento instanceof NavigationStart) {
            navegacion.desde = router.url;
            navegacion.disparador = evento.navigationTrigger ?? '';
          }
        });
      }),
      // La sesión va en cookie (login con Microsoft en el servidor, como v1). El token CSRF que deja
      // Spring en la cookie XSRF-TOKEN se devuelve solo en el encabezado X-XSRF-TOKEN.
      provideHttpClient(
        withXsrfConfiguration({ cookieName: 'XSRF-TOKEN', headerName: 'X-XSRF-TOKEN' }),
        // Mientras se publica una versión nueva: aviso de mantenimiento en vez de errores sueltos
        withInterceptors([interceptorMantenimiento]),
      ),
      { provide: LOCALE_ID, useValue: 'es-PE' },
      { provide: CONFIGURACION, useValue: configuracion },
    ],
  };
}
