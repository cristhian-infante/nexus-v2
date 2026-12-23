import { useState } from 'react'
import { fireEvent, render, screen, within } from '@testing-library/react'
import { describe, expect, it } from 'vitest'
import { BotonDeFiltros, FiltrosPuestos } from './filtros-movil'

const SEDES = Array.from({ length: 14 }, (_, i) => ({
  valor: String(i),
  etiqueta: i === 13 ? 'Almacén Surco' : `Sede ${i}`,
  cantidad: 14 - i,
}))

function Lista() {
  const [elegidos, setElegidos] = useState<string[]>([])
  const grupos = [
    { clave: 'sede', titulo: 'Sede', opciones: SEDES, elegidos },
    {
      clave: 'tipo',
      titulo: 'Tipo',
      opciones: [{ valor: 'x', etiqueta: 'Sin filas', cantidad: 0 }],
      elegidos: [],
    },
  ]
  return (
    <>
      <BotonDeFiltros
        grupos={grupos}
        alCambiar={(_, valores) => setElegidos(valores)}
        alLimpiar={() => setElegidos([])}
        resultados={{ total: 3, uno: 'equipo', varios: 'equipos' }}
      />
      <FiltrosPuestos grupos={grupos} alCambiar={(_, valores) => setElegidos(valores)} />
    </>
  )
}

describe('los filtros en el celular', () => {
  it('buscan en las listas largas, se quitan con la ✕ y no muestran lo que no tiene filas', async () => {
    render(<Lista />)
    fireEvent.click(screen.getByRole('button', { name: 'Filtros' }))
    const panel = within(await screen.findByRole('dialog', { name: 'Filtros' }))
    expect(panel.queryByRole('button', { name: /Almacén/ })).toBeNull()
    expect(panel.queryByText('Tipo')).toBeNull()

    fireEvent.change(panel.getByRole('searchbox', { name: 'Buscar en Sede' }), {
      target: { value: 'almacen' },
    })
    fireEvent.click(panel.getByRole('button', { name: /Almacén Surco/ }))
    fireEvent.click(panel.getByRole('button', { name: 'Ver 3 equipos' }))

    expect(await screen.findByRole('button', { name: 'Filtros, 1 puestos' })).toBeDefined()
    fireEvent.click(screen.getByRole('button', { name: 'Quitar Almacén Surco' }))
    expect(screen.getByRole('button', { name: 'Filtros' })).toBeDefined()
    expect(screen.queryByRole('list', { name: 'Filtros puestos' })).toBeNull()
  })

  it('un filtro puede ser un campo, como una fecha', async () => {
    const grupos = [
      {
        clave: 'desde',
        titulo: 'Desde',
        opciones: [],
        elegidos: [],
        campo: <input type="date" aria-label="Desde" />,
      },
    ]
    const nada = () => {}
    render(
      <BotonDeFiltros
        grupos={grupos}
        alCambiar={nada}
        alLimpiar={nada}
        resultados={{ total: 0, uno: 'movimiento', varios: 'movimientos' }}
      />,
    )
    fireEvent.click(screen.getByRole('button', { name: 'Filtros' }))
    const panel = within(await screen.findByRole('dialog', { name: 'Filtros' }))
    expect(panel.getByLabelText('Desde', { selector: 'input' })).toBeDefined()
    expect(panel.getByRole('button', { name: 'Nada coincide' })).toBeDefined()
  })
})
