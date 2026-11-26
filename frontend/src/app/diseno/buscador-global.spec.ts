import { describe, expect, it } from 'vitest';
import {
  GrupoBusqueda,
  ResultadoBusqueda,
  accionesQueCoinciden,
  esAtajoDeBusqueda,
  indexar,
  moverSeleccion,
} from './buscador-global';

describe('accionesQueCoinciden', () => {
  const todo = () => true;

  it('encuentra la acción por el inicio de sus palabras, sin importar tildes ni mayúsculas', () => {
    expect(accionesQueCoinciden('asig', todo).map((a) => a.titulo)).toEqual([
      'Asignar equipo',
      'Equipos asignados sin persona',
    ]);
    expect(accionesQueCoinciden('nuevo tick', todo).map((a) => a.titulo)).toEqual(['Nuevo ticket']);
    expect(accionesQueCoinciden('DEVOLUCIÓN', todo).map((a) => a.titulo)).toEqual(['Mis actas']);
    expect(accionesQueCoinciden('', todo)).toEqual([]);
  });

  it('no ofrece lo que el usuario no puede hacer', () => {
    const soloSinPermiso = (permiso?: string) => !permiso;
    expect(accionesQueCoinciden('asignar', soloSinPermiso)).toEqual([]);
    expect(accionesQueCoinciden('actas', soloSinPermiso).map((a) => a.titulo)).toEqual([
      'Mis actas',
    ]);
  });
});

const resultado = (titulo: string): ResultadoBusqueda => ({
  tipo: 'equipo',
  codigo: null,
  titulo,
  subtitulo: null,
  ruta: '/x',
  exacto: false,
});

describe('indexar', () => {
  it('numera los resultados en el orden en que se muestran, grupo por grupo', () => {
    const grupos: GrupoBusqueda[] = [
      { tipo: 'equipos', etiqueta: 'Equipos', resultados: [resultado('A'), resultado('B')] },
      { tipo: 'tickets', etiqueta: 'Tickets', resultados: [resultado('C')] },
    ];

    const indexados = indexar(grupos);

    expect(indexados.flatMap((g) => g.resultados.map((r) => [r.titulo, r.indice]))).toEqual([
      ['A', 0],
      ['B', 1],
      ['C', 2],
    ]);
    expect(indexar([])).toEqual([]);
  });
});

describe('moverSeleccion', () => {
  it('baja, sube y da la vuelta en los extremos', () => {
    expect(moverSeleccion(0, 1, 3)).toBe(1);
    expect(moverSeleccion(2, 1, 3)).toBe(0);
    expect(moverSeleccion(0, -1, 3)).toBe(2);
  });

  it('sin selección empieza por el primero (abajo) o el último (arriba); sin resultados no hay selección', () => {
    expect(moverSeleccion(-1, 1, 3)).toBe(0);
    expect(moverSeleccion(-1, -1, 3)).toBe(2);
    expect(moverSeleccion(0, 1, 0)).toBe(-1);
  });
});

describe('esAtajoDeBusqueda', () => {
  const tecla = (key: string, modificadores: Partial<KeyboardEvent> = {}) => ({
    key,
    ctrlKey: false,
    metaKey: false,
    altKey: false,
    shiftKey: false,
    ...modificadores,
  });

  it('acepta Ctrl+K y Cmd+K, nada más', () => {
    expect(esAtajoDeBusqueda(tecla('k', { ctrlKey: true }))).toBe(true);
    expect(esAtajoDeBusqueda(tecla('K', { metaKey: true }))).toBe(true);
    expect(esAtajoDeBusqueda(tecla('k'))).toBe(false);
    expect(esAtajoDeBusqueda(tecla('k', { ctrlKey: true, shiftKey: true }))).toBe(false);
    expect(esAtajoDeBusqueda(tecla('j', { ctrlKey: true }))).toBe(false);
  });

  it('no falla con el keydown sin tecla del autocompletado', () => {
    expect(esAtajoDeBusqueda(tecla(undefined as unknown as string, { ctrlKey: true }))).toBe(false);
  });
});
