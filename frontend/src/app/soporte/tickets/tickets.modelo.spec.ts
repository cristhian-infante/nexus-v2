import { describe, expect, it } from 'vitest';
import {
  Historial,
  SlaResolucion,
  duracion,
  errorDeAdjuntos,
  esBusquedaPorNumero,
  iconoCategoria,
  imagenesPegadas,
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

  it('distingue tomar, asignar y reasignar un ticket', () => {
    const asignacion = (valorAnterior: string | null, valorNuevo: string): Historial => ({ id: 1, campo: 'asignado', valorAnterior, valorNuevo, usuario: 'Ana', creadoEn: '' });
    expect(textoEvento(asignacion(null, 'Ana'))).toBe('tomó el ticket');
    expect(textoEvento(asignacion('Luis', 'Ana'))).toBe('tomó el ticket (lo tenía Luis)');
    expect(textoEvento(asignacion(null, 'Luis'))).toBe('asignó el ticket a Luis');
    expect(textoEvento(asignacion('Luis', 'Pedro'))).toBe('reasignó el ticket de Luis a Pedro');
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
    expect(esBusquedaPorNumero('TIC-00012')).toBe(true);
    expect(esBusquedaPorNumero('app3')).toBe(true);
    expect(esBusquedaPorNumero('TK-00012')).toBe(true);
    expect(esBusquedaPorNumero('sa3')).toBe(true);
    expect(esBusquedaPorNumero('impresora')).toBe(false);
  });

  it('adjunta las capturas pegadas con un nombre propio, salvo que también venga texto', () => {
    const imagen = (tipo: string) => ({ kind: 'file', type: tipo, getAsFile: () => new File(['x'], 'image.png', { type: tipo }) });
    const texto = { kind: 'string', type: 'text/plain', getAsFile: () => null };
    const portapapeles = (...items: object[]) => ({ items: items as unknown as DataTransferItemList });
    const ahora = new Date(2026, 9, 24, 9, 5, 7);

    const una = imagenesPegadas(portapapeles(imagen('image/png')), ahora);
    expect(una.map((a) => a.name)).toEqual(['captura-20261024-090507.png']);
    expect(una[0].type).toBe('image/png');

    expect(imagenesPegadas(portapapeles(imagen('image/png'), imagen('image/jpeg')), ahora).map((a) => a.name)).toEqual([
      'captura-20261024-090507-1.png',
      'captura-20261024-090507-2.jpg',
    ]);
    // Celdas de Excel o texto de Word traen también una imagen: se pega el texto, no se adjunta nada
    expect(imagenesPegadas(portapapeles(texto, imagen('image/png')), ahora)).toEqual([]);
    expect(imagenesPegadas(portapapeles(texto), ahora)).toEqual([]);
    expect(imagenesPegadas(null)).toEqual([]);
  });
});
