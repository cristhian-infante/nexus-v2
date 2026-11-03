import { nombreDeCabecera, nombreDeDocumento } from './visor-documento';

describe('nombreDeDocumento', () => {
  it('toma el último tramo del enlace, sin codificar', () => {
    expect(nombreDeDocumento('https://apps.osf.pe/documentos/OC-0602-3-22-08.pdf')).toBe('OC-0602-3-22-08.pdf');
    expect(nombreDeDocumento('https://apps.osf.pe/docs/Factura%20F001-123.pdf?v=2')).toBe('Factura F001-123.pdf');
  });

  it('si no es un enlace válido, lo deja tal cual', () => {
    expect(nombreDeDocumento('documento suelto')).toBe('documento suelto');
  });
});

describe('nombreDeCabecera', () => {
  it('lee el nombre del archivo que manda la API', () => {
    expect(nombreDeCabecera('inline; filename="acta-OSFCMP0041.pdf"')).toBe('acta-OSFCMP0041.pdf');
    expect(nombreDeCabecera("attachment; filename*=UTF-8''informe%20MNT-2026-00006.pdf")).toBe('informe MNT-2026-00006.pdf');
  });

  it('sin cabecera o sin nombre, no hay nombre', () => {
    expect(nombreDeCabecera(null)).toBeNull();
    expect(nombreDeCabecera('inline')).toBeNull();
  });
});
