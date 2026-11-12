import { nombreDeFoto, restriccionesDeCamara } from './tomar-foto';

describe('nombreDeFoto', () => {
  it('nombra la foto con la fecha y la hora en que se tomó', () => {
    expect(nombreDeFoto(new Date(2026, 10, 4, 9, 5, 7))).toBe('foto-20261104-090507.jpg');
  });
});

describe('restriccionesDeCamara', () => {
  it('exige la cámara trasera (si no, varios celulares abren la frontal) y sin exigirla en la computadora', () => {
    expect(restriccionesDeCamara(false, true).facingMode).toEqual({ exact: 'environment' });
    expect(restriccionesDeCamara(false, false).facingMode).toBe('environment');
    expect(restriccionesDeCamara(true, true).facingMode).toBe('user');
  });
});
