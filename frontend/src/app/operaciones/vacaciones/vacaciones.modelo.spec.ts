import { describe, expect, it } from 'vitest';
import { codigoSemana, diasEntre, resumenPeriodo } from './vacaciones.modelo';

describe('vacaciones.modelo', () => {
  it('cuenta los días como el backend y arma el código con la semana ISO', () => {
    expect(diasEntre('2025-05-19', '2025-05-25')).toBe(7);
    expect(diasEntre('2025-05-25', '2025-05-19')).toBeNull();
    expect(codigoSemana('2025-05-19')).toBe('2025-21');
    // El 1 de enero de 2027 cae en la semana 53 de 2026 (mismo caso que la prueba del backend)
    expect(codigoSemana('2027-01-01')).toBe('2026-53');
  });

  it('resume el período y avisa si pasa de 60 días', () => {
    expect(resumenPeriodo('2025-05-19', '2025-05-25')).toEqual({ texto: '7 días · código 2025-21', excede: false });
    expect(resumenPeriodo('2026-11-02', '2027-01-01')?.excede).toBe(true);
    expect(resumenPeriodo('', '2025-05-25')).toBeNull();
  });
});
