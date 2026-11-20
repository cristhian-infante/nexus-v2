import { BinaryBitmap, HybridBinarizer, QRCodeReader, RGBLuminanceSource } from '@zxing/library';
import { describe, expect, it } from 'vitest';
import { TAMANOS_ETIQUETA, etiquetasDelRango, htmlEtiqueta, qrSvg } from './etiquetas';

/** Lee el QR del SVG: dibuja sus módulos en una imagen de 8 px por módulo y la decodifica */
function leerQr(svg: string): string {
  const n = Number(/viewBox="0 0 (\d+) /.exec(svg)![1]);
  const escala = 8;
  const lado = n * escala;
  const pixeles = new Uint8ClampedArray(lado * lado).fill(255);
  for (const [, x, y] of svg.matchAll(/M(\d+) (\d+)h1/g)) {
    for (let dy = 0; dy < escala; dy++) {
      for (let dx = 0; dx < escala; dx++) {
        pixeles[(Number(y) * escala + dy) * lado + Number(x) * escala + dx] = 0;
      }
    }
  }

  const fuente = new RGBLuminanceSource(pixeles, lado, lado);
  return new QRCodeReader().decode(new BinaryBitmap(new HybridBinarizer(fuente))).getText();
}

describe('etiquetas', () => {
  it('el QR contiene solo la etiqueta', () => {
    expect(leerQr(qrSvg('OSFLAP0001', '20mm'))).toBe('OSFLAP0001');
  });

  it('escapa los datos del equipo en el HTML', () => {
    const html = htmlEtiqueta(
      { etiqueta: 'OSFLAP0001', numeroSerie: '<img src=x onerror=alert(1)>', tipo: 'Laptop', modelo: null, empresa: { razonSocial: 'A & B', logoUrl: null } },
      TAMANOS_ETIQUETA[0],
    );

    expect(html).not.toContain('<img src=x');
    expect(html).toContain('S/N: &lt;img src=x onerror=alert(1)&gt;');
    expect(html).toContain('A &amp; B');
    expect(html).toContain('width:62mm;height:29mm');
  });
});

describe('etiquetasDelRango', () => {
  it('arma las etiquetas de uno a otro con los ceros de la primera', () => {
    expect(etiquetasDelRango('plxcmp0012', 'PLXCMP0015')).toEqual({ etiquetas: ['PLXCMP0012', 'PLXCMP0013', 'PLXCMP0014', 'PLXCMP0015'] });
    // Al revés también vale
    expect(etiquetasDelRango('PLXCMP0015', 'PLXCMP0014')).toEqual({ etiquetas: ['PLXCMP0014', 'PLXCMP0015'] });
  });

  it('pide el mismo prefijo, etiquetas completas y un rango que no sea enorme', () => {
    expect(etiquetasDelRango('PLXCMP0012', 'OSFCMP0020')).toHaveProperty('error');
    expect(etiquetasDelRango('PLXCMP', 'PLXCMP0020')).toHaveProperty('error');
    expect(etiquetasDelRango('PLXCMP0001', 'PLXCMP0999')).toHaveProperty('error');
  });
});
