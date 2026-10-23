import { describe, expect, it } from 'vitest';
import { cronograma } from './vender-equipo';

describe('cronograma de la venta', () => {
  it('ajusta el redondeo en la última cuota, como el servidor', () => {
    const cuotas = cronograma(1000, 3, '2026-11');

    expect(cuotas.map((c) => c.monto)).toEqual([333.33, 333.33, 333.34]);
    expect(cuotas.map((c) => c.periodo)).toEqual(['Noviembre 2026', 'Diciembre 2026', 'Enero 2027']);
  });

  it('limita las cuotas entre 1 y 36', () => {
    expect(cronograma(100, 0, '2026-01')).toHaveLength(1);
    expect(cronograma(100, 99, '2026-01')).toHaveLength(36);
  });
});
