import { inject } from '@angular/core';
import { CanActivateFn, Router } from '@angular/router';
import { SesionService } from './sesion.service';

/** Carga el usuario de Nexus (GET /api/yo) una vez que hay sesión de Microsoft. */
export const conUsuario: CanActivateFn = async () => {
  const sesion = inject(SesionService);

  if (!sesion.usuario()) {
    await sesion.cargar();
  }

  return true;
};

/** La ruta pide un permiso en data.permiso (como el middleware "permission:" de v1). */
export const conPermiso: CanActivateFn = (ruta) => {
  const sesion = inject(SesionService);

  return sesion.puede(ruta.data['permiso']) || inject(Router).createUrlTree(['/'], { queryParams: { sinPermiso: 1 } });
};
