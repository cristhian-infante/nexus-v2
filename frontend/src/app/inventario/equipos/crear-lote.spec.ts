import {
  ColumnaLote,
  FilaLote,
  etiquetasDelLote,
  extraerMac,
  filaVacia,
  leerPegado,
  pegarEnFilas,
  problemasDelLote,
  revisarLectura,
  siguienteDato,
} from './crear-lote';

const fila = (numeroSerie: string, macWifi = '', macEthernet = ''): FilaLote => ({ ...filaVacia(), numeroSerie, macWifi, macEthernet });

const COLUMNAS_LAPTOP: ColumnaLote[] = [
  { campo: 'numeroSerie', titulo: 'N° de serie', obligatoria: true, mac: false, ejemplo: '' },
  { campo: 'macWifi', titulo: 'MAC WiFi', obligatoria: true, mac: true, ejemplo: '' },
  { campo: 'macEthernet', titulo: 'MAC Ethernet', obligatoria: false, mac: true, ejemplo: '' },
];

describe('Pegar desde Excel', () => {
  it('lee filas y columnas, sin el salto de línea final ni la fila de títulos', () => {
    expect(leerPegado('N° de serie\tMAC WiFi\r\nPF1\taabbccddee01\r\nPF2\tAABBCCDDEE02\r\n')).toEqual([
      ['PF1', 'aabbccddee01'],
      ['PF2', 'AABBCCDDEE02'],
    ]);
  });

  it('llena la tabla desde la celda donde se pegó, crea las filas que faltan y formatea las MAC', () => {
    const filas = pegarEnFilas([fila('A1')], [['aabbccddee01'], ['AABBCCDDEE02']], 0, ['numeroSerie', 'macWifi', 'macEthernet'], 1);

    expect(filas.map((f) => [f.numeroSerie, f.macWifi])).toEqual([
      ['A1', 'AA:BB:CC:DD:EE:01'],
      ['', 'AA:BB:CC:DD:EE:02'],
    ]);
  });
});

describe('Etiquetas del lote', () => {
  it('siguen la numeración desde la siguiente, con al menos 4 dígitos', () => {
    expect(etiquetasDelLote('OSFLAP0124', 3)).toEqual(['OSFLAP0124', 'OSFLAP0125', 'OSFLAP0126']);
    expect(etiquetasDelLote('OSFLAP9999', 2)).toEqual(['OSFLAP9999', 'OSFLAP10000']);
    expect(etiquetasDelLote(null, 2)).toEqual([]);
  });
});

describe('Problemas del lote antes de crear', () => {
  it('marca la serie vacía, la repetida en el lote (sin importar mayúsculas) y la ya registrada', () => {
    const problemas = problemasDelLote(
      [fila('', 'AABBCCDDEE01'), fila('pf1', 'AABBCCDDEE02'), fila('PF1', 'AABBCCDDEE03'), fila('VIEJA', 'AABBCCDDEE04')],
      COLUMNAS_LAPTOP,
      new Set(['VIEJA']),
      false,
    );

    expect(problemas[0].numeroSerie).toBe('Falta el número de serie.');
    expect(problemas[1].numeroSerie).toBe('Repetido en el lote (filas 2, 3).');
    expect(problemas[2].numeroSerie).toBe('Repetido en el lote (filas 2, 3).');
    expect(problemas[3].numeroSerie).toBe('Ya está registrada en el inventario.');
  });

  it('marca la MAC obligatoria que falta, la mal escrita y la repetida aunque esté en otra columna', () => {
    const problemas = problemasDelLote(
      [fila('S1'), fila('S2', 'AABB'), fila('S3', 'AA:BB:CC:DD:EE:01'), fila('S4', 'AABBCCDDEE02', 'aa-bb-cc-dd-ee-01')],
      COLUMNAS_LAPTOP,
      new Set(),
      false,
    );

    expect(problemas[0].macWifi).toBe('Falta la MAC WiFi.');
    expect(problemas[1].macWifi).toBe('La MAC debe tener 12 caracteres hexadecimales.');
    expect(problemas[2].macWifi).toBe('Repetido en el lote (filas 3, 4).');
    expect(problemas[3].macEthernet).toBe('Repetido en el lote (filas 3, 4).');
    expect(problemas[3].macWifi).toBeUndefined();
  });
});

