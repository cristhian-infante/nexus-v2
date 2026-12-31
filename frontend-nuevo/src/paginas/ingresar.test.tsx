import { fireEvent, render, screen } from '@testing-library/react'
import { expect, it } from 'vitest'
import { fijarMarca } from '@/nucleo/marca'
import { INICIAR_SESION } from '@/nucleo/sesion'
import { Portada, saludo } from './ingresar'

it('saluda según la hora', () => {
  expect([0, 11, 12, 18, 19, 23].map(saludo)).toEqual([
    'Buenos días',
    'Buenos días',
    'Buenas tardes',
    'Buenas tardes',
    'Buenas noches',
    'Buenas noches',
  ])
})

it('solo muestra el aviso cuando algo impidió entrar, y siempre deja ingresar con Microsoft', () => {
  const { rerender } = render(<Portada />)
  expect(screen.queryByRole('alert')).toBeNull()

  rerender(<Portada motivo="Tu cuenta todavía no tiene acceso." />)
  expect(screen.getByRole('alert')).toHaveTextContent('Tu cuenta todavía no tiene acceso.')
  expect(
    screen.getByRole('link', { name: 'Ingresar con Microsoft' }).getAttribute('href'),
  ).toContain(INICIAR_SESION)
})

it('antes de ingresar se puede ver cómo se usa, desde la parte de cómo ingresar', () => {
  render(<Portada />)
  fireEvent.click(screen.getByRole('button', { name: '¿Primera vez? Mira cómo se usa' }))
  expect(screen.getByRole('button', { name: /^Cómo ingresar/ })).toHaveAttribute(
    'aria-current',
    'true',
  )
})

it('cuenta qué significa el nombre solo si es ese el nombre que da el backend', () => {
  const { rerender } = render(<Portada />)
  const significado = 'Orden, registro, verificación, evidencia, conexión'
  expect(screen.queryByRole('img', { name: significado })).toBeNull()

  fijarMarca({ nombre: 'Orvex' })
  rerender(<Portada motivo="x" />)
  expect(screen.getByRole('img', { name: significado })).toBeInTheDocument()
  fijarMarca({})
})
