import { ColumnaLote, FilaLote, etiquetasDelLote, filaVacia, leerPegado, pegarEnFilas, problemasDelLote } from './crear-lote';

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
