import { nombreDeFoto } from './tomar-foto';

describe('nombreDeFoto', () => {
  it('nombra la foto con la fecha y la hora en que se tomó', () => {
    expect(nombreDeFoto(new Date(2026, 10, 4, 9, 5, 7))).toBe('foto-20261104-090507.jpg');
  });
});
