import { describe, expect, it } from 'vitest';
import { ErrorApi } from '../../nucleo/api.service';
import { TOTALES, pideForzar, resumenUltima } from './sincronizacion.modelo';

const totales = { creados: 1, vinculados: 0, actualizados: 2, desactivados: 3, omitidos: 0, sinCambios: 10, errores: 0 };

describe('sincronización con Microsoft', () => {
  it('ofrece forzar solo ante el tope de seguridad', () => {
    expect(pideForzar(new ErrorApi(422, 'Se desactivarían 6 de 6 usuarios…', {}, { forzable: true }))).toBe(true);
    expect(pideForzar(new ErrorApi(422, 'Si es correcto, usa la opción para forzar.'))).toBe(true);
    expect(pideForzar(new ErrorApi(422, 'Falta configurar la app de Microsoft', {}, { forzable: false }))).toBe(false);
    expect(pideForzar(null)).toBe(false);
  });

  it('resume la última sincronización con singular y plural', () => {
    const texto = resumenUltima({ fecha: '2026-10-23T01:30:00-05:00', totales });

    expect(texto).toContain('Última sincronización con Microsoft: ');
    expect(texto).toContain('23/10');
    expect(texto).toContain('· 1 nuevo · 3 desactivados');
    expect(resumenUltima(null)).toBeNull();
  });

  it('muestra los siete contadores, incluidos sin cambios y errores', () => {
    expect(TOTALES.map((t) => t.clave)).toEqual(['creados', 'vinculados', 'actualizados', 'desactivados', 'omitidos', 'sinCambios', 'errores']);
  });
});
