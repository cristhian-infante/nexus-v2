import { describe, expect, it } from 'vitest';
import { PrecioDelModelo, precioAlElegirEquipo } from './asignaciones.modelo';

const delModelo = (precio: number, moneda: 'PEN' | 'USD' = 'PEN'): PrecioDelModelo => ({
  precio,
  moneda,
  actualizadoEn: '2026-12-01T10:00:00',
  porRevisar: false,
});

describe('precioAlElegirEquipo', () => {
  it('sin precio escrito propone el del modelo del equipo', () => {
    expect(
      precioAlElegirEquipo({ precio: null, moneda: 'PEN' }, null, delModelo(3500, 'USD')),
    ).toEqual({
      precio: 3500,
      moneda: 'USD',
    });
  });

  it('al cambiar de equipo reemplaza el precio propuesto si no se tocó', () => {
    const antes = delModelo(3500, 'USD');
    expect(precioAlElegirEquipo({ precio: 3500, moneda: 'USD' }, antes, delModelo(1200))).toEqual({
      precio: 1200,
      moneda: 'PEN',
    });
    // El nuevo equipo no tiene precio en su modelo: queda vacío
    expect(precioAlElegirEquipo({ precio: 3500, moneda: 'USD' }, antes, null)).toEqual({
      precio: null,
      moneda: 'PEN',
    });
  });

  it('respeta el precio que se escribió a mano', () => {
    expect(
      precioAlElegirEquipo({ precio: 2800, moneda: 'PEN' }, delModelo(3500), delModelo(1200)),
    ).toEqual({
      precio: 2800,
      moneda: 'PEN',
    });
  });
});
