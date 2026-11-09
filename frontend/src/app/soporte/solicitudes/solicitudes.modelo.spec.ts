import { describe, expect, it } from 'vitest';
import { fechaCorta, mismaPersona, pasosAvance, textoEspera } from './solicitudes.modelo';

describe('solicitudes.modelo', () => {
  const area = { filtro: 'Alonso', jefe: 'Ana', gerente: 'Cristhian' };

  it('marca hechos los pasos aprobados y actual el que falta', () => {
    expect(pasosAvance({ ...area, estado: 'pend_gerencia' })).toEqual([
      { nombre: 'Filtro', estado: 'hecho' },
      { nombre: 'Jefe', estado: 'hecho' },
      { nombre: 'Gerencia', estado: 'actual' },
      { nombre: 'TI', estado: 'pendiente' },
    ]);
  });

  it('omite los aprobadores que el área no tiene', () => {
    expect(
      pasosAvance({ filtro: null, jefe: 'Ana', gerente: null, estado: 'aprobada' }).map(
        (p) => p.nombre + ':' + p.estado,
      ),
    ).toEqual(['Jefe:hecho', 'TI:actual']);
  });

  it('completada tiene todo hecho y las cortadas no tienen línea', () => {
    expect(pasosAvance({ ...area, estado: 'completada' }).every((p) => p.estado === 'hecho')).toBe(
      true,
    );
    expect(pasosAvance({ ...area, estado: 'rechazada' })).toEqual([]);
    expect(pasosAvance({ ...area, estado: 'requiere_atencion' })).toEqual([]);
  });

  it('acorta la fecha según cuán reciente es', () => {
    const ahora = new Date(2026, 10, 9, 15, 0);
    expect(fechaCorta('2026-11-09T11:59:00', ahora)).toBe('Hoy 11:59');
    expect(fechaCorta('2026-11-08T08:05:00', ahora)).toBe('Ayer 08:05');
    expect(fechaCorta('2026-11-03T10:08:00', ahora)).toBe('03/11 10:08');
    expect(fechaCorta('2025-11-03T10:08:00', ahora)).toBe('03/11/2025');
  });

  it('reconoce a la misma persona sin importar mayúsculas ni tildes', () => {
    expect(mismaPersona('MARIA ISABEL ESTRADA', 'María Isabel Estrada')).toBe(true);
    expect(mismaPersona('Cecilia Palacios', 'Ana Rodriguez')).toBe(false);
  });

  it('dice cuánto espera en tiempo de oficina (10 h por día)', () => {
    expect(textoEspera(null)).toBe('');
    expect(textoEspera(30)).toBe('menos de 1 h');
    expect(textoEspera(185)).toBe('3 h');
    expect(textoEspera(600)).toBe('1 día');
    expect(textoEspera(2500)).toBe('4 días');
  });
});
