import { describe, expect, it } from 'vitest';
import { SinActaFirmada, estadoActa, propuestaDeActa, resumenBloque } from './sin-acta.modelo';

const fila = (cambios: Partial<SinActaFirmada> = {}): SinActaFirmada => ({
  id: 1,
  equipo: 'OSFLAP0001',
  persona: 'Ana Ruiz',
  fechaAsignacion: '2026-01-10',
  acta: null,
  codigoActa: null,
  actaId: null,
  tipoAsignacion: null,
  precioReposicion: null,
  monedaReposicion: null,
  precioCompra: null,
  monedaCompra: null,
  precioModelo: null,
  monedaModelo: null,
  ...cambios,
});

describe('sin-acta.modelo', () => {
  it('distingue el acta por firmar de no tener acta', () => {
    expect(estadoActa(fila()).texto).toBe('Sin acta');
    expect(estadoActa(fila({ acta: 'PENDIENTE', codigoActa: 'OSFCMP0001' })).texto).toBe('Por firmar · OSFCMP0001');
    expect(estadoActa(fila({ acta: 'RECHAZADO', codigoActa: 'OSFCMP0002' })).texto).toBe('Rechazada · OSFCMP0002');
  });

  it('propone el precio que ya tiene la asignación; si no, el del modelo; y si no, el de compra', () => {
    expect(propuestaDeActa(fila({ precioCompra: 850.5, monedaCompra: 'USD' }))).toEqual({
      tipo: 'ASIGNACION_DIRECTA',
      precio: 850.5,
      moneda: 'USD',
      origen: 'COMPRA',
    });
    expect(propuestaDeActa(fila({ precioModelo: 4200, monedaModelo: 'PEN', precioCompra: 850.5, monedaCompra: 'USD' }))).toEqual({
      tipo: 'ASIGNACION_DIRECTA',
      precio: 4200,
      moneda: 'PEN',
      origen: 'MODELO',
    });
    expect(
      propuestaDeActa(
        fila({ tipoAsignacion: 'PRESTAMO_TEMPORAL', precioReposicion: 1200, monedaReposicion: 'PEN', precioModelo: 4200, precioCompra: 850.5 }),
      ),
    ).toEqual({ tipo: 'PRESTAMO_TEMPORAL', precio: 1200, moneda: 'PEN', origen: 'ASIGNACION' });
    expect(propuestaDeActa(fila({ tipoAsignacion: 'SOLICITUD_INFRA' }))).toEqual({
      tipo: 'ASIGNACION_DIRECTA',
      precio: null,
      moneda: 'PEN',
      origen: null,
    });
  });

  it('resume el resultado del bloque', () => {
    expect(resumenBloque({ generadas: [{ asignacionId: 1, actaId: 1, codigo: 'A' }], omitidas: [] })).toBe('1 acta generada');
    expect(resumenBloque({ generadas: [], omitidas: [{ asignacionId: 1, equipo: 'X', motivo: 'Ya tiene un acta por firmar.' }] })).toBe('0 actas generadas · 1 omitida');
  });
});
