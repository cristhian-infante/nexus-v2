import { describe, expect, it } from 'vitest';
import {
  Historial,
  SlaResolucion,
  duracion,
  errorDeAdjuntos,
  esBusquedaPorNumero,
  iconoCategoria,
  iniciales,
  restante,
  revisarArchivos,
  tamanoLegible,
  textoEvento,
  textoPlazo,
} from './tickets.modelo';

const sla = (cambios: Partial<SlaResolucion>): SlaResolucion => ({ estado: 'a_tiempo', venceEn: null, restanteSegundos: null, pausadoDesde: null, ...cambios });

describe('tickets.modelo', () => {
  it('escribe duraciones cortas como en v1', () => {
    expect(duracion(30)).toBe('1 min');
    expect(duracion(40 * 60)).toBe('40 min');
    expect(duracion(2 * 3600 + 15 * 60)).toBe('2 h 15 min');
    expect(duracion(-3 * 86400)).toBe('3 días');
    expect(duracion(86400 + 3600)).toBe('1 día 1 h');
  });

  it('describe el plazo de resolución según su estado', () => {
    const ahora = new Date('2026-10-23T10:00:00').getTime();
    expect(textoPlazo(sla({ venceEn: '2026-10-23T12:00:00' }), ahora)?.texto).toBe('Vence en 2 h');
    expect(textoPlazo(sla({ estado: 'vencida', venceEn: '2026-10-22T10:00:00' }), ahora)?.texto).toBe('Vencido hace 1 día');
    expect(textoPlazo(sla({ estado: 'pausada', restanteSegundos: 600 }), ahora)?.texto).toBe('En pausa');
    expect(restante(sla({ estado: 'pausada', restanteSegundos: 600 }), ahora)).toBe(600);
    expect(textoPlazo(sla({ estado: 'cumplida' }))?.texto).toBe('A tiempo');
    expect(textoPlazo(sla({ estado: 'sin_plazo' }))).toBeNull();
  });

  it('cuenta los eventos del historial', () => {
    const evento = (campo: string, valorNuevo: string | null): Historial => ({ id: 1, campo, valorAnterior: null, valorNuevo, usuario: 'Ana', creadoEn: '' });
    expect(textoEvento(evento('estado', 'Resuelto'))).toBe('cambió el estado a Resuelto');
    expect(textoEvento(evento('asignado', null))).toBe('quitó la asignación');
    expect(textoEvento(evento('equipo', 'OSFLAP0001'))).toBe('vinculó el equipo OSFLAP0001');
    expect(textoEvento(evento('solucion', 'Registrada'))).toBe('registró la solución');
    expect(textoEvento(evento('recordatorio', 'x'))).toBe('pidió confirmar la solución');
  });

  it('revisa los archivos con los límites del servidor', () => {
    const limites = { extensiones: ['png', 'pdf'], maxKb: 1, maxArchivos: 2 };
    const archivo = (nombre: string, bytes: number) => new File([new Uint8Array(bytes)], nombre);
    expect(revisarArchivos([archivo('a.png', 10)], limites)).toBeNull();
    expect(revisarArchivos([archivo('a.exe', 10)], limites)).toContain('solo se aceptan');
    expect(revisarArchivos([archivo('a.PDF', 2048)], limites)).toContain('hasta');
    expect(revisarArchivos([archivo('a.png', 1), archivo('b.png', 1), archivo('c.png', 1)], limites)).toBe('Puedes adjuntar hasta 2 archivos.');
    expect(errorDeAdjuntos({ 'adjuntos.1': 'Malo' })).toBe('Malo');
  });

  it('formatea tamaños, iniciales, íconos y búsquedas por número', () => {
    expect(tamanoLegible(500)).toBe('1 KB');
    expect(tamanoLegible(3 * 1024 * 1024)).toBe('3.0 MB');
    expect(iniciales('Cristhian Infante (OSF-PAI)')).toBe('CI');
    expect(iniciales(null)).toBe('?');
    expect(iconoCategoria('app-window')).toBe('lucideAppWindow');
    expect(iconoCategoria('desconocido')).toBe('lucideTag');
    expect(esBusquedaPorNumero('TK-00012')).toBe(true);
    expect(esBusquedaPorNumero('sa3')).toBe(true);
    expect(esBusquedaPorNumero('impresora')).toBe(false);
  });
});
