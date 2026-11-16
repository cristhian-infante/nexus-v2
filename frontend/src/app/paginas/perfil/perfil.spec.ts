import { describe, expect, it } from 'vitest';
import { antiguedad, nombrePropio } from './perfil';

describe('nombrePropio', () => {
  it('pasa los nombres de RR.HH. (en mayúsculas) a nombre propio, con tildes y eñes', () => {
    expect(nombrePropio('MUÑOZ ALEMAN JONATHAN SEGUNDO')).toBe('Muñoz Aleman Jonathan Segundo');
    expect(nombrePropio('ASISTENTE DE INFRAESTRUCTURA TI')).toBe('Asistente de Infraestructura TI');
    expect(nombrePropio('VASCONES DE ALBERTIS DE PINILLOS MARIA TERESA')).toBe(
      'Vascones de Albertis de Pinillos Maria Teresa',
    );
    expect(nombrePropio(null)).toBeNull();
  });
});

describe('antiguedad', () => {
  it('cuenta años y meses desde la fecha de ingreso', () => {
    const hoy = new Date(2026, 10, 16);
    expect(antiguedad('2024-11-18', hoy)).toBe('1 año y 11 meses');
    expect(antiguedad('2024-11-16', hoy)).toBe('2 años');
    expect(antiguedad('2026-10-01', hoy)).toBe('1 mes');
    expect(antiguedad('2026-11-02', hoy)).toBeNull();
    expect(antiguedad(null, hoy)).toBeNull();
  });
});
