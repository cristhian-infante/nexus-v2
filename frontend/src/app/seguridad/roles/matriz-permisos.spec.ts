import { construirArbol, estadoDe, filtrarArbol, idsDe } from './matriz-permisos';

const permisos = [
  { id: 1, nombre: 'seguridad.usuarios.editar' },
  { id: 2, nombre: 'seguridad.usuarios.ver' },
  { id: 3, nombre: 'inventario.firmas-usuarios.ver' },
  { id: 4, nombre: 'seguridad.roles.asignar-permisos' },
  { id: 5, nombre: 'sin-modulo' },
];

describe('matriz de permisos', () => {
  it('agrupa por módulo y submódulo, con las acciones en el orden de v1', () => {
    const arbol = construirArbol(permisos);

    expect(arbol.map((grupo) => grupo.clave)).toEqual(['inventario', 'seguridad']);
    const usuarios = arbol[1].subgrupos.find((subgrupo) => subgrupo.clave === 'seguridad.usuarios')!;
    expect(usuarios.acciones.map((accion) => accion.etiqueta)).toEqual(['Ver', 'Editar']);
    expect(arbol[0].subgrupos[0].etiqueta).toBe('Firmas Usuarios');
    expect(arbol[1].subgrupos[0].acciones[0].etiqueta).toBe('Asignar permisos');
  });

  it('busca por permiso o etiqueta', () => {
    const arbol = filtrarArbol(construirArbol(permisos), 'firmas');

    expect(arbol.length).toBe(1);
    expect(idsDe(arbol[0])).toEqual([3]);
  });

  it('calcula el estado tri-estado de un grupo', () => {
    const seguridad = construirArbol(permisos)[1];

    expect(estadoDe(idsDe(seguridad), new Set())).toBe('ninguno');
    expect(estadoDe(idsDe(seguridad), new Set([1]))).toBe('algunos');
    expect(estadoDe(idsDe(seguridad), new Set([1, 2, 4]))).toBe('todos');
  });
});
