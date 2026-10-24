import { inject } from '@angular/core';
import { CanActivateFn, Router } from '@angular/router';
import { ErrorApi } from './api.service';
import { SesionService } from './sesion.service';

/** Ruta del backend que inicia el login con Microsoft (Spring Security, igual que v1) */
export const INICIAR_SESION = '/oauth2/authorization/microsoft';

/** Adónde volver después del login (Microsoft siempre regresa a la raíz) */
const VOLVER_A = 'nexus.volverA';

/**
 * Carga el usuario de Nexus (GET /api/yo). Sin sesión, muestra la portada de ingreso y recuerda la
 * página pedida; si Microsoft rechazó el ingreso (usuario inexistente o inactivo), la portada muestra
 * el motivo.
 */
export const conUsuario: CanActivateFn = async (ruta, estado) => {
  const sesion = inject(SesionService);
  const router = inject(Router);

  const errorLogin = ruta.queryParamMap.get('errorLogin');
  if (errorLogin) {
    return router.createUrlTree(['/ingresar'], { queryParams: { motivo: errorLogin } });
  }

  if (sesion.usuario()) {
    return true;
  }

  try {
    await sesion.cargar();

    const volverA = leerVolverA();
    if (volverA && volverA !== estado.url) {
      return router.parseUrl(volverA);
    }

    return true;
  } catch (error) {
    if (ErrorApi.desde(error).estado === 401) {
      guardarVolverA(estado.url);

      return router.createUrlTree(['/ingresar']);
    }

    return router.createUrlTree(['/sin-acceso'], { queryParams: { motivo: ErrorApi.desde(error).message } });
  }
};

/** La ruta pide un permiso en data.permiso (como el middleware "permission:" de v1). */
export const conPermiso: CanActivateFn = (ruta) => {
  const sesion = inject(SesionService);

  return sesion.puede(ruta.data['permiso']) || inject(Router).createUrlTree(['/'], { queryParams: { sinPermiso: 1 } });
};

function guardarVolverA(url: string): void {
  try {
    if (url && url !== '/') {
      sessionStorage.setItem(VOLVER_A, url);
    }
  } catch {
    // Sin almacenamiento: se vuelve al inicio
  }
}

function leerVolverA(): string | null {
  try {
    const url = sessionStorage.getItem(VOLVER_A);
    sessionStorage.removeItem(VOLVER_A);
    return url;
  } catch {
    return null;
  }
}
