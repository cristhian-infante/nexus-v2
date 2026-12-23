import { useState } from 'react'
import { fireEvent, render, screen } from '@testing-library/react'
import { expect, it } from 'vitest'
import { EntradaDeRed } from './entrada-de-red'
import { errorDeIp, errorDeMac, formatearIp, formatearMac } from './red'

it('la MAC se arma sola, venga como venga', () => {
  expect(formatearMac('aabbc')).toBe('AA:BB:C')
  for (const m of ['aabbccddeeff', 'aa-bb-cc-dd-ee-ff', 'aabb.ccdd.eeff', 'MAC: AA:BB:CC:DD:EE:FF'])
    expect(formatearMac(m)).toBe('AA:BB:CC:DD:EE:FF')
  expect(formatearMac('zz')).toBe('')
  expect(errorDeMac('AA:BB:C')).toContain('5 de 12')
  expect(errorDeMac('')).toBeUndefined()
  expect(errorDeMac('AA:BB:CC:DD:EE:FF')).toBeUndefined()
})

it('la IP pone sus puntos y avisa si se pasa de 255 o le faltan números', () => {
  expect(formatearIp('1921')).toBe('192.1')
  expect(formatearIp('10,1,')).toBe('10.1.')
  expect(formatearIp('10..1a')).toBe('10.1')
  expect(formatearIp('IP 192.168.1.10/24')).toBe('192.168.1.10')
  expect(formatearIp('192.168.1.1001')).toBe('192.168.1.100')
  expect(errorDeIp('192.168.300.1')).toContain('255')
  expect(errorDeIp('192.168.1')).toContain('cuatro')
  expect(errorDeIp('192.168.1.')).toContain('cuatro')
  expect(errorDeIp('192.168.1.10')).toBeUndefined()
})

it('al borrar en el medio, el cursor se queda en su sitio', () => {
  function Prueba() {
    const [v, setV] = useState('AA:BB:CC')
    return <EntradaDeRed tipo="mac" aria-label="MAC" value={v} alCambiar={setV} />
  }
  render(<Prueba />)
  const campo = screen.getByLabelText('MAC') as HTMLInputElement
  // Borra la segunda B: queda AA:B:CC con el cursor después de la B
  campo.focus()
  const poner = Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value')!.set!
  poner.call(campo, 'AA:B:CC')
  campo.setSelectionRange(4, 4)
  fireEvent.input(campo)
  expect(campo.value).toBe('AA:BC:C')
  expect(campo.selectionStart).toBe(4)
})
