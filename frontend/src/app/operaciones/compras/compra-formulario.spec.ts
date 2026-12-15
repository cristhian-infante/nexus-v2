import { claveCompraEnCurso, etiquetasParaAgregar, porcentajeRedondo, redondear, sumarPrecios, valorComun } from './compra-formulario';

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

describe('Suma de los precios de los equipos', () => {
  it('suma en centavos: muchos precios con decimales dan exacto el total', () => {
    const precios = [...Array.from({ length: 98 }, () => 1385.51), 137166.02 - 1385.51 * 98];
    const sumaConDecimales = precios.reduce((suma, precio) => suma + precio, 0);

    expect(sumaConDecimales).not.toBe(137166.02);
    expect(sumarPrecios(precios)).toBe(137166.02);
  });

  it('los precios vacíos no suman', () => {
    expect(sumarPrecios([10.5, null, 0.25])).toBe(10.75);
  });
});

describe('Volver de "Crear varios" con los equipos creados', () => {
  it('toma las etiquetas de ?agregar sin vacías ni repetidas', () => {
    expect(etiquetasParaAgregar('OSFLAP0001, OSFLAP0002,,OSFLAP0001')).toEqual(['OSFLAP0001', 'OSFLAP0002']);
    expect(etiquetasParaAgregar('')).toEqual([]);
  });

  it('lo escrito se guarda aparte para una compra nueva y para cada compra en edición', () => {
    expect(claveCompraEnCurso(undefined)).toBe('nexus.compra-en-curso.nueva');
    expect(claveCompraEnCurso('15')).toBe('nexus.compra-en-curso.15');
  });
});

describe('Aplicar en bloque por modelo', () => {
  it('propone la empresa, el precio o la garantía solo si todos sus equipos tienen la misma', () => {
    expect(valorComun(new Set([36]))).toBe(36);
    expect(valorComun(new Set([null]))).toBeNull();
    expect(valorComun(new Set([12, 36]))).toBeUndefined();
    expect(valorComun(new Set())).toBeUndefined();
  });
});
