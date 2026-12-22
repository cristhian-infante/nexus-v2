import { describe, expect, it } from 'vitest';
import { ACCIONES, valorVisible } from './auditoria.modelo';

describe('auditoria.modelo', () => {
  it('muestra "—" en lugar de un valor vacío', () => {
    expect(valorVisible(null)).toBe('—');
    expect(valorVisible('  ')).toBe('—');
    expect(valorVisible('Oficina Surco')).toBe('Oficina Surco');
  });

  it('nombra cada acción de la auditoría', () => {
    expect(Object.keys(ACCIONES)).toEqual(['CREO', 'EDITO', 'ELIMINO', 'RESTAURO', 'DESCARGO']);
    expect(ACCIONES.RESTAURO.nombre).toBe('Restauró');
  });
});
