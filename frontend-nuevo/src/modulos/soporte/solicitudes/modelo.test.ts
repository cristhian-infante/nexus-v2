import { describe, expect, it } from 'vitest'
import { espera, pasosDeAprobacion, vistasDe, type Bandeja } from './modelo'

const base = {
  estado: 'pend_jefe' as const,
  filtro: 'Fiorella Filtro',
  jefe: 'Jorge Jefe',
  gerente: 'Gina Gerente',
  aprobadaFiltroEn: '2026-12-20T09:00:00',
  aprobadaJefeEn: null,
  aprobadaGerenteEn: null,
  rechazadaPor: null,
}

describe('pasos de aprobación', () => {
  it('muestra quién aprobó, a quién le toca y quién viene después', () => {
    expect(pasosDeAprobacion(base).map((p) => [p.rol, p.estado])).toEqual([
      ['Primer filtro', 'aprobado'],
      ['Jefe', 'ahora'],
      ['Gerente', 'despues'],
    ])
  })

  it('el paso que no aplica (sin jefe) no aparece; el que rechazó se marca', () => {
    expect(
      pasosDeAprobacion({
        ...base,
        jefe: null,
        estado: 'rechazada',
        rechazadaPor: 'Gina Gerente',
      }).map((p) => [p.rol, p.estado]),
    ).toEqual([
      ['Primer filtro', 'aprobado'],
      ['Gerente', 'rechazado'],
    ])
  })
})

describe('vistas de la bandeja', () => {
  const resumen = {
    porAprobar: 0,
    miasActivas: 1,
    completadas: 0,
    esperanAprobacion: 2,
    esperanAtrasadas: 0,
    sinAprobador: 0,
    tiSinTomar: 3,
    tiEnAtencion: 1,
    enAtencionMias: 0,
    todas: 9,
  } satisfies Bandeja['resumen']

  it('quien solo pide ve sus solicitudes; quien aprueba, además, lo suyo por aprobar', () => {
    expect(vistasDe({ esTi: false, resumen }).map((v) => v.id)).toEqual(['mias'])
    expect(
      vistasDe({ esTi: false, resumen: { ...resumen, porAprobar: 2 } }).map((v) => v.id),
    ).toEqual(['por_aprobar', 'mias'])
  })

  it('TI ve su cola; "sin aprobador" solo si hay alguna', () => {
    expect(vistasDe({ esTi: true, resumen }).map((v) => v.id)).toEqual([
      'ti',
      'en_atencion',
      'esperan',
      'mias',
      'todas',
    ])
    expect(vistasDe({ esTi: true, resumen: { ...resumen, sinAprobador: 1 } })[1].id).toBe(
      'sin_aprobador',
    )
  })
})

describe('espera', () => {
  it('en minutos, horas o días de oficina', () => {
    expect(espera(null)).toBeNull()
    expect(espera(20)).toBe('20 min')
    expect(espera(130)).toBe('2 h')
    expect(espera(600)).toBe('1 día')
    expect(espera(1900)).toBe('3 días')
  })
})
