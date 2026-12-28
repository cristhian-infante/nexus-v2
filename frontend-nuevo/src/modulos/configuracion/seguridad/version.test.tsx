import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { fireEvent, render, screen, waitFor } from '@testing-library/react'
import { afterEach, expect, it, vi } from 'vitest'
import type { DatoAnterior, Movimiento } from './modelo'
import { VolverAVersion } from './version'

afterEach(() => vi.unstubAllGlobals())

const movimiento: Movimiento = {
  id: 7,
  fecha: '2026-12-20T10:00:00',
  accion: 'EDITO',
  usuario: 'Ana Ruiz',
  tabla: 'equipos',
  tablaNombre: 'Equipos',
  registroId: 1,
  registro: 'OSFLAP0001',
  enlace: null,
  cambios: [
    { campo: 'color', etiqueta: 'Color', antes: 'Negro', despues: 'Gris', oculto: false },
    { campo: 'modelo_id', etiqueta: 'Modelo', antes: 'E14', despues: 'E16', oculto: false },
  ],
  descripcion: null,
}
const dato = (campo: string, etiqueta: string, grupo: number, motivo: string | null = null) =>
  ({ campo, etiqueta, actual: 'hoy', anterior: 'ayer', grupo, motivo }) satisfies DatoAnterior

function abrir(datos: DatoAnterior[]) {
  const pedidos: { ruta: string; cuerpo: unknown }[] = []
  vi.stubGlobal('fetch', (ruta: string, opciones?: RequestInit) => {
    if (opciones?.method === 'POST') {
      pedidos.push({ ruta, cuerpo: JSON.parse(String(opciones.body)) })
      return Promise.resolve(new Response(JSON.stringify({ restaurados: 2 })))
    }
    const hoyIgual = ruta.includes('antes=false')
    return Promise.resolve(
      new Response(
        JSON.stringify({ fecha: movimiento.fecha, datos: hoyIgual ? [] : datos, motivo: null }),
      ),
    )
  })
  const alCerrar = vi.fn()
  render(
    <QueryClientProvider client={new QueryClient()}>
      <VolverAVersion m={movimiento} alCerrar={alCerrar} />
    </QueryClientProvider>,
  )
  return { pedidos, alCerrar }
}

it('propone lo que tocó ese cambio, junta lo que depende y restaura solo lo marcado', async () => {
  const { pedidos, alCerrar } = abrir([
    dato('fabricante_id', 'Marca', 0),
    dato('modelo_id', 'Modelo', 0),
    dato('color', 'Color', 5),
    dato('ip', 'IP', 6),
    dato('numero_serie', 'N° de serie', 3, 'Ya lo tiene otro equipo.'),
  ])
  const casilla = (name: string) => screen.getByRole('checkbox', { name })
  await screen.findByText('Ya lo tiene otro equipo.')
  expect(casilla('Marca')).toBeChecked()
  expect(casilla('Color')).toBeChecked()
  // Cambió después: no se propone, pero se puede marcar
  expect(casilla('IP')).not.toBeChecked()
  expect(casilla('N° de serie')).toBeDisabled()

  fireEvent.click(casilla('Marca'))
  expect(casilla('Modelo')).not.toBeChecked()
  fireEvent.click(casilla('IP'))
  fireEvent.click(screen.getByRole('button', { name: 'Restaurar lo marcado' }))
  await waitFor(() => expect(alCerrar).toHaveBeenCalled())
  expect(pedidos).toEqual([
    { ruta: '/api/auditoria/7/restaurar', cuerpo: { antes: true, campos: ['color', 'ip'] } },
  ])
})

it('si hoy está igual que entonces, lo dice y no ofrece restaurar', async () => {
  abrir([dato('color', 'Color', 5)])
  await screen.findByRole('checkbox', { name: 'Color' })
  fireEvent.click(screen.getByRole('radio', { name: 'Después de este cambio' }))
  expect(await screen.findByText(/no hay nada que restaurar/)).toBeInTheDocument()
  expect(screen.queryByRole('button', { name: 'Restaurar lo marcado' })).toBeNull()
})
