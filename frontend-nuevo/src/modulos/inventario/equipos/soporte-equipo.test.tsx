import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { fireEvent, render, screen, waitFor, within } from '@testing-library/react'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { plazoDelTicket } from './modelo'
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

function abrir(
  permisos: string[],
  enviados: unknown[] = [],
  garantias: unknown[] = [garantia],
  abiertos: unknown[] = [],
) {
  vi.stubGlobal('fetch', (url: string, opciones: RequestInit = {}) => {
    if (opciones.method === 'PUT') {
      enviados.push(JSON.parse(String(opciones.body)))
      return json(garantias[0])
    }
    if (opciones.method === 'POST') {
      enviados.push(JSON.parse(String(opciones.body)))
      return json([
        { ...directa, id: 4, problema: 'No enciende', solucion: 'Cambio de cargador' },
        conTicket,
        directa,
      ])
    }
    if (url.includes('/tickets-abiertos')) {
      return json(abiertos)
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
    // Se lo llevó el proveedor: el recorrido (se lo llevó y volvió), plegado bajo la solución
    expect(screen.getByText('Se lo llevó · 0 días fuera')).toBeInTheDocument()
    fireEvent.click(screen.getByRole('button', { name: 'Ver el recorrido (2)' }))
    const recorrido = within(screen.getByRole('list', { name: 'Recorrido del caso' }))
    expect(recorrido.getByText('Se lo llevó el proveedor · 03/06/2026')).toBeInTheDocument()
    expect(recorrido.getByText('Volvió · 20/06/2026')).toBeInTheDocument()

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

  it('los tickets abiertos van arriba, en curso, con su plazo y el filtro propio', async () => {
    const abierto = {
      id: 12,
      codigo: 'TIC-0012',
      titulo: 'No carga mis documentos',
      estado: 'en_progreso',
      estadoEtiqueta: 'En atención',
      prioridad: 'media',
      prioridadEtiqueta: 'Media',
      creador: 'Ana Ruiz',
      asignado: 'Juan Pérez',
      creadoEn: '2026-11-20T09:00:00',
      sla: { estado: 'vencida', venceEn: '2020-01-01T00:00:00' },
    }
    abrir([], [], [garantia], [abierto])

    const enCurso = within(await screen.findByRole('region', { name: 'Tickets en curso' }))
    expect(enCurso.getByText('TIC-0012')).toBeInTheDocument()
    expect(enCurso.getByText('En atención')).toBeInTheDocument()
    expect(enCurso.getByText(/^Vencido hace/)).toBeInTheDocument()
    expect(enCurso.getByText(/lo atiende Juan Pérez/)).toBeInTheDocument()
    expect(screen.getByText(/^1 en curso · 1 con ticket/)).toBeInTheDocument()

    // En curso: solo los abiertos; Sin ticket: ninguno
    fireEvent.click(screen.getByRole('button', { name: 'En curso (1)' }))
    expect(screen.getByText('TIC-0012')).toBeInTheDocument()
    expect(screen.queryByText('TK-2026-0451')).not.toBeInTheDocument()
    fireEvent.click(screen.getByRole('button', { name: 'Sin ticket' }))
    expect(screen.queryByText('TIC-0012')).not.toBeInTheDocument()
  })

  it('el plazo de un ticket abierto se lee en palabras', () => {
    const ahora = new Date('2026-12-21T10:00:00')
    expect(plazoDelTicket({ estado: 'a_tiempo', venceEn: '2026-12-21T13:00:00' }, ahora)).toEqual({
      texto: 'Vence en 3 h',
      tono: 'normal',
    })
    expect(plazoDelTicket({ estado: 'por_vencer', venceEn: '2026-12-21T10:20:00' }, ahora)).toEqual(
      {
        texto: 'Vence en 20 min',
        tono: 'alerta',
      },
    )
    expect(plazoDelTicket({ estado: 'vencida', venceEn: '2026-12-18T10:00:00' }, ahora)).toEqual({
      texto: 'Vencido hace 3 días',
      tono: 'vencido',
    })
    expect(plazoDelTicket({ estado: 'pausada', venceEn: null }, ahora)?.texto).toBe(
      'Plazo en pausa',
    )
    expect(plazoDelTicket({ estado: 'sin_plazo', venceEn: null }, ahora)).toBeNull()
  })

  it('una garantía en sitio muestra la solución arriba y lo hecho en cada visita, y se corrige', async () => {
    const enviados: unknown[] = []
    abrir(['inventario.equipos.cambiar-estado'], enviados, [
      {
        ...garantia,
        fechaEnvio: null,
        detalleResultado: 'Cambió la tapa',
        intervenciones: [
          {
            id: 1,
            fecha: '2026-06-02',
            detalle: 'Cambió la placa',
            solucionado: false,
            pendienteTipo: 'PIEZA',
            pendiente: 'La tapa',
            fechaEstimada: '2026-06-10',
            registradoPor: 'Juan Pérez',
          },
          { id: 2, fecha: '2026-06-20', detalle: 'Cambió la tapa', solucionado: true },
        ],
      },
    ])

    expect(await screen.findByText('En sitio · 2 visitas')).toBeInTheDocument()
    expect(screen.queryByText(/Se lo llevó/)).not.toBeInTheDocument()
    fireEvent.click(screen.getByRole('button', { name: 'Ver las 2 visitas' }))
    const visitas = within(screen.getByRole('list', { name: 'Recorrido del caso' }))
    expect(visitas.getByText('Cambió la placa')).toBeInTheDocument()
    expect(
      visitas.getByText(/Faltó una pieza: La tapa · estimado 10\/06\/2026/),
    ).toBeInTheDocument()
    expect(visitas.getByText('Quedó solucionado')).toBeInTheDocument()

    // La solución guardada era la última visita: se corrige con la que resolvió la falla
    fireEvent.click(screen.getByRole('button', { name: 'Corregir' }))
    fireEvent.change(screen.getByLabelText('Solución del caso'), { target: { value: ' ' } })
    fireEvent.click(screen.getByRole('button', { name: 'Guardar solución' }))
    expect(screen.getByText('Escribe qué resolvió la falla reportada.')).toBeInTheDocument()
    fireEvent.click(screen.getByRole('button', { name: 'Usar visita 1: Cambió la placa' }))
    fireEvent.click(screen.getByRole('button', { name: 'Guardar solución' }))
    await waitFor(() => expect(enviados).toContainEqual({ solucion: 'Cambió la placa' }))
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
