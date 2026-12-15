import { agregarInforme, informeVacio } from './informe-tecnico';

describe('informe técnico', () => {
  it('redactado va como JSON, con lo vacío en null', async () => {
    const envio = new FormData();
    const datos = {
      ...informeVacio(),
      descripcion: 'No carga',
      actividades: ['TRABAJO'],
      ultimoUsoHora: '17:30',
    };

    agregarInforme(envio, 'REDACTAR', datos, null);

    const json = JSON.parse(await (envio.get('informe') as Blob).text());
    expect(json.descripcion).toBe('No carga');
    expect(json.actividades).toEqual(['TRABAJO']);
    expect(json.programasOtro).toBeNull();
    expect(json.ultimoUsoFecha).toBeNull();
    expect(json.ultimoUsoHora).toBe('17:30');
    expect(envio.has('informePdf')).toBe(false);
  });

  it('subido va como archivo; "Después" y "Sin informe" no mandan nada', () => {
    const pdf = new File(['%PDF-1.4'], 'informe.pdf', { type: 'application/pdf' });
    const subido = new FormData();
    agregarInforme(subido, 'SUBIR', informeVacio(), pdf);
    expect(subido.get('informePdf')).toBeInstanceOf(File);
    expect(subido.has('informe')).toBe(false);

    const despues = new FormData();
    agregarInforme(despues, 'NINGUNO', informeVacio(), pdf);
    expect([...despues.keys()]).toEqual([]);

    const sin = new FormData();
    agregarInforme(sin, 'SIN', informeVacio(), pdf);
    expect([...sin.keys()]).toEqual([]);
  });
});
