import { HTTP_INTERCEPTORS } from '@angular/common/http';
import { Provider } from '@angular/core';
import {
  MSAL_GUARD_CONFIG,
  MSAL_INSTANCE,
  MSAL_INTERCEPTOR_CONFIG,
  MsalBroadcastService,
  MsalGuard,
  MsalGuardConfiguration,
  MsalInterceptor,
  MsalInterceptorConfiguration,
  MsalService,
} from '@azure/msal-angular';
import {
  BrowserCacheLocation,
  InteractionType,
  IPublicClientApplication,
  PublicClientApplication,
} from '@azure/msal-browser';
import { ConfiguracionNexus } from './configuracion';

/** Instancia de MSAL: login con la cuenta de Microsoft de la organización (un solo tenant, como v1). */
export async function crearMsal(configuracion: ConfiguracionNexus): Promise<IPublicClientApplication> {
  const msal = new PublicClientApplication({
    auth: {
      clientId: configuracion.entra.clientId,
      authority: `https://login.microsoftonline.com/${configuracion.entra.tenantId}`,
      redirectUri: window.location.origin,
      postLogoutRedirectUri: window.location.origin,
    },
    cache: { cacheLocation: BrowserCacheLocation.LocalStorage },
  });

  await msal.initialize();

  return msal;
}

/**
 * MSAL en Angular: el guard pide iniciar sesión y el interceptor agrega el token de Microsoft a
 * cada pedido a la API (y a nada más).
 */
export function proveedoresDeAutenticacion(msal: IPublicClientApplication, configuracion: ConfiguracionNexus): Provider[] {
  const scopes = [configuracion.entra.apiScope];

  return [
    { provide: MSAL_INSTANCE, useValue: msal },
    {
      provide: MSAL_GUARD_CONFIG,
      useValue: { interactionType: InteractionType.Redirect, authRequest: { scopes } } satisfies MsalGuardConfiguration,
    },
    {
      provide: MSAL_INTERCEPTOR_CONFIG,
      useValue: {
        interactionType: InteractionType.Redirect,
        protectedResourceMap: new Map([[`${configuracion.apiUrl}/api/*`, scopes]]),
      } satisfies MsalInterceptorConfiguration,
    },
    { provide: HTTP_INTERCEPTORS, useClass: MsalInterceptor, multi: true },
    MsalService,
    MsalGuard,
    MsalBroadcastService,
  ];
}
