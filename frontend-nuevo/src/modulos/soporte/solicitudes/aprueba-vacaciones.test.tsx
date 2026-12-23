import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { fireEvent, render, screen, waitFor } from '@testing-library/react'
import { afterEach, expect, it, vi } from 'vitest'
import { api } from '@/nucleo/api'
import { ApruebaVacaciones } from './aprueba-vacaciones'

const ANA = { id: 1, nombre: 'Ana Paz' }
const LUIS = { id: 2, nombre: 'Luis Soto' }

const abrir = (aprobador: typeof ANA | null, suplente: typeof ANA | null = null) => {
  vi.spyOn(api, 'get').mockResolvedValue({
    actual: { aprobador, suplente, aprobadorDeVacaciones: false },
    candidatos: [ANA, LUIS],
  })
  render(
    <QueryClientProvider client={new QueryClient()}>
      <ApruebaVacaciones />
    </QueryClientProvider>,
  )
}

afterEach(() => vi.restoreAllMocks())

it('dice quién aprueba y su suplente, y al guardar conserva a los dos', async () => {
  const guardar = vi.spyOn(api, 'put').mockResolvedValue({})
  abrir(ANA, LUIS)

  await screen.findByText('Aprueba Ana Paz. Suplente: Luis Soto')
  fireEvent.click(screen.getByRole('button', { name: 'Cambiar' }))
  fireEvent.click(await screen.findByRole('button', { name: 'Guardar' }))

  await waitFor(() =>
    expect(guardar).toHaveBeenCalledWith(expect.stringContaining('/aprobacion'), {
      aprobadorId: 1,
      suplenteId: 2,
    }),
  )
})

it('sin nadie elegido, avisa que aprueba cualquiera con permiso', async () => {
  abrir(null)
  await screen.findByText('Aprueba cualquiera con permiso')
})
