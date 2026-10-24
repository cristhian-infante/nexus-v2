import { describe, expect, it } from 'vitest';
import { estadoInactividad } from './inactividad';

describe('estadoInactividad', () => {
  const ahora = new Date('2026-10-24T12:00:00').getTime();
  const haceMinutos = (minutos: number): number => ahora - minutos * 60_000;

  it('avisa en el minuto 19 y cierra a los 20 minutos sin actividad', () => {
    expect(estadoInactividad(haceMinutos(0), ahora)).toBe('activo');
    expect(estadoInactividad(haceMinutos(18.9), ahora)).toBe('activo');
    expect(estadoInactividad(haceMinutos(19), ahora)).toBe('aviso');
    expect(estadoInactividad(haceMinutos(20), ahora)).toBe('cerrar');
    expect(estadoInactividad(haceMinutos(45), ahora)).toBe('cerrar');
  });
});
