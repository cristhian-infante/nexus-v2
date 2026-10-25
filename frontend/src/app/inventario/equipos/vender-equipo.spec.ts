import { describe, expect, it } from 'vitest';
import { cronograma, inicioAutomatico, precioEnTexto } from './vender-equipo';

describe('cronograma de la venta', () => {
  it('ajusta el redondeo en la última cuota, como el servidor', () => {
    const cuotas = cronograma(1000, 3, '2026-11');

    expect(cuotas.map((c) => c.monto)).toEqual([333.33, 333.33, 333.34]);
    expect(cuotas.map((c) => c.periodo)).toEqual(['Noviembre 2026', 'Diciembre 2026', 'Enero 2027']);
  });

  it('limita las cuotas entre 1 y 24 (formato OSFC-TI-FT-06)', () => {
    expect(cronograma(100, 0, '2026-01')).toHaveLength(1);
    expect(cronograma(100, 99, '2026-01')).toHaveLength(24);
  });

  it('sin mes elegido, la primera cuota sigue el cierre de la planilla el 22', () => {
    expect(inicioAutomatico(new Date(2026, 9, 21))).toBe('2026-10');
    expect(inicioAutomatico(new Date(2026, 9, 22))).toBe('2026-11');
    expect(inicioAutomatico(new Date(2026, 11, 25))).toBe('2027-01');
  });
});

describe('precio en texto', () => {
  it('lo escribe como el formato de venta', () => {
    expect(precioEnTexto(1250.5, 'PEN')).toBe('S/ 1,250.50 (Mil doscientos cincuenta con 50/100 soles)');
    expect(precioEnTexto(127.44, 'USD')).toBe('US$ 127.44 (Ciento veintisiete con 44/100 dólares)');
    expect(precioEnTexto(21000, 'PEN')).toBe('S/ 21,000.00 (Veintiún mil con 00/100 soles)');
    expect(precioEnTexto(1000000, 'USD')).toBe('US$ 1,000,000.00 (Un millón con 00/100 dólares)');
    expect(precioEnTexto(100, 'PEN')).toBe('S/ 100.00 (Cien con 00/100 soles)');
  });
});
