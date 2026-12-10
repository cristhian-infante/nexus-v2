import { NavigationError } from '@angular/router';
import { esPantallaDeOtraVersion, recargarSiEsOtraVersion } from './version-nueva';

/** Un sessionStorage de prueba */
function almacen(): Pick<Storage, 'getItem' | 'setItem'> {
  const datos = new Map<string, string>();

  return {
    getItem: (clave) => datos.get(clave) ?? null,
    setItem: (clave, valor) => void datos.set(clave, valor),
  };
}

const falloDeVersion = (url: string): NavigationError =>
  new NavigationError(
    1,
    url,
    new TypeError(
      'Failed to fetch dynamically imported module: https://nexus.osf.pe/chunk-CU0Wgtxu.js',
    ),
  );

describe('version-nueva', () => {
  it('reconoce la pantalla de otra versión en Chrome, Firefox y Safari, y no otros errores', () => {
    expect(
      esPantallaDeOtraVersion(new TypeError('Failed to fetch dynamically imported module: x.js')),
    ).toBe(true);
    expect(
      esPantallaDeOtraVersion(new TypeError('error loading dynamically imported module')),
    ).toBe(true);
    expect(esPantallaDeOtraVersion(new TypeError('Importing a module script failed.'))).toBe(true);
    expect(esPantallaDeOtraVersion(new Error('No tienes permiso'))).toBe(false);
  });

  it('abre con la página completa la dirección pedida, una sola vez seguida', () => {
    const visitas: string[] = [];
    const sesion = almacen();
    const ir = (url: string): void => void visitas.push(url);

    expect(recargarSiEsOtraVersion(falloDeVersion('/inventario/equipos'), ir, sesion, 1_000)).toBe(
      true,
    );
    // Si tras recargar vuelve a fallar enseguida, el archivo falta de verdad: no se queda en un ciclo
    expect(recargarSiEsOtraVersion(falloDeVersion('/inventario/equipos'), ir, sesion, 5_000)).toBe(
      false,
    );
    // Pasado un rato (otra publicación) sí vuelve a recargar
    expect(recargarSiEsOtraVersion(falloDeVersion('/inventario/equipos'), ir, sesion, 60_000)).toBe(
      true,
    );

    expect(visitas).toEqual(['/inventario/equipos', '/inventario/equipos']);
  });

  it('otros errores de navegación no recargan', () => {
    const visitas: string[] = [];
    const evento = new NavigationError(1, '/soporte', new Error('No tienes permiso'));

    expect(recargarSiEsOtraVersion(evento, (url) => void visitas.push(url), almacen(), 0)).toBe(
      false,
    );
    expect(visitas).toEqual([]);
  });
});
