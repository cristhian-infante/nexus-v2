import { OPCIONES_VIGENCIA, textoCosto, textoVencimiento, valoresConocidos } from './software.modelo';

describe('software.modelo', () => {
  it('describe el vencimiento como v1', () => {
    expect(textoVencimiento(null)).toBe('Sin vencimiento');
    expect(textoVencimiento(0)).toBe('Vence hoy');
    expect(textoVencimiento(1)).toBe('Vence en 1 día');
    expect(textoVencimiento(12)).toBe('Vence en 12 días');
    expect(textoVencimiento(-1)).toBe('Venció hace 1 día');
    expect(textoVencimiento(-3)).toBe('Venció hace 3 días');
  });

  it('toma de ?vigencia= solo los valores conocidos', () => {
    expect(valoresConocidos('vencida,por_vencer, x', OPCIONES_VIGENCIA)).toEqual(['vencida', 'por_vencer']);
    expect(valoresConocidos(null, OPCIONES_VIGENCIA)).toEqual([]);
  });

  it('muestra el costo con su moneda', () => {
    expect(textoCosto(1250.5, 'USD')).toBe('US$ 1,250.50');
    expect(textoCosto(0, 'PEN')).toBe('S/ 0.00');
    expect(textoCosto(null, 'PEN')).toBeNull();
  });
});
