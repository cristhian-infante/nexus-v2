import { describe, expect, it } from 'vitest';
import { FilaActa, accionesDeActa, fechaLarga, formatoMoneda, periodoTexto, sePuedeRecordar, textoSnapshot, unir } from './actas.modelo';

describe('actas.modelo', () => {
  it('formatea montos en soles y dólares con miles y dos decimales', () => {
    expect(formatoMoneda(1250.5)).toBe('S/ 1,250.50');
    expect(formatoMoneda('1234567.891')).toBe('S/ 1,234,567.89');
    expect(formatoMoneda(0)).toBe('S/ 0.00');
    expect(formatoMoneda(99.9, 'USD')).toBe('US$ 99.90');
    expect(formatoMoneda(null)).toBe('S/ 0.00');
  });

  it('muestra el periodo del cronograma con el mes en español', () => {
    expect(periodoTexto('2026-11')).toBe('Noviembre 2026');
    expect(periodoTexto('2027-01')).toBe('Enero 2027');
    expect(periodoTexto('raro')).toBe('raro');
  });

  it('escribe la fecha larga en español', () => {
    expect(fechaLarga('2026-10-03T08:00:00')).toBe('3 de octubre de 2026');
    expect(fechaLarga(null)).toBe('—');
  });

  it('lee campos del snapshot planos o como objeto', () => {
    expect(textoSnapshot('Laptop')).toBe('Laptop');
    expect(textoSnapshot({ nombre: 'Lenovo' })).toBe('Lenovo');
    expect(textoSnapshot({ nombre_mostrar: 'Windows 11 Pro', nombre: 'win11' })).toBe('Windows 11 Pro');
    expect(textoSnapshot(16)).toBe('16');
    expect(textoSnapshot('')).toBeNull();
    expect(unir([{ nombre: 'Lenovo' }, null, 'T14'])).toBe('Lenovo T14');
  });
});

describe('accionesDeActa', () => {
  it('una pendiente o rechazada se edita y se elimina; una firmada solo se anula', () => {
    expect(accionesDeActa({ tipo: 'ENTREGA', estado: 'PENDIENTE' })).toEqual({ editar: true, eliminar: true, anular: false, cerrarSinFirma: true });
    expect(accionesDeActa({ tipo: 'DEVOLUCION', estado: 'RECHAZADO' })).toEqual({ editar: true, eliminar: true, anular: false, cerrarSinFirma: false });
    expect(accionesDeActa({ tipo: 'ENTREGA', estado: 'APROBADO' })).toEqual({ editar: false, eliminar: false, anular: true, cerrarSinFirma: false });
    expect(accionesDeActa({ tipo: 'ENTREGA', estado: 'ANULADO' })).toEqual({ editar: false, eliminar: false, anular: false, cerrarSinFirma: false });
  });

  it('una venta no se edita; pendiente se anula como venta y firmada no se anula', () => {
    expect(accionesDeActa({ tipo: 'VENTA', estado: 'PENDIENTE' })).toEqual({ editar: false, eliminar: false, anular: false, cerrarSinFirma: false });
    expect(accionesDeActa({ tipo: 'VENTA', estado: 'RECHAZADO' })).toEqual({ editar: false, eliminar: true, anular: false, cerrarSinFirma: false });
    expect(accionesDeActa({ tipo: 'VENTA', estado: 'APROBADO' })).toEqual({ editar: false, eliminar: false, anular: false, cerrarSinFirma: false });
  });

  it('una pendiente se recuerda una vez al día y solo si hay cómo avisar a la persona', () => {
    const acta = { estado: 'PENDIENTE', firmaRecordadaEn: null, sinFormaDeAvisar: false } as FilaActa;
    expect(sePuedeRecordar(acta, '2026-12-15')).toBe(true);
    expect(sePuedeRecordar({ ...acta, firmaRecordadaEn: '2026-12-15T09:00:00' }, '2026-12-15')).toBe(false);
    expect(sePuedeRecordar({ ...acta, firmaRecordadaEn: '2026-12-14T09:00:00' }, '2026-12-15')).toBe(true);
    expect(sePuedeRecordar({ ...acta, sinFormaDeAvisar: true }, '2026-12-15')).toBe(false);
    expect(sePuedeRecordar({ ...acta, estado: 'APROBADO' }, '2026-12-15')).toBe(false);
  });
});
