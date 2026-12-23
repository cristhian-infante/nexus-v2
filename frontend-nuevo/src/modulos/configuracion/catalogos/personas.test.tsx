import { render, screen } from '@testing-library/react'
import { expect, it } from 'vitest'
import { PuestoDeMicrosoft } from './personas'
import { compararCargos } from './personas-modelo'

it('compara los cargos sin contar mayúsculas, tildes ni espacios', () => {
  expect(compararCargos('ASISTENTE DE ALMACEN', 'Asistente de  Almacén ')).toBe('iguales')
  expect(compararCargos('JEFE DE ALMACEN', 'Asistente de Almacén')).toBe('distintos')
  expect(compararCargos(null, 'Asistente')).toBe('faltaEnFicha')
  expect(compararCargos('Asistente', ' ')).toBe('faltaEnMicrosoft')
})

it('si no coinciden, muestra los dos y qué hacer', () => {
  render(<PuestoDeMicrosoft puesto="Analista de TI" cargo="ASISTENTE" conPersona />)
  expect(screen.getByText('Analista de TI')).toBeInTheDocument()
  expect(screen.getByText('No coincide')).toBeInTheDocument()
  expect(screen.getByText(/Su ficha dice “ASISTENTE”/)).toBeInTheDocument()
})

it('un usuario sin persona no se compara', () => {
  render(<PuestoDeMicrosoft puesto="Analista de TI" cargo={null} conPersona={false} />)
  expect(screen.queryByText(/ficha/)).toBeNull()
})
