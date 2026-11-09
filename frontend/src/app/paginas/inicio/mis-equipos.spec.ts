import { describe, expect, it } from 'vitest';
import {
  iconoDelTipo,
  nombreDelEquipo,
  numeroLegible,
  textoDesde,
  tipoEnPalabras,
} from './mis-equipos';

describe('mis-equipos', () => {
  it('nombra el equipo por su marca y modelo, sin repetir la marca', () => {
    expect(
      nombreDelEquipo({
        fabricante: 'Lenovo',
        modelo: 'ThinkPad E15 2da Gen',
        abreviaturaTipo: 'LAP',
        tipo: 'Laptop',
      }),
    ).toBe('Lenovo ThinkPad E15 2da Gen');
    expect(
      nombreDelEquipo({
        fabricante: 'Honor',
        modelo: 'Honor X5C Plus',
        abreviaturaTipo: 'TLF',
        tipo: 'Smartphone',
      }),
    ).toBe('Honor X5C Plus');
  });

  it('sin modelo, o con una marca o modelo genéricos, lo nombra por su tipo en palabras', () => {
    expect(
      nombreDelEquipo({ fabricante: 'Otros', modelo: 'H81M-K', abreviaturaTipo: 'PC', tipo: 'PC' }),
    ).toBe('Computadora de escritorio');
    expect(
      nombreDelEquipo({ fabricante: null, modelo: null, abreviaturaTipo: 'PC', tipo: 'PC' }),
    ).toBe('Computadora de escritorio');
    expect(
      nombreDelEquipo({
        fabricante: 'HP',
        modelo: 'Otros',
        abreviaturaTipo: 'IMP',
        tipo: 'Impresora',
      }),
    ).toBe('Impresora');
    expect(
      nombreDelEquipo({ fabricante: null, modelo: null, abreviaturaTipo: 'XYZ', tipo: 'Escáner' }),
    ).toBe('Escáner');
  });

  it('elige el ícono y el nombre del tipo por su abreviatura', () => {
    expect(iconoDelTipo({ abreviaturaTipo: 'TLF' })).toBe('lucideSmartphone');
    expect(iconoDelTipo({ abreviaturaTipo: 'lap' })).toBe('lucideLaptop');
    expect(iconoDelTipo({ abreviaturaTipo: null })).toBe('lucidePackage');
    expect(tipoEnPalabras({ abreviaturaTipo: 'TLF', tipo: 'Smartphone' })).toBe('Celular');
  });

  it('dice desde cuándo lo tiene en palabras', () => {
    const ahora = new Date(2026, 10, 9);
    expect(textoDesde('2026-10-02T09:00:00', ahora)).toBe('desde octubre');
    expect(textoDesde('2024-04-14T09:00:00', ahora)).toBe('desde abril de 2024');
  });

  it('separa el número del celular en grupos de tres', () => {
    expect(numeroLegible('987654321')).toBe('987 654 321');
    expect(numeroLegible('014567890')).toBe('014 567 890');
    expect(numeroLegible('51987654321')).toBe('51987654321');
  });
});
