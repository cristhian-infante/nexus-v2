import { afterEach, describe, expect, it } from 'vitest';
import { borrarBorrador, claveDeBorrador, guardarBorrador, leerBorrador } from './borrador';

describe('borrador', () => {
  afterEach(() => localStorage.clear());

  it('cada usuario tiene su propio borrador de cada formulario', () => {
    expect(claveDeBorrador('solicitud', 7)).toBe('nexus.borrador.solicitud.7');
    guardarBorrador(claveDeBorrador('solicitud', 7), { nombre: 'Ana' });
    expect(leerBorrador(claveDeBorrador('solicitud', 8))).toBeNull();
    expect(leerBorrador<{ nombre: string }>(claveDeBorrador('solicitud', 7))?.datos.nombre).toBe(
      'Ana',
    );
  });

  it('guarda cuándo se escribió y lo borra al pedirlo', () => {
    const ahora = new Date('2026-11-10T15:00:00Z');
    guardarBorrador('clave', { paso: 2 }, ahora);
    expect(leerBorrador('clave', ahora)?.guardadoEn).toBe('2026-11-10T15:00:00.000Z');
    borrarBorrador('clave');
    expect(leerBorrador('clave')).toBeNull();
  });

  it('no ofrece un borrador vencido ni uno dañado, y los quita', () => {
    guardarBorrador('viejo', { paso: 1 }, new Date('2026-10-01T10:00:00Z'));
    expect(leerBorrador('viejo', new Date('2026-11-10T10:00:00Z'))).toBeNull();
    expect(localStorage.getItem('viejo')).toBeNull();

    localStorage.setItem('danado', '{no es json');
    expect(leerBorrador('danado')).toBeNull();
  });
});
