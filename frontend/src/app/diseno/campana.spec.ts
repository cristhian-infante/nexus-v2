import { describe, expect, it } from 'vitest';
import { haceCuanto, iconoDeAviso } from './campana';

describe('haceCuanto', () => {
  const ahora = new Date('2026-10-23T12:00:00');

  it('muestra minutos, horas y días', () => {
    expect(haceCuanto('2026-10-23T11:59:50', ahora)).toBe('ahora');
    expect(haceCuanto('2026-10-23T11:55:00', ahora)).toBe('hace 5 min');
    expect(haceCuanto('2026-10-23T09:00:00', ahora)).toBe('hace 3 h');
    expect(haceCuanto('2026-10-20T12:00:00', ahora)).toBe('hace 3 d');
  });
});

describe('iconoDeAviso', () => {
  it('convierte el nombre guardado y cubre los casos sin ícono conocido', () => {
    expect(iconoDeAviso('file-up')).toBe('lucideFileUp');
    expect(iconoDeAviso('message-circle-question')).toBe('lucideMessageCircleQuestion');
    expect(iconoDeAviso('alerta')).toBe('lucideTriangleAlert');
    expect(iconoDeAviso(undefined, 'vencido')).toBe('lucideTriangleAlert');
    expect(iconoDeAviso('no-existe')).toBe('lucideBell');
    expect(iconoDeAviso(undefined)).toBe('lucideBell');
  });
});
