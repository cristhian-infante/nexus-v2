import { HttpErrorResponse } from '@angular/common/http';
import { describe, expect, it } from 'vitest';
import { esMantenimiento } from './mantenimiento';

describe('esMantenimiento', () => {
  it('reconoce el 503 de nginx mientras el backend se reinicia y el 502 del proxy', () => {
    expect(esMantenimiento(new HttpErrorResponse({ status: 503, error: { mantenimiento: true } }))).toBe(true);
    expect(esMantenimiento(new HttpErrorResponse({ status: 502, error: '<html>Bad Gateway</html>' }))).toBe(true);
  });

  it('no confunde con mantenimiento los errores que explica el backend ni la falta de conexión', () => {
    expect(esMantenimiento(new HttpErrorResponse({ status: 503, error: { message: 'Servicio de correo caído' } }))).toBe(false);
    expect(esMantenimiento(new HttpErrorResponse({ status: 500, error: { message: 'Error' } }))).toBe(false);
    expect(esMantenimiento(new HttpErrorResponse({ status: 0 }))).toBe(false);
    expect(esMantenimiento(new Error('otro'))).toBe(false);
  });
});
