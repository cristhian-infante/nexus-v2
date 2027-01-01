import { fireEvent, render, screen } from '@testing-library/react'
import { expect, it, vi } from 'vitest'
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
  expect(screen.queryByText('evidencia')).toBeNull()

  fijarMarca({ nombre: 'Orvex' })
  rerender(<Portada motivo="x" />)
  expect(screen.getByText('evidencia')).toBeInTheDocument()
  fijarMarca({})
})

it('al pasar por una letra del logo se enciende su palabra, y al salir se apaga', () => {
  fijarMarca({ nombre: 'Orvex' })
  render(<Portada />)
  const logo = screen.getByRole('img', { name: 'Orvex' })
  const palabra = screen.getByText('verificación')
  expect(palabra).not.toHaveClass('encendida')

  fireEvent.pointerOver(logo.querySelector('svg [data-letra="2"]')!)
  expect(palabra).toHaveClass('encendida')
  expect(screen.getByText('orden')).not.toHaveClass('encendida')

  fireEvent.pointerLeave(logo, { pointerType: 'mouse' })
  expect(palabra).not.toHaveClass('encendida')
  fijarMarca({})
})

it('el título se escribe letra por letra, pero se puede leer entero desde el inicio', () => {
  render(<Portada />)
  expect(
    screen.getByRole('heading', { name: 'Todo conectado. Todo respaldado.' }),
  ).toBeInTheDocument()
})

it('el título y la descripción son los que da el backend', () => {
  fijarMarca({ nombre: 'Faro', eslogan: 'Siempre a la vista.', descripcion: 'La TI del grupo.' })
  render(<Portada />)
  expect(screen.getByRole('heading', { name: 'Siempre a la vista.' })).toBeInTheDocument()
  expect(screen.getByText('La TI del grupo.')).toBeInTheDocument()
  fijarMarca({})
})

it('en el celular se abre con la animación, salvo que haya un aviso que leer', () => {
  const consulta = vi
    .spyOn(window, 'matchMedia')
    .mockImplementation((media) => ({ matches: media.includes('width') }) as MediaQueryList)
  const { unmount } = render(<Portada />)
  expect(screen.getByRole('main')).toHaveAttribute('data-arranque')
  unmount()

  render(<Portada motivo="Tu cuenta todavía no tiene acceso." />)
  expect(screen.getByRole('main')).not.toHaveAttribute('data-arranque')
  consulta.mockRestore()
})
