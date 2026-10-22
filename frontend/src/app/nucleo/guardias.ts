import { inject } from '@angular/core';
import { CanActivateFn, Router } from '@angular/router';
import { ErrorApi } from './api.service';
import { SesionService } from './sesion.service';

/** Ruta del backend que inicia el login con Microsoft (Spring Security, igual que v1) */
export const INICIAR_SESION = '/oauth2/authorization/microsoft';

/**
 * Carga el usuario de Nexus (GET /api/yo). Sin sesión, lleva al login de Microsoft; si Microsoft
 * rechazó el ingreso (usuario inexistente o inactivo), muestra el motivo en vez de reintentar.
 */
export const conUsuario: CanActivateFn = async (ruta) => {
  const sesion = inject(SesionService);
  const router = inject(Router);

  const errorLogin = ruta.queryParamMap.get('errorLogin');
  if (errorLogin) {
    return router.createUrlTree(['/sin-acceso'], { queryParams: { motivo: errorLogin } });
  }

  if (sesion.usuario()) {
    return true;
  }

  try {
    await sesion.cargar();

    return true;
  } catch (error) {
    if (ErrorApi.desde(error).estado === 401) {
      window.location.href = INICIAR_SESION;

      return false;
    }

    return router.createUrlTree(['/sin-acceso'], { queryParams: { motivo: ErrorApi.desde(error).message } });
  }
};

/** La ruta pide un permiso en data.permiso (como el middleware "permission:" de v1). */
export const conPermiso: CanActivateFn = (ruta) => {
  const sesion = inject(SesionService);

  return sesion.puede(ruta.data['permiso']) || inject(Router).createUrlTree(['/'], { queryParams: { sinPermiso: 1 } });
};
