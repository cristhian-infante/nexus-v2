import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { fireEvent, render, screen } from '@testing-library/react'
import { describe, expect, it, vi } from 'vitest'
import { Sheet, SheetContent } from '@/components/ui/sheet'
import { ReservarEquipo } from './reservar'

function abrir() {
  const fetch = vi.fn()
  vi.stubGlobal('fetch', fetch)
  const cliente = new QueryClient()
  cliente.setQueryData(['yo'], {
    id: 1,
    nombre: 'TI',
    correo: 'ti@ejemplo.test',
    roles: [],
    permisos: [],
  })
  render(
    <QueryClientProvider client={cliente}>
      <Sheet open>
        <SheetContent>
          <ReservarEquipo etiqueta="OSFLAP0001" alTerminar={() => {}} />
        </SheetContent>
      </Sheet>
    </QueryClientProvider>,
  )
  return fetch
}

describe('reservar un equipo', () => {
  it('pide para quién y para qué antes de ir al servidor', () => {
    const fetch = abrir()
    fireEvent.click(screen.getByRole('button', { name: 'Reservar' }))

    expect(screen.getByText('Elige para quién es el equipo.')).toBeInTheDocument()
    expect(screen.getByText('Elige para qué se reserva.')).toBeInTheDocument()
    expect(fetch).not.toHaveBeenCalled()
  })

  it('con "Otro" el detalle es obligatorio', () => {
    abrir()
    fireEvent.click(screen.getByLabelText('Otro'))
    expect(screen.getByLabelText('Detalle')).toBeInTheDocument()
    fireEvent.click(screen.getByRole('button', { name: 'Reservar' }))

    expect(screen.getByText('Cuenta el motivo en una línea.')).toBeInTheDocument()
  })
})
