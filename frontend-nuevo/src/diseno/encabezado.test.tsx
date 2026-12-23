import { useState } from 'react'
import { render, screen, within } from '@testing-library/react'
import { expect, it } from 'vitest'
import { Encabezado, LugarDelEncabezado } from './encabezado'

function ConFranja() {
  const [lugar, setLugar] = useState<HTMLElement | null>(null)
  return (
    <LugarDelEncabezado value={lugar}>
      <div data-testid="franja" ref={setLugar} />
      <main>
        <Encabezado titulo="Compras" detalle="12">
          <button type="button">Nueva</button>
        </Encabezado>
      </main>
    </LugarDelEncabezado>
  )
}

it('el título y los botones del módulo salen en la franja, no donde se escribieron', () => {
  render(<ConFranja />)
  const franja = within(screen.getByTestId('franja'))
  expect(franja.getByRole('heading', { name: 'Compras' })).toBeInTheDocument()
  expect(franja.getByRole('button', { name: 'Nueva' })).toBeInTheDocument()
  expect(screen.getByRole('main')).toBeEmptyDOMElement()
})
