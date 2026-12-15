import { agruparPorModelo, valorDeReferencia } from './compra-detalle';

const equipo = (
  cambios: Partial<{
    equipo: string | null;
    empresa: string | null;
    garantiaMeses: number | null;
    precio: number | null;
  }> = {},
) => ({
  equipo: 'Lenovo ThinkPad E14 Gen 7 (16GB)',
  tipoActivo: 'Laptop',
  empresa: 'OCEANO SEAFOOD S.A.',
  garantiaMeses: 36,
  precio: 1133.34 as number | null,
  ...cambios,
});

describe('Equipos de una compra por modelo', () => {
  it('el valor de referencia es el que más se repite, y cuenta los que tienen otro', () => {
    expect(valorDeReferencia([36, 36, 12])).toEqual({ valor: 36, distintos: 1 });
    expect(valorDeReferencia<number | null>([null])).toEqual({ valor: null, distintos: 0 });
  });

  it('agrupa por modelo (los de más equipos primero) con lo que tiene la mayoría y cuántos son distintos', () => {
    const items = [
      equipo(),
      equipo({ equipo: 'Lenovo ThinkPad E16 Gen 3 (16GB)', precio: 1157.31 }),
      equipo(),
      equipo({ precio: 1100 }),
    ];

    const grupos = agruparPorModelo(items, (i) => i.precio);

    expect(grupos.map((g) => [g.modelo, g.items.length])).toEqual([
      ['Lenovo ThinkPad E14 Gen 7 (16GB)', 3],
      ['Lenovo ThinkPad E16 Gen 3 (16GB)', 1],
    ]);
    expect(grupos[0].precio).toEqual({ valor: 1133.34, distintos: 1 });
    expect(grupos[0].empresa.valor).toBe('OCEANO SEAFOOD S.A.');
    expect(grupos[0].garantia.valor).toBe(36);
    expect(grupos[0].distintos).toBe(1);
    expect(grupos[1].distintos).toBe(0);
  });
});
