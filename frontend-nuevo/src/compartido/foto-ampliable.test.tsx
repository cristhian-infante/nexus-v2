import { fireEvent, render, screen } from '@testing-library/react'
import { expect, it } from 'vitest'
import { FotoAmpliable } from './foto-ampliable'

it('la foto se abre en grande al tocarla y se cierra', () => {
  render(<FotoAmpliable url="/foto.png" titulo="OSF1" detalle="Lenovo E16" />)
  expect(screen.queryByRole('dialog')).toBeNull()
  fireEvent.click(screen.getByRole('button', { name: 'Ampliar la foto de OSF1' }))
  expect(screen.getByRole('dialog').textContent).toContain('Lenovo E16')
  expect(screen.getByAltText('OSF1').getAttribute('src')).toBe('/foto.png')
  fireEvent.click(screen.getByRole('button', { name: 'Cerrar' }))
  expect(screen.queryByRole('dialog')).toBeNull()
})
