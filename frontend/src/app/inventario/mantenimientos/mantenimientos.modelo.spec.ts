import { describe, expect, it } from 'vitest';
import { ajustarAlRango, nombreDeClave, resumenAvance } from './mantenimientos.modelo';

describe('mantenimientos.modelo', () => {
  it('deja la fecha de cada equipo dentro del periodo (por defecto, el inicio)', () => {
    expect(ajustarAlRango('', '2026-11-02', '2026-11-30')).toBe('2026-11-02');
    expect(ajustarAlRango('2026-10-15', '2026-11-02', '2026-11-30')).toBe('2026-11-02');
    expect(ajustarAlRango('2026-12-05', '2026-11-02', '2026-11-30')).toBe('2026-11-30');
    expect(ajustarAlRango('2026-11-10', '2026-11-02', '2026-11-30')).toBe('2026-11-10');
    expect(ajustarAlRango('2026-11-10', '', '')).toBe('2026-11-10');
  });

  it('calcula el avance sin contar los cancelados', () => {
    expect(resumenAvance(['FIRMADO', 'SIN_FIRMA', 'POR_FIRMAR', 'PENDIENTE', 'CANCELADO'])).toEqual({ total: 4, terminados: 2, porFirmar: 1, porcentaje: 50 });
    expect(resumenAvance([])).toEqual({ total: 0, terminados: 0, porFirmar: 0, porcentaje: 0 });
  });

  it('arma un nombre legible desde la clave de una tarea', () => {
    expect(nombreDeClave('limpieza_interna')).toBe('Limpieza interna');
  });
});
