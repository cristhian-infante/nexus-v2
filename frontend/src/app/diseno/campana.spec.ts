import { describe, expect, it } from 'vitest';
import { agruparPorFecha, grupoDeFecha, haceCuanto, iconoDeAviso } from './campana';

describe('agrupar por fecha', () => {
  const ahora = new Date(2026, 10, 10, 15, 0);

  it('pone cada aviso en Hoy, Ayer, Esta semana o Antes', () => {
    expect(grupoDeFecha('2026-11-10T08:00:00', ahora)).toBe('Hoy');
    expect(grupoDeFecha('2026-11-09T23:59:00', ahora)).toBe('Ayer');
    expect(grupoDeFecha('2026-11-05T10:00:00', ahora)).toBe('Esta semana');
    expect(grupoDeFecha('2026-11-01T10:00:00', ahora)).toBe('Antes');
  });

  it('arma los grupos en el orden en que llegan, sin repetir títulos', () => {
    const avisos = [
      '2026-11-10T14:00:00',
      '2026-11-10T09:00:00',
      '2026-11-09T18:00:00',
      '2026-11-02T10:00:00',
    ].map((creadaEn) => ({ creadaEn }));
    expect(agruparPorFecha(avisos, ahora).map((g) => `${g.titulo}:${g.items.length}`)).toEqual([
      'Hoy:2',
      'Ayer:1',
      'Antes:1',
    ]);
    expect(agruparPorFecha([], ahora)).toEqual([]);
  });
});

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
    // Reasignaciones, cambio de fechas de vacaciones y vencimiento de licencias
    expect(iconoDeAviso('user-minus')).toBe('lucideUserMinus');
    expect(iconoDeAviso('calendar-clock')).toBe('lucideCalendarClock');
    expect(iconoDeAviso('calendar-x')).toBe('lucideCalendarX');
    expect(iconoDeAviso('clock')).toBe('lucideClock');
    expect(iconoDeAviso('no-existe')).toBe('lucideBell');
    expect(iconoDeAviso(undefined)).toBe('lucideBell');
  });
});
