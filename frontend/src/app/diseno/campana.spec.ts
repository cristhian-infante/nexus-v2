import { describe, expect, it } from 'vitest';
import { haceCuanto } from './campana';

describe('haceCuanto', () => {
  const ahora = new Date('2026-10-23T12:00:00');

  it('muestra minutos, horas y días', () => {
    expect(haceCuanto('2026-10-23T11:59:50', ahora)).toBe('ahora');
    expect(haceCuanto('2026-10-23T11:55:00', ahora)).toBe('hace 5 min');
    expect(haceCuanto('2026-10-23T09:00:00', ahora)).toBe('hace 3 h');
    expect(haceCuanto('2026-10-20T12:00:00', ahora)).toBe('hace 3 d');
  });
});
