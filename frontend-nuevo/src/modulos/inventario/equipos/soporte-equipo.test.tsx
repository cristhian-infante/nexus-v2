import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { fireEvent, render, screen, waitFor, within } from '@testing-library/react'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { SoporteEquipo } from './soporte-equipo'

const json = (datos: unknown) =>
  Promise.resolve(
    new Response(JSON.stringify(datos), {
      status: 200,
      headers: { 'Content-Type': 'application/json' },
    }),
  )

const conTicket = {
  id: null,
  ticketId: 7,
  codigo: 'TK-2026-0451',
  titulo: 'Se apaga',
  estado: 'cerrado',
  estadoEtiqueta: 'Cerrado',
  problema: 'La laptop se apaga sola',
  solucion: 'Limpieza del ventilador',
  tecnico: 'Juan Pérez',
  fecha: '2026-09-03T10:00:00',
  fotos: [],
}
const directa = {
  ...conTicket,
  id: 3,
  ticketId: null,
  codigo: null,
  titulo: null,
  estado: null,
  estadoEtiqueta: null,
  problema: 'Teclas que no responden',
  solucion: 'Cambio de teclado',
  fecha: '2026-08-14T09:00:00',
}
const garantia = {
  id: 5,
  proveedor: 'Lenovo',
  numeroCaso: '7781',
  falla: 'Bisagra rota',
  fechaReporte: '2026-06-02',
  fechaEnvio: '2026-06-03',
  fechaDevolucion: '2026-06-20',
  etapa: 'CERRADO',
  resultado: 'REPARADO',
  detalleResultado: null,
  equipoReemplazo: null,
  diasFuera: 0,
  demorado: false,
  abiertoPor: 'TI',
  tieneFormato: true,
  pendiente: null,
}

function abrir(permisos: string[], enviados: unknown[] = [], garantias: unknown[] = [garantia]) {
  vi.stubGlobal('fetch', (url: string, opciones: RequestInit = {}) => {
    if (opciones.method === 'POST') {
      enviados.push(JSON.parse(String(opciones.body)))
      return json([
        { ...directa, id: 4, problema: 'No enciende', solucion: 'Cambio de cargador' },
        conTicket,
        directa,
      ])
    }
    return json(url.includes('/garantias') ? garantias : [conTicket, directa])
  })
  const cliente = new QueryClient()
  cliente.setQueryData(['yo'], {
    id: 1,
    nombre: 'TI',
    correo: 'ti@ejemplo.test',
    roles: [],
    permisos,
  })
  render(
    <QueryClientProvider client={cliente}>
      <SoporteEquipo etiqueta="OSFLAP0150" />
    </QueryClientProvider>,
  )
}

afterEach(() => vi.unstubAllGlobals())

describe('soporte del equipo', () => {
  it('junta tickets, soporte directo y garantías, y filtra por origen', async () => {
    abrir([])

    expect(await screen.findByText('1 con ticket · 1 sin ticket · 1 garantía')).toBeInTheDocument()
    expect(screen.getByText('TK-2026-0451')).toBeInTheDocument()
    expect(screen.getByText('Soporte directo')).toBeInTheDocument()
    expect(screen.getByText('Garantía · Lenovo')).toBeInTheDocument()
    expect(
      within(screen.getByRole('list', { name: 'Avance del caso' })).getAllByText(/: hecho/),
    ).toHaveLength(3)

    fireEvent.click(screen.getByRole('button', { name: 'Garantías' }))
    expect(screen.queryByText('TK-2026-0451')).not.toBeInTheDocument()
    expect(screen.getByText('Garantía · Lenovo')).toBeInTheDocument()

    fireEvent.click(screen.getByRole('button', { name: 'Todo' }))
    fireEvent.change(screen.getByLabelText('Buscar en el historial de soporte'), {
      target: { value: 'teclado' },
    })
    await waitFor(() => expect(screen.queryByText('Garantía · Lenovo')).not.toBeInTheDocument())
    expect(screen.getByText('Soporte directo')).toBeInTheDocument()
    // Sin permiso de atender: ni registrar ni editar
    expect(screen.queryByRole('button', { name: 'Registrar soporte' })).not.toBeInTheDocument()
    expect(screen.queryByRole('button', { name: 'Editar atención' })).not.toBeInTheDocument()
  })

  it('una garantía atendida en sitio no figura como enviada al proveedor', async () => {
    const visita = { fecha: '2026-06-02', detalle: 'Cambió la placa', solucionado: false }
    abrir(
      [],
      [],
      [
        {
          ...garantia,
          fechaEnvio: null,
          intervenciones: [
            { ...visita, id: 1 },
            { ...visita, id: 2, solucionado: true },
          ],
        },
      ],
    )

    const pasos = within(await screen.findByRole('list', { name: 'Avance del caso' }))
    expect(pasos.getByText('Atendido en sitio (2 visitas)')).toBeInTheDocument()
    expect(pasos.getByText('Cerrado')).toBeInTheDocument()
    expect(pasos.queryByText('Con el proveedor')).not.toBeInTheDocument()
    expect(pasos.getAllByText(/: hecho/)).toHaveLength(3)
  })

  it('registra soporte sin ticket: pide problema y solución', async () => {
    const enviados: unknown[] = []
    abrir(['soporte.tickets.atender'], enviados)

    fireEvent.click(await screen.findByRole('button', { name: 'Registrar soporte' }))
    fireEvent.click(screen.getByRole('button', { name: 'Registrar' }))
    expect(screen.getByText('Cuenta qué tenía el equipo.')).toBeInTheDocument()
    expect(enviados).toHaveLength(0)

    fireEvent.change(screen.getByLabelText('Problema'), { target: { value: 'No enciende' } })
    fireEvent.change(screen.getByLabelText('Solución'), { target: { value: 'Cambio de cargador' } })
    fireEvent.click(screen.getByRole('button', { name: 'Registrar' }))

    await waitFor(() => expect(enviados).toHaveLength(1))
    expect(enviados[0]).toEqual(
      expect.objectContaining({ problema: 'No enciende', solucion: 'Cambio de cargador' }),
    )
    expect(await screen.findByText('No enciende')).toBeInTheDocument()
  })
})
