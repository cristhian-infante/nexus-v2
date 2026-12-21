import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { fireEvent, render, screen, waitFor, within } from '@testing-library/react'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { Sheet, SheetContent } from '@/components/ui/sheet'
import type { DetalleTicket } from './modelo'
import { VistaTicket } from './vista-ticket'

const detalle = (cambios: Partial<DetalleTicket['ticket']> = {}, puede = {}): DetalleTicket => ({
  ticket: {
    id: 12,
    codigo: 'TIC-0012',
    titulo: 'No carga mis documentos',
    estado: 'en_progreso',
    estadoEtiqueta: 'En atención',
    prioridad: 'media',
    prioridadEtiqueta: 'Media',
    categoria: 'Nube',
    creador: 'Ana Ruiz',
    asignado: 'Juan Pérez',
    sede: 'Lima',
    creadoEn: '2026-11-20T09:14:00',
    descripcion: 'La nube sale en rojo',
    problema: null,
    solucion: null,
    equipo: null,
    resueltoEn: null,
    cerradoEn: null,
    sla: { resolucion: { estado: 'pausada', venceEn: null } },
    adjuntos: [],
    ...cambios,
  },
  comentarios: [
    {
      id: 1,
      cuerpo: 'Sale con una X roja',
      esInterno: false,
      autor: 'Ana Ruiz',
      esMio: false,
      esDeQuienReporto: true,
      creadoEn: '2026-11-20T09:20:00',
      adjuntos: [],
    },
    {
      id: 2,
      cuerpo: 'Licencia vencida',
      esInterno: true,
      autor: 'Juan Pérez',
      esMio: true,
      esDeQuienReporto: false,
      creadoEn: '2026-11-20T10:30:00',
      adjuntos: [],
    },
  ],
  historial: [
    {
      id: 1,
      campo: 'estado',
      valorAnterior: 'En espera',
      valorNuevo: 'En atención',
      usuario: 'Juan Pérez',
      creadoEn: '2026-11-20T10:01:00',
    },
  ],
  puede: { gestionar: true, comentar: true, notaInterna: true, ...puede },
})

const json = (cuerpo: unknown) =>
  Promise.resolve(
    new Response(JSON.stringify(cuerpo), { headers: { 'Content-Type': 'application/json' } }),
  )

/** Abre el panel; las acciones solo quedan registradas (no se envía nada: responder y resolver notifican) */
function abrir(d: DetalleTicket) {
  const pedidos: { url: string; metodo: string; cuerpo: unknown }[] = []
  vi.stubGlobal('fetch', (url: string, opciones: RequestInit = {}) => {
    const metodo = opciones.method ?? 'GET'
    if (metodo !== 'GET') {
      pedidos.push({
        url,
        metodo,
        cuerpo:
          opciones.body instanceof FormData ? opciones.body : JSON.parse(String(opciones.body)),
      })
    }
    return json(d)
  })
  render(
    <QueryClientProvider client={new QueryClient()}>
      <Sheet open>
        <SheetContent>
          <VistaTicket id="12" />
        </SheetContent>
      </Sheet>
    </QueryClientProvider>,
  )
  return pedidos
}

afterEach(() => vi.unstubAllGlobals())

describe('vista rápida de un ticket', () => {
  it('muestra el ticket, la conversación con la nota interna aparte y el historial', async () => {
    abrir(detalle())

    expect(await screen.findByText('No carga mis documentos')).toBeInTheDocument()
    expect(screen.getByText('Plazo en pausa')).toBeInTheDocument()
    const conversacion = within(screen.getByRole('list', { name: 'Conversación' }))
    expect(conversacion.getByText('Sale con una X roja')).toBeInTheDocument()
    expect(conversacion.getByText(/Nota interna · Tú/)).toBeInTheDocument()

    fireEvent.click(screen.getByRole('tab', { name: 'Historial (1)' }))
    expect(screen.getByText('Estado: En espera → En atención')).toBeInTheDocument()
  })

  it('responde, o guarda una nota interna, sin salir del panel', async () => {
    const pedidos = abrir(detalle())
    await screen.findByText('No carga mis documentos')

    fireEvent.click(screen.getByRole('button', { name: 'Responder' }))
    expect(screen.getByText('Escribe un mensaje.')).toBeInTheDocument()
    expect(pedidos).toHaveLength(0)

    fireEvent.click(screen.getByLabelText('Nota interna'))
    fireEvent.change(screen.getByLabelText('Mensaje'), { target: { value: 'Pedí la licencia' } })
    fireEvent.click(screen.getByRole('button', { name: 'Guardar nota' }))
    await waitFor(() => expect(pedidos).toHaveLength(1))
    expect(pedidos[0].url).toContain('/api/soporte/tickets/12/comentarios')
    const parte = (pedidos[0].cuerpo as FormData).get('datos') as Blob
    expect(JSON.parse(await parte.text())).toEqual({ cuerpo: 'Pedí la licencia', esInterno: true })
  })

  it('marcar resuelto pide el problema y la solución', async () => {
    const pedidos = abrir(detalle())
    await screen.findByText('No carga mis documentos')

    fireEvent.click(screen.getByRole('button', { name: 'Marcar resuelto' }))
    fireEvent.click(screen.getByRole('button', { name: 'Marcar resuelto' }))
    expect(screen.getByText('Describe cuál fue el problema.')).toBeInTheDocument()
    expect(screen.getByText('Describe la solución que aplicaste.')).toBeInTheDocument()

    fireEvent.change(screen.getByLabelText('Cuál fue el problema'), {
      target: { value: 'Licencia vencida' },
    })
    fireEvent.change(screen.getByLabelText('Qué se hizo'), { target: { value: 'Se renovó' } })
    fireEvent.click(screen.getByRole('button', { name: 'Marcar resuelto' }))
    await waitFor(() =>
      expect(pedidos).toEqual([
        {
          url: expect.stringContaining('/api/soporte/tickets/12'),
          metodo: 'PATCH',
          cuerpo: { estado: 'resuelto', problema: 'Licencia vencida', solucion: 'Se renovó' },
        },
      ]),
    )
  })

  it('un ticket en espera se atiende primero; sin permisos no hay acciones', async () => {
    const pedidos = abrir(
      detalle({ estado: 'nuevo', estadoEtiqueta: 'En espera' }, { tomar: true, comentar: false }),
    )
    fireEvent.click(await screen.findByRole('button', { name: 'Iniciar atención' }))
    await waitFor(() => expect(pedidos[0]?.url).toContain('/api/soporte/tickets/12/tomar'))
    expect(screen.queryByRole('button', { name: 'Responder' })).not.toBeInTheDocument()
  })
})