describe('Escanear equipo por equipo', () => {
  const campos = ['numeroSerie', 'macWifi'] as const;

  it('pide la serie, luego su MAC y recién después el equipo siguiente (llenando antes los huecos)', () => {
    expect(siguienteDato([filaVacia()], [...campos], new Set())).toEqual({ fila: 0, campo: 'numeroSerie' });
    expect(siguienteDato([fila('PF1')], [...campos], new Set())).toEqual({ fila: 0, campo: 'macWifi' });
    expect(siguienteDato([fila('PF1', 'AA:BB:CC:DD:EE:01')], [...campos], new Set())).toEqual({ fila: 1, campo: 'numeroSerie' });
    expect(siguienteDato([fila('PF1', 'AA:BB:CC:DD:EE:01'), fila('', 'AA:BB:CC:DD:EE:02')], [...campos], new Set())).toEqual({
      fila: 1,
      campo: 'numeroSerie',
    });
  });

  it('se salta lo que la persona dijo que el equipo no tiene', () => {
    const filas = [fila('PF1', 'AA:BB:CC:DD:EE:01')];
    expect(siguienteDato(filas, ['numeroSerie', 'macWifi', 'macEthernet'], new Set(['0:macEthernet']))).toEqual({
      fila: 1,
      campo: 'numeroSerie',
    });
  });

  it('saca la MAC de lo que traen las etiquetas, sin confundir las letras de "MAC"', () => {
    expect(extraerMac('30:aa:d3:13:cc:12')).toBe('30AAD313CC12');
    expect(extraerMac('MAC:30AAD313CC12')).toBe('30AAD313CC12');
    expect(extraerMac('WLAN MAC 30-AA-D3-13-CC-12')).toBe('30AAD313CC12');
    expect(extraerMac('PF6D4YS0')).toBeNull();
  });

  it('no acepta la MAC donde va la serie, ni la serie donde va la MAC, ni lo que ya está en otro equipo', () => {
    const [serie, mac] = [COLUMNAS_LAPTOP[0], COLUMNAS_LAPTOP[1]];
    const filas = [fila('PF1', 'AA:BB:CC:DD:EE:01'), fila('PF2')];
    expect(revisarLectura('30:AA:D3:13:CC:12', { fila: 1, campo: 'numeroSerie' }, serie, filas, false)).toContain('parece una MAC');
    expect(revisarLectura('PF6D4YS0', { fila: 1, campo: 'macWifi' }, mac, filas, false)).toContain('no es una MAC');
    expect(revisarLectura('aabbccddee01', { fila: 1, campo: 'macWifi' }, mac, filas, false)).toBe('Esa MAC ya está en el equipo 1.');
    expect(revisarLectura('pf1', { fila: 2, campo: 'numeroSerie' }, serie, filas, false)).toBe('Esa serie ya está en el equipo 1.');
    expect(revisarLectura('PF3', { fila: 2, campo: 'numeroSerie' }, serie, filas, false)).toBeNull();
    expect(revisarLectura('123456789012', { fila: 2, campo: 'numeroSerie' }, serie, filas, false)).toBeNull();
    expect(revisarLectura('30:AA:D3:13:CC:12', { fila: 1, campo: 'macWifi' }, mac, filas, false)).toBeNull();
  });

  it('en celulares el IMEI tiene 15 dígitos', () => {
    const imei: ColumnaLote = { campo: 'numeroSerie', titulo: 'IMEI 1', obligatoria: true, mac: false, ejemplo: '' };
    expect(revisarLectura('35123456789012', { fila: 0, campo: 'numeroSerie' }, imei, [filaVacia()], true)).toContain('15 dígitos');
    expect(revisarLectura('351234567890123', { fila: 0, campo: 'numeroSerie' }, imei, [filaVacia()], true)).toBeNull();
  });
});
