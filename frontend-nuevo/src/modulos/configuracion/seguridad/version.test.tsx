import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { fireEvent, render, screen, waitFor } from '@testing-library/react'
import { afterEach, expect, it, vi } from 'vitest'
import { LoQueSeDeshizo } from './deshechos'
import type { DatoAnterior, Movimiento, MovimientosADeshacer } from './modelo'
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

function abrir(datos: DatoAnterior[], movimientos: MovimientosADeshacer | null = null) {
  const pedidos: { ruta: string; cuerpo: unknown }[] = []
  vi.stubGlobal('fetch', (ruta: string, opciones?: RequestInit) => {
    if (opciones?.method === 'POST') {
      pedidos.push({ ruta, cuerpo: JSON.parse(String(opciones.body)) })
      return Promise.resolve(new Response(JSON.stringify({ restaurados: 2 })))
    }
    const hoyIgual = ruta.includes('antes=false')
    return Promise.resolve(
      new Response(
        JSON.stringify({
          fecha: movimiento.fecha,
          datos: hoyIgual ? [] : datos,
          motivo: null,
          movimientos,
        }),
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

const estado = {
  ...dato('estado', 'Estado', -1, 'Se cambia desde su pantalla.'),
  actual: 'Inactivo',
  anterior: 'Asignado',
}
const movimientos: MovimientosADeshacer = {
  cambios: [estado],
  asignadoA: 'Julio Martin',
  deshace: [
    {
      titulo: 'Devolución de Julio Martin',
      detalle: 'Avería',
      fecha: '2026-12-29T15:05:00',
      quien: 'Ana Ruiz',
      documentos: [
        { nombre: 'Acta de devolución ACT-9', destino: 'ANULADO', tipo: 'acta', id: 9 },
        { nombre: '2 fotos', destino: 'ANULADO', tipo: null, id: null },
      ],
    },
  ],
  sigue: ['La entrega a Julio Martin del 05/11/2026 vuelve a estar vigente.'],
  bloqueo: null,
}

it('un equipo vuelve a su estado deshaciendo lo posterior, con su motivo', async () => {
  const { pedidos, alCerrar } = abrir([estado, dato('color', 'Color', 5)], movimientos)
  expect(await screen.findByText('Asignado a Julio Martin')).toBeInTheDocument()
  expect(screen.getByText('Devolución de Julio Martin')).toBeInTheDocument()
  // El estado se ve arriba: no se repite entre los datos con "Se cambia desde su pantalla"
  expect(screen.queryByRole('checkbox', { name: 'Estado' })).toBeNull()

  const restaurar = screen.getByRole('button', { name: 'Restaurar y deshacer 1 movimiento' })
  fireEvent.click(restaurar)
  expect(screen.getByText('Escribe por qué se restaura.')).toBeInTheDocument()
  expect(screen.getByLabelText('Motivo')).toHaveFocus()
  expect(pedidos).toEqual([])

  fireEvent.change(screen.getByLabelText('Motivo'), { target: { value: 'Se devolvió por error' } })
  fireEvent.click(restaurar)
  await waitFor(() => expect(alCerrar).toHaveBeenCalled())
  expect(pedidos[0].cuerpo).toEqual({
    antes: true,
    campos: ['color'],
    deshacer: true,
    motivo: 'Se devolvió por error',
  })
})

it('se puede restaurar solo los datos, y si está bloqueado dice por qué', async () => {
  const { pedidos } = abrir([dato('color', 'Color', 5)], movimientos)
  fireEvent.click(await screen.findByRole('checkbox', { name: /^Deshacer lo que se registró/ }))
  expect(screen.queryByLabelText('Motivo')).toBeNull()
  fireEvent.click(screen.getByRole('button', { name: 'Restaurar lo marcado' }))
  await waitFor(() => expect(pedidos).toHaveLength(1))
  expect(pedidos[0].cuerpo).toEqual({ antes: true, campos: ['color'] })
})

it('si hoy lo tiene otra persona, lo dice y no ofrece deshacer', async () => {
  abrir([], { ...movimientos, bloqueo: 'Después se le entregó a Rosa Vega, que hoy lo tiene.' })
  expect(await screen.findByText(/Rosa Vega, que hoy lo tiene/)).toBeInTheDocument()
  expect(screen.queryByRole('button', { name: /^Restaurar/ })).toBeNull()
})

it('el historial recoge lo deshecho y abre lo que quedó anulado', () => {
  render(
    <LoQueSeDeshizo
      restauracion={{ motivo: 'Se devolvió por error', deshechos: movimientos.deshace }}
    />,
  )
  expect(
    screen.getByText('Ver el movimiento que se deshizo').closest('details'),
  ).not.toHaveAttribute('open')
  expect(screen.getByText('Acta de devolución ACT-9').tagName).toBe('BUTTON')
  expect(screen.getByText('2 fotos').tagName).toBe('SPAN')
})
