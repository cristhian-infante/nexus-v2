import { afterEach, describe, expect, it } from 'vitest';
import { conMarca, esloganApp, fijarEsloganApp, fijarNombreApp, nombreApp } from './marca';

describe('marca', () => {
  afterEach(() => {
    fijarNombreApp('Nexus');
    fijarEsloganApp(null);
  });

  it('los textos fijos muestran el nombre configurado (APP_NOMBRE)', () => {
    expect(conMarca('Instalar Nexus en el celular')).toBe('Instalar Nexus en el celular');

    fijarNombreApp('Faro');
    expect(nombreApp()).toBe('Faro');
    expect(document.title).toBe('Faro');
    expect(conMarca('Abre Nexus y entra a Nexus v2.8')).toBe('Abre Faro y entra a Faro v2.8');
    // Solo la palabra suelta: no toca nombres internos
    expect(conMarca('ServiceWorkerNexus')).toBe('ServiceWorkerNexus');
  });

  it('sin nombre se queda con Nexus y sin eslogan, con el de siempre', () => {
    fijarNombreApp('   ');
    expect(nombreApp()).toBe('Nexus');
    fijarEsloganApp('TI del grupo, a la vista.');
    expect(esloganApp()).toBe('TI del grupo, a la vista.');
    fijarEsloganApp('');
    expect(esloganApp()).toContain('en un solo lugar');
  });
});
