import { fireEvent, render, screen } from '@testing-library/react'
import { expect, it } from 'vitest'
import { Buscador } from './bandeja'

it('la tecla / lleva al buscador principal, no mientras se escribe en otro campo', () => {
  const props = { ref: null, valor: '', alCambiar: () => {}, ejemplo: '' }
  render(
    <>
      <Buscador {...props} etiqueta="Principal" />
      <Buscador {...props} etiqueta="Segundo" conAtajo={false} />
    </>,
  )
  const segundo = screen.getByLabelText('Segundo')
  segundo.focus()
  fireEvent.keyDown(segundo, { key: '/' })
  expect(document.activeElement).toBe(segundo)
  segundo.blur()
  fireEvent.keyDown(document.body, { key: '/' })
  expect(document.activeElement).toBe(screen.getByLabelText('Principal'))
})
