import { porcentajeRedondo, redondear } from './compra-formulario';

describe('IGV de una compra', () => {
  it('reconoce un IGV guardado que es un porcentaje entero del subtotal', () => {
    expect(porcentajeRedondo(84745.76, 15254.24)).toBe(18);
    expect(porcentajeRedondo(1000, 100)).toBe(10);
  });

  it('un IGV que no es un porcentaje entero, o que no hay, se deja como monto', () => {
    expect(porcentajeRedondo(1000, 123.45)).toBeNull();
    expect(porcentajeRedondo(137166.02, null)).toBeNull();
    expect(porcentajeRedondo(null, 18)).toBeNull();
  });

  it('el monto del porcentaje se redondea a centavos', () => {
    expect(redondear((137166.02 * 18) / 100)).toBe(24689.88);
  });
});
