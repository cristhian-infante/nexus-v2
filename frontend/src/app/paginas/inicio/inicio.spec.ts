import { describe, expect, it } from 'vitest';
import { duracion, ticketsDelMes } from './indicadores-ti';
import { mensajeDelDia } from './inicio';

describe('indicadores de la mesa de ayuda', () => {
  it('cada mes abre sus tickets, recibidos o resueltos (diciembre llega hasta enero del año siguiente)', () => {
    expect(ticketsDelMes('2026-11', false)).toEqual({
      ruta: '/soporte/tickets',
      filtros: {
        desde: '2026-11-01',
        hasta: '2026-12-01',
        etiqueta: 'tickets recibidos en noviembre 2026',
      },
    });
    expect(ticketsDelMes('2026-12', true).filtros).toEqual({
      desde: '2026-12-01',
      hasta: '2027-01-01',
      resueltos: '1',
      etiqueta: 'tickets resueltos en diciembre 2026',
    });
  });

  it('muestra las horas como minutos, horas o días', () => {
    expect(duracion(0.5)).toBe('30 min');
    expect(duracion(6.25)).toBe('6,3 h');
    expect(duracion(60)).toBe('2,5 días');
    expect(duracion(null)).toBe('—');
  });
});

const mios = (cambios: Record<string, number> = {}) =>
  ({
    ticketsActivos: 0,
    ticketsEsperandoRespuesta: 0,
    ticketsPorConfirmar: 0,
    solicitudesEnCurso: 0,
    solicitudesPorAprobar: 0,
    mantenimientosPorFirmar: 0,
    proximoMantenimiento: null,
    tickets: [],
    solicitudes: [],
    ...cambios,
  }) as never;

const soporte = (vencidos: number, sinAsignar: number) =>
  ({
    abiertos: 8,
    sinAsignar,
    vencidos,
    misAsignados: 0,
    creadosHoy: 0,
    resueltosSemana: 0,
    cola: [],
  }) as never;

describe('mensajeDelDia', () => {
  it('a TI no le dice "todo bajo control" si hay tickets vencidos o sin asignar', () => {
    expect(mensajeDelDia({ global: true, soporte: soporte(7, 4), mios: mios() })).toBe(
      'Tienes 7 tickets vencidos y 4 sin asignar. Empieza por ahí; el resto del resumen está abajo.',
    );
    expect(mensajeDelDia({ global: true, soporte: soporte(1, 0), mios: mios() })).toBe(
      'Tienes 1 ticket vencido. Empieza por ahí; el resto del resumen está abajo.',
    );
    expect(mensajeDelDia({ global: true, soporte: soporte(0, 0), mios: mios() })).toContain(
      'Todo bajo control',
    );
  });

  it('al colaborador le habla de lo suyo', () => {
    expect(
      mensajeDelDia({
        global: false,
        soporte: null,
        mios: mios({ solicitudesPorAprobar: 2, mantenimientosPorFirmar: 1 }),
      }),
    ).toBe(
      'Tienes 2 solicitudes por aprobar y 1 mantenimiento por firmar. Aquí abajo está todo lo tuyo.',
    );
    expect(mensajeDelDia({ global: false, soporte: null, mios: mios({ actasPorFirmar: 1 }) })).toBe(
      'Tienes 1 acta por firmar. Aquí abajo está todo lo tuyo.',
    );
    expect(mensajeDelDia({ global: false, soporte: null, mios: mios() })).toContain('Todo al día');
    expect(mensajeDelDia(null)).toBe('');
  });
});
