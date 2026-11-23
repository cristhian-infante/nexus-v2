import { describe, expect, it } from 'vitest';
import { vistaDeRuta } from './vista-de-ruta';

describe('vistaDeRuta', () => {
  it('reconoce la ficha de cada cosa que se ve en la vista rápida', () => {
    expect(vistaDeRuta('/inventario/equipos/OSFLAP0001')).toEqual({
      tipo: 'equipo',
      id: 'OSFLAP0001',
    });
    expect(vistaDeRuta('/inventario/personas/4')).toEqual({ tipo: 'persona', id: '4' });
    expect(vistaDeRuta('/inventario/mantenimientos/12')).toEqual({
      tipo: 'mantenimiento',
      id: '12',
    });
    expect(vistaDeRuta('/soporte/tickets/7?pestana=chat')).toEqual({ tipo: 'ticket', id: '7' });
  });

  it('deja como página los listados, formularios y otras pantallas', () => {
    expect(vistaDeRuta('/inventario/equipos')).toBeNull();
    expect(vistaDeRuta('/inventario/equipos/nuevo')).toBeNull();
    expect(vistaDeRuta('/inventario/equipos/OSFLAP0001/editar')).toBeNull();
    expect(vistaDeRuta('/inventario/actas/todas')).toBeNull();
    expect(vistaDeRuta('/inventario/mantenimientos/informes/3')).toBeNull();
    expect(vistaDeRuta('/dashboard/equipos/OSFLAP0001')).toBeNull();
    expect(vistaDeRuta('/seguridad/usuarios/2')).toBeNull();
    expect(vistaDeRuta(null)).toBeNull();
  });
});
