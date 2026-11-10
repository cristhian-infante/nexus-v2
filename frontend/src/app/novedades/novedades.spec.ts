import { describe, expect, it } from 'vitest';
import { ICONOS_NOVEDADES, VERSIONES, VersionNovedades } from './novedades.datos';
import {
  debeMostrarAviso,
  llevaEtiquetaNuevo,
  novedadesDe,
  puntosDelAviso,
  puntosVisibles,
  versionExacta,
  versionMenor,
} from './novedades';

const version: VersionNovedades = {
  version: '2.1',
  fecha: '2026-11-02',
  titulo: 'Prueba',
  nuevo: [
    { texto: 'Para todos', destacado: true },
    { texto: 'Solo TI', permiso: 'inventario.mantenimientos.ver', destacado: true },
    { texto: 'No destacado' },
  ],
  movido: [{ texto: 'Movido para TI', permiso: 'inventario.actas.ver-todas', destacado: true }],
  nuevasEnElMenu: ['/inventario/mantenimientos'],
};

const sinPermisos = (permiso?: string | null): boolean => !permiso;
const conPermisos =
  (...permisos: string[]) =>
  (permiso?: string | null): boolean =>
    !permiso || permisos.includes(permiso);

describe('versionMenor', () => {
  it('se queda con mayor.menor, con o sin "v"', () => {
    expect(versionMenor('2.1.3')).toBe('2.1');
    expect(versionMenor('v2.1.0')).toBe('2.1');
    expect(versionMenor('desarrollo')).toBeNull();
    expect(versionMenor(null)).toBeNull();
  });
});

describe('versionExacta', () => {
  it('se queda con mayor.menor.corrección, sin "v" ni sufijos', () => {
    expect(versionExacta('2.7.3')).toBe('2.7.3');
    expect(versionExacta('v2.7.3-SNAPSHOT')).toBe('2.7.3');
    expect(versionExacta('2.7')).toBe('2.7');
    expect(versionExacta('desarrollo')).toBeNull();
  });
});

describe('filtrado por permisos', () => {
  it('cada usuario ve solo los puntos que puede usar', () => {
    expect(puntosVisibles(version.nuevo, sinPermisos).map((p) => p.texto)).toEqual([
      'Para todos',
      'No destacado',
    ]);
    expect(
      puntosVisibles(version.nuevo, conPermisos('inventario.mantenimientos.ver')),
    ).toHaveLength(3);
  });

  it('el aviso lleva solo los destacados visibles, hasta 6', () => {
    expect(puntosDelAviso(version, sinPermisos).map((p) => p.texto)).toEqual(['Para todos']);
    expect(
      puntosDelAviso(
        version,
        conPermisos('inventario.mantenimientos.ver', 'inventario.actas.ver-todas'),
      ).map((p) => p.texto),
    ).toEqual(['Para todos', 'Solo TI', 'Movido para TI']);
    const muchos: VersionNovedades = {
      ...version,
      nuevo: Array.from({ length: 9 }, (_, i) => ({ texto: `p${i}`, destacado: true })),
    };
    expect(puntosDelAviso(muchos, sinPermisos)).toHaveLength(6);
  });
});

describe('debeMostrarAviso', () => {
  const versiones = [version];

  it('sale si el usuario no vio esta versión y hay algo para él', () => {
    expect(debeMostrarAviso({ version: '2.1.0', versionVista: null }, sinPermisos, versiones)).toBe(
      true,
    );
    expect(
      debeMostrarAviso({ version: '2.1.0', versionVista: '2.0.0' }, sinPermisos, versiones),
    ).toBe(true);
  });

  it('no se repite en la misma versión ni en sus correcciones', () => {
    expect(
      debeMostrarAviso({ version: '2.1.0', versionVista: '2.1.0' }, sinPermisos, versiones),
    ).toBe(false);
    expect(
      debeMostrarAviso({ version: '2.1.2', versionVista: '2.1.0' }, sinPermisos, versiones),
    ).toBe(false);
  });

  it('no sale sin notas para esa versión ni sin puntos visibles', () => {
    expect(debeMostrarAviso({ version: '3.0.0', versionVista: null }, sinPermisos, versiones)).toBe(
      false,
    );
    const soloTi: VersionNovedades = {
      ...version,
      nuevo: [{ texto: 'Solo TI', permiso: 'x', destacado: true }],
      movido: [],
    };
    expect(debeMostrarAviso({ version: '2.1.0', versionVista: null }, sinPermisos, [soloTi])).toBe(
      false,
    );
  });
});

describe('llevaEtiquetaNuevo', () => {
  const antes = new Date('2026-11-10T10:00:00');

  it('marca las pantallas nuevas de la versión mientras no se entra a ellas', () => {
    expect(llevaEtiquetaNuevo('/inventario/mantenimientos', version, new Set(), antes)).toBe(true);
    expect(llevaEtiquetaNuevo('/inventario/equipos', version, new Set(), antes)).toBe(false);
    expect(
      llevaEtiquetaNuevo(
        '/inventario/mantenimientos',
        version,
        new Set(['/inventario/mantenimientos']),
        antes,
      ),
    ).toBe(false);
    expect(llevaEtiquetaNuevo(undefined, version, new Set(), antes)).toBe(false);
  });

  it('desaparece a los 30 días de la versión', () => {
    expect(
      llevaEtiquetaNuevo(
        '/inventario/mantenimientos',
        version,
        new Set(),
        new Date('2026-12-01T23:59:00'),
      ),
    ).toBe(true);
    expect(
      llevaEtiquetaNuevo(
        '/inventario/mantenimientos',
        version,
        new Set(),
        new Date('2026-12-02T00:00:00'),
      ),
    ).toBe(false);
  });
});

describe('notas de versión', () => {
  it('la versión más reciente va primero y sin versión reconocible se usa esa', () => {
    expect(novedadesDe('desarrollo')).toBe(VERSIONES[0]);
    expect(novedadesDe('2.0.5')?.version).toBe('2.0');
  });

  it('cada ícono está registrado y cada versión tiene fecha válida', () => {
    for (const v of VERSIONES) {
      expect(Number.isNaN(new Date(`${v.fecha}T00:00:00`).getTime())).toBe(false);
      for (const punto of [
        ...(v.nuevo ?? []),
        ...(v.mejorado ?? []),
        ...(v.corregido ?? []),
        ...(v.movido ?? []),
      ]) {
        if (punto.icono) {
          expect(Object.keys(ICONOS_NOVEDADES)).toContain(punto.icono);
        }
        // La versión que lo trajo es una corrección de la suya (un punto de la 2.7 llega en 2.7.x)
        if (punto.desde) {
          expect(punto.desde.startsWith(`${v.version}.`)).toBe(true);
          expect(punto.desde).toMatch(/^\d+\.\d+\.\d+$/);
        }
      }
    }
  });
});
