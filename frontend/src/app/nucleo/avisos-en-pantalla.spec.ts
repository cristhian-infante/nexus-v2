import { describe, expect, it } from 'vitest';
import { dondeMostrar } from './avisos-en-pantalla';

describe('dondeMostrar', () => {
  it('no muestra nada si ya está viendo esa pantalla (el chat del ticket se actualiza solo)', () => {
    expect(
      dondeMostrar('http://nexus.osf.pe/soporte/tickets/7', '/soporte/tickets/7', true, true, true),
    ).toBe('nada');
    expect(dondeMostrar('/soporte/tickets/7', '/soporte/tickets/7/', true, true, false)).toBe(
      'nada',
    );
  });

  it('tampoco si el chat está a la vista en una ventana sin el foco (dos ventanas lado a lado)', () => {
    expect(dondeMostrar('/soporte/tickets/7', '/soporte/tickets/7', true, false, true)).toBe(
      'nada',
    );
    expect(dondeMostrar('/soporte/tickets/7', '/soporte/tickets/7', true, false, false)).toBe(
      'nada',
    );
  });

  it('en Nexus muestra el aviso en la pantalla', () => {
    expect(dondeMostrar('/soporte/tickets/7', '/soporte/tickets', true, true, true)).toBe(
      'pantalla',
    );
    expect(dondeMostrar('/soporte/tickets/7', '/soporte/tickets/70', true, true, true)).toBe(
      'pantalla',
    );
    expect(dondeMostrar(null, '/', true, true, true)).toBe('pantalla');
  });

  it('en otra pestaña o aplicación usa la notificación del sistema si dio permiso', () => {
    expect(dondeMostrar('/soporte/tickets/7', '/soporte/tickets/7', false, false, true)).toBe(
      'escritorio',
    );
    expect(dondeMostrar('/soporte/tickets/7', '/', true, false, true)).toBe('escritorio');
    expect(dondeMostrar('/soporte/tickets/7', '/', false, false, false)).toBe('pantalla');
  });
});
