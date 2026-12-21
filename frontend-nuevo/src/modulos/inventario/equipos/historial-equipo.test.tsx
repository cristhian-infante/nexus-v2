import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { fireEvent, render, screen } from '@testing-library/react'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { HistorialEquipo } from './historial-equipo'
import type { DetalleEquipo } from './modelo'

const json = (datos: unknown) =>
  Promise.resolve(
    new Response(JSON.stringify(datos), {
      status: 200,
      headers: { 'Content-Type': 'application/json' },
    }),
  )

const equipo = {
  etiqueta: 'BFPTLF0002',
  historialDeEstados: [],
  historialDeMantenimientos: [],
  historialDeAsignaciones: [
    {
      id: 3,
      persona: 'Ignacio Tirado',
      dni: '09752699',
      desde: '2025-03-19',
      hasta: null,
      tipo: null,
      motivoDevolucion: null,
      actas: [{ id: 30, codigo: 'ENT-0412', tipo: 'ENTREGA', estado: 'PENDIENTE' }],
    },
    {
      id: 2,
      persona: 'Ana Ruiz',
      dni: '44556677',
      desde: '2024-01-02',
      hasta: '2025-03-15',
      tipo: null,
      motivoDevolucion: null,
      actas: [
        { id: 20, codigo: 'ENT-0201', tipo: 'ENTREGA', estado: 'ANULADO' },
        { id: 21, codigo: 'ENT-0202', tipo: 'ENTREGA', estado: 'APROBADO' },
      ],
    },
  ],
} as unknown as DetalleEquipo

afterEach(() => vi.unstubAllGlobals())

describe('historial de asignaciones', () => {
  it('cada asignación muestra su acta de entrega y de devolución, y el acta se abre al costado', async () => {
    vi.stubGlobal('fetch', (url: string) =>
      url.includes('/actas/30')
        ? json({
            id: 30,
            codigo: 'ENT-0412',
            tipo: 'ENTREGA',
            estado: 'PENDIENTE',
            snapshot: { persona: { nombres: 'Ignacio', apellidos: 'Tirado' } },
            checklist: { antivirus: true, vpn: false },
            firmas: [],
            evidencias: [],
            firmadaEnPapel: false,
          })
        : json({ datos: [], pagina: 1, porPagina: 20, total: 0, ultimaPagina: 1 }),
    )
    const cliente = new QueryClient()
    cliente.setQueryData(['yo'], {
      id: 1,
      nombre: 'TI',
      correo: null,
      roles: [],
      permisos: ['inventario.actas.descargar-pdf', 'inventario.actas.regenerar'],
    })
    render(
      <QueryClientProvider client={cliente}>
        <HistorialEquipo e={equipo} />
      </QueryClientProvider>,
    )

    expect(screen.getByText('2 personas · 1 acta por firmar')).toBeInTheDocument()
    // Quien aún lo tiene no tiene devolución; un registro sin acta se avisa
    expect(screen.getByText('Aún lo tiene')).toBeInTheDocument()
    expect(screen.getByText('Sin acta')).toBeInTheDocument()
    // De la entrega regenerada se muestra la vigente, no la anulada
    expect(screen.getByText('ENT-0202')).toBeInTheDocument()
    expect(screen.queryByText('ENT-0201')).not.toBeInTheDocument()

    fireEvent.click(screen.getByRole('button', { name: 'Ver el acta de entrega ENT-0412' }))
    expect(await screen.findByText('Falta la firma de Ignacio Tirado.')).toBeInTheDocument()
    // Es la misma acta de la bandeja de Actas: con su PDF y lo que le toca a TI
    expect(screen.getByRole('button', { name: 'Ver PDF' })).toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'Recordar' })).toBeInTheDocument()
    expect(screen.getByText('Antivirus')).toBeInTheDocument()
  })
})
