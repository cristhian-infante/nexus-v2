import { act, fireEvent, render, screen } from '@testing-library/react'
import { afterEach, beforeEach, expect, it, vi } from 'vitest'
import { ErrorApi } from '@/nucleo/api'
import { ErrorDePantalla, SinServidor } from './error-de-pantalla'

beforeEach(() => vi.useFakeTimers())
afterEach(() => {
  vi.useRealTimers()
  vi.unstubAllGlobals()
})

it('espera al servidor y abre la página cuando vuelve', async () => {
  let arriba = false
  const pedir = vi.fn(() => Promise.resolve(new Response('{}', { status: arriba ? 200 : 502 })))
  vi.stubGlobal('fetch', pedir)
  const recargar = vi.fn()
  render(<SinServidor estado={502} recargar={recargar} />)

  for (let s = 0; s < 5; s++) await act(() => vi.advanceTimersByTimeAsync(1000))
  expect(pedir).toHaveBeenCalledTimes(1)
  expect(recargar).not.toHaveBeenCalled()
  expect(screen.getByText(/en 5 s · código 502/)).toBeTruthy()

  arriba = true
  fireEvent.click(screen.getByRole('button', { name: 'Probar ahora' }))
  await act(() => vi.advanceTimersByTimeAsync(0))
  expect(recargar).toHaveBeenCalledTimes(1)
})

it('distingue el servidor caído de una pantalla con error', () => {
  const { unmount } = render(<ErrorDePantalla error={new ErrorApi(503, 'x')} />)
  expect(screen.getByText('Volvemos en un momento')).toBeTruthy()
  unmount()
  render(<ErrorDePantalla error={new TypeError('no se lee')} />)
  expect(screen.getByText('Esta pantalla no se pudo abrir')).toBeTruthy()
  expect(screen.queryByText('no se lee')).toBeNull()
})
