import { describe, expect, it } from 'vitest'
import { accionesDeTi, seguimientoDeFila, validarBusquedaActas, type FilaActa } from './modelo'

const acta = (cambios: Partial<Parameters<typeof accionesDeTi>[0]> = {}) => ({
  estado: 'PENDIENTE' as const,
  tipo: 'ENTREGA' as const,
  firmadaEnPapel: false,
  firmas: [],
  ...cambios,
})

describe('lo que TI puede hacer con un acta, según su estado', () => {
  it('pendiente: recordar, subir en papel, editar y cerrar sin firma; no anular', () => {
    expect(accionesDeTi(acta())).toMatchObject({
      recordar: true,
      subirEnPapel: true,
      editar: true,
      cerrarSinFirma: true,
      anular: false,
      corregirYReenviar: false,
    })
  })

  it('una venta pendiente no se edita ni se cierra sin firma: se anula la venta', () => {
    expect(accionesDeTi(acta({ tipo: 'VENTA' }))).toMatchObject({
      editar: false,
      cerrarSinFirma: false,
      anularVenta: true,
    })
  })

  it('rechazada: se corrige y reenvía; firmada: se anula o se pide firmar de nuevo', () => {
    expect(accionesDeTi(acta({ estado: 'RECHAZADO' })).corregirYReenviar).toBe(true)
    const firmas = [{ id: 1, tipo: 'USUARIO', firmante: null, firmadoEn: null }]
    expect(accionesDeTi(acta({ estado: 'APROBADO', firmas }))).toMatchObject({
      anular: true,
      pedirFirmaDeNuevo: true,
      recordar: false,
    })
    // Firmada en papel: no hay firma del sistema que repetir
    expect(accionesDeTi(acta({ estado: 'APROBADO', firmadaEnPapel: true })).pedirFirmaDeNuevo).toBe(
      false,
    )
  })

  it('cerrada sin firma: solo se reabre', () => {
    const posibles = Object.entries(accionesDeTi(acta({ estado: 'SIN_FIRMA' }))).filter(
      ([, si]) => si,
    )
    expect(posibles).toEqual([['reabrir', true]])
  })
})

describe('la fila de la bandeja', () => {
  const fila = (cambios: Partial<FilaActa>) =>
    ({
      estado: 'PENDIENTE',
      firmaRecordatorios: 0,
      sinFormaDeAvisar: false,
      ...cambios,
    }) as FilaActa

  it('dice cuántas veces se recordó o que no hay cómo avisarle', () => {
    expect(seguimientoDeFila(fila({ firmaRecordatorios: 1 }))).toBe('Recordada 1 vez')
    expect(seguimientoDeFila(fila({ firmaRecordatorios: 3 }))).toBe('Recordada 3 veces')
    expect(seguimientoDeFila(fila({ sinFormaDeAvisar: true }))).toBe('Sin cómo avisarle')
    expect(seguimientoDeFila(fila({ estado: 'APROBADO', firmaRecordatorios: 2 }))).toBeNull()
  })

  it('la dirección solo acepta vistas y tipos que existen', () => {
    expect(validarBusquedaActas({ vista: 'RECHAZADO', tipo: 'VENTA', a: '12' })).toEqual({
      vista: 'RECHAZADO',
      tipo: 'VENTA',
      q: undefined,
      pagina: undefined,
      a: 12,
    })
    expect(validarBusquedaActas({ vista: 'OTRA', tipo: 'X', a: 'abc' })).toMatchObject({
      vista: undefined,
      tipo: undefined,
      a: undefined,
    })
  })
})
