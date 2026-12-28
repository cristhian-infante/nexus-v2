import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import {
  createMemoryHistory,
  createRootRoute,
  createRouter,
  RouterProvider,
} from '@tanstack/react-router'
import { act, cleanup, fireEvent, render, screen, within } from '@testing-library/react'
import { afterEach, beforeEach, expect, it, vi } from 'vitest'
import { Contenido } from './inicio'
import type { ResumenInicio, Tarea } from './inicio-modelo'

const VACIO = {
  estadisticas: null,
  misEquipos: [],
  acciones: {},
  mios: { actasPorFirmar: 0, tickets: [], solicitudes: [], porAprobar: [] },
  soporte: null,
} as unknown as ResumenInicio

const SOPORTE = {
  abiertos: 3,
  vencidos: 1,
  sinAsignar: 2,
  misAsignados: 0,
  creadosHoy: 0,
  resueltosSemana: 9,
  cola: [],
}

function abrir(r: ResumenInicio, tareas: Tarea[] = [], permisos: string[] = []) {
  const cliente = new QueryClient({ defaultOptions: { queries: { retry: false } } })
  cliente.setQueryData(['yo'], { id: 7, nombre: 'Ana', correo: null, roles: [], permisos })
  const router = createRouter({
    routeTree: createRootRoute({
      component: () => <Contenido r={r} ahora={0} tareas={tareas} />,
    }),
    history: createMemoryHistory({ initialEntries: ['/'] }),
  })
  render(
    <QueryClientProvider client={cliente}>
      <RouterProvider router={router as never} />
    </QueryClientProvider>,
  )
}

beforeEach(() => {
  vi.stubGlobal(
    'fetch',
    async (ruta: string) =>
      new Response(JSON.stringify(ruta.includes('/notificaciones') ? { notificaciones: [] } : {}), {
        headers: { 'Content-Type': 'application/json' },
      }),
  )
})
afterEach(() => {
  vi.unstubAllGlobals()
  localStorage.clear()
})

it('sin pedidos ni pendientes dice que está al día, sin tarjetas vacías', async () => {
  abrir(VACIO)
  expect(await screen.findByText(/Estás al día/)).toBeInTheDocument()
  // Solo queda el video de cómo se usa
  expect(screen.getAllByRole('heading')).toHaveLength(1)
  expect(screen.queryByRole('tablist')).toBeNull()
})

it('con un pendiente muestra solo esa tarjeta', async () => {
  abrir(VACIO, [
    {
      clave: 'actas',
      titulo: 'Actas por firmar',
      cantidad: 1,
      tono: 'normal',
      destino: { to: '/inventario/actas', search: {} },
    } as unknown as Tarea,
  ])
  expect(await screen.findByText('Actas por firmar')).toBeInTheDocument()
  expect(screen.queryByText(/Estás al día/)).toBeNull()
  expect(screen.queryByRole('tablist')).toBeNull()
})

it('lo que tengo a mi cargo se nombra por el modelo, también para TI', async () => {
  const equipo = {
    asignacionId: 1,
    etiqueta: 'OSFCMP0158',
    tipo: 'Laptop',
    fabricante: 'HP',
    modelo: 'ENVY x360',
    lineaNumero: null,
    actaPendiente: false,
  }
  abrir(
    { ...VACIO, misEquipos: [equipo] } as unknown as ResumenInicio,
    [],
    ['inventario.equipos.ver-detalle'],
  )
  expect(await screen.findByText('HP ENVY x360')).toBeInTheDocument()
  expect(screen.getByText('Laptop')).toBeInTheDocument()
  expect(screen.queryByText(/OSFCMP0158/)).toBeNull()
})

it('el video de cómo se usa se abre aquí mismo y salta a cada parte', async () => {
  const ver = vi.spyOn(HTMLMediaElement.prototype, 'play').mockResolvedValue()
  abrir(VACIO)
  fireEvent.click(await screen.findByRole('button', { name: 'Ver video' }))
  fireEvent.click(await screen.findByRole('button', { name: /^Firmar un acta/ }))
  expect(document.querySelector('video')!.currentTime).toBeGreaterThan(0)
  expect(ver).toHaveBeenCalled()
})

it('el video se puede ocultar, deshacer, y oculto ya no vuelve a salir', async () => {
  const ocultar = { name: 'Ocultar el video de mi Inicio' }
  abrir(VACIO)
  fireEvent.click(await screen.findByRole('button', ocultar))
  expect(screen.getByRole('status')).toHaveTextContent('en el menú de tu foto')
  fireEvent.click(screen.getByRole('button', { name: 'Deshacer' }))
  vi.useFakeTimers()
  fireEvent.click(screen.getByRole('button', ocultar))
  // Si no hace nada, el aviso se va solo; con el mouse encima, espera
  fireEvent.mouseEnter(screen.getByRole('status'))
  act(() => vi.advanceTimersByTime(20_000))
  fireEvent.mouseLeave(screen.getByRole('status'))
  act(() => vi.advanceTimersByTime(8_000))
  expect(screen.queryByRole('status')).toBeNull()
  vi.useRealTimers()
  cleanup()

  abrir(VACIO)
  await screen.findByText(/Estás al día/)
  expect(screen.queryByRole('button', { name: 'Ver video' })).toBeNull()
  expect(screen.queryByText(/Video oculto/)).toBeNull()
})

it('TI no ve el video del empleado', async () => {
  abrir({
    ...VACIO,
    soporte: SOPORTE,
    misEquipos: [{ asignacionId: 1, etiqueta: 'A', tipo: 'Laptop', actaPendiente: false }],
  } as unknown as ResumenInicio)
  expect(await screen.findByText('A tu cargo')).toBeInTheDocument()
  expect(screen.queryByRole('button', { name: 'Ver video' })).toBeNull()
})

it('TI ve cómo va soporte y los plazos con su parte, sin repetir los vencidos en los pendientes', async () => {
  const ticket = (id: number, estado: string, horas: number) => ({
    id,
    codigo: `TIC-${id}`,
    titulo: `Ticket ${id}`,
    creadoEn: new Date(Date.now() - 86_400_000).toISOString(),
    sla: { estado, venceEn: new Date(Date.now() + horas * 3_600_000).toISOString() },
  })
  const datos = [ticket(1, 'vencida', -2), ticket(2, 'por_vencer', 1), ticket(3, 'a_tiempo', 48)]
  const dia = (fecha: string, creados: number, resueltos: number) => ({ fecha, creados, resueltos })
  vi.stubGlobal(
    'fetch',
    async (ruta: string) =>
      new Response(
        JSON.stringify(
          ruta.includes('/reportes')
            ? {
                reporte: {
                  kpis: { cumplimientoResolucion: 92.4 },
                  serie: {
                    agrupacion: 'dia',
                    puntos: [dia('2026-12-27', 1, 0), dia('2026-12-28', 2, 1)],
                  },
                },
              }
            : ruta.includes('/tickets')
              ? { tickets: { datos, total: 10, ultimaPagina: 1 } }
              : { notificaciones: [] },
        ),
        { headers: { 'Content-Type': 'application/json' } },
      ),
  )
  const tarea = (clave: string, titulo: string) =>
    ({
      clave,
      titulo,
      cantidad: 1,
      tono: 'normal',
      destino: { to: '/soporte/tickets', search: {} },
    }) as unknown as Tarea
  abrir(
    {
      ...VACIO,
      soporte: SOPORTE,
    } as unknown as ResumenInicio,
    [tarea('vencidos', 'Tickets vencidos'), tarea('papel', 'Actas en papel por revisar')],
    ['soporte.reportes.ver'],
  )
  // Hoy se crearon 2 y se resolvió 1: ayer había uno menos
  const soporte = await screen.findByRole('region', { name: 'Soporte' })
  expect(await within(soporte).findByText(/\+1 vs\. ayer/)).toBeInTheDocument()
  expect(soporte).toHaveTextContent('1 de 3 tickets está vencido')
  expect(within(soporte).getByRole('link', { name: 'Ver vencidos' })).toHaveAttribute(
    'href',
    '/soporte/tickets?vista=vencidos',
  )
  expect(await screen.findByText('92%')).toBeInTheDocument()
  expect(screen.getByRole('link', { name: /Próximos a vencer\s*1\s*10%/ })).toBeInTheDocument()
  const porHacer = screen.getByRole('region', { name: 'Por hacer' })
  expect(porHacer).toHaveTextContent('Actas en papel por revisar')
  expect(porHacer).not.toHaveTextContent('Tickets vencidos')
})

it('un ticket sin asignar se toma desde Inicio; el que ya tiene responsable, no', async () => {
  const pedidos: string[] = []
  const ticket = (id: number, asignado: string | null) => ({
    id,
    codigo: `TIC-${id}`,
    titulo: `Ticket ${id}`,
    estado: 'nuevo',
    asignado,
    asignadoId: asignado && 9,
    creadoEn: '2026-12-01T10:00:00',
    sla: { estado: 'vencida', venceEn: '2026-12-02T10:00:00' },
  })
  vi.stubGlobal('fetch', async (ruta: string, o?: RequestInit) => {
    if (o?.method === 'POST') pedidos.push(ruta)
    const datos = [ticket(1, null), ticket(2, 'Beto')]
    return new Response(
      JSON.stringify(
        ruta.includes('/tickets')
          ? { tickets: { datos, total: 2, ultimaPagina: 1 } }
          : { notificaciones: [] },
      ),
      { headers: { 'Content-Type': 'application/json' } },
    )
  })
  abrir({ ...VACIO, soporte: SOPORTE } as unknown as ResumenInicio, [], ['soporte.tickets.atender'])
  fireEvent.click(await screen.findByRole('button', { name: 'Tomar TIC-1' }))
  await vi.waitFor(() => expect(pedidos).toEqual(['/api/soporte/tickets/1/tomar']))
  expect(screen.queryByRole('button', { name: 'Tomar TIC-2' })).toBeNull()
})

it('avisa de la firma de correo una vez, y de nuevo solo si cambia', async () => {
  let cambio = '2026-12-01'
  vi.stubGlobal(
    'fetch',
    async (ruta: string) =>
      new Response(
        JSON.stringify(
          ruta.includes('/mia')
            ? {
                disponible: true,
                plantilla: { empresaId: 1, empresa: 'A', actualizadoEn: cambio, fuentes: [] },
                datos: null,
              }
            : {},
        ),
        { headers: { 'Content-Type': 'application/json' } },
      ),
  )
  abrir(VACIO)
  await screen.findByText('Tu firma de correo está lista.')
  fireEvent.click(screen.getByRole('button', { name: 'Ocultar este aviso' }))
  expect(screen.queryByText(/Tu firma de correo/)).toBeNull()
  cleanup()

  cambio = '2026-12-20'
  abrir(VACIO)
  expect(await screen.findByText('Tu firma de correo cambió.')).toBeInTheDocument()
})

it('un técnico ve primero sus tickets; quien reparte, los de todos', async () => {
  const mio = {
    id: 5,
    codigo: 'TIC-5',
    titulo: 'Mi ticket',
    estado: 'nuevo',
    estadoEtiqueta: 'Nuevo',
    categoria: 'Correo',
    icono: null,
    venceResolucionAt: '1969-12-01T10:00:00',
  }
  const enEspera = { ...mio, id: 6, codigo: 'TIC-6', estado: 'esperando_usuario' }
  const r = {
    ...VACIO,
    soporte: { ...SOPORTE, misAsignados: 1, cola: [mio, enEspera] },
  } as unknown as ResumenInicio
  const elegida = async (name: RegExp) =>
    expect(await screen.findByRole('tab', { name })).toHaveAttribute('aria-selected', 'true')
  abrir(r)
  await elegida(/Tus tickets/)
  // El que espera al usuario tiene el plazo en pausa: no se da por vencido
  expect(screen.getByRole('link', { name: /TIC-5/ })).toHaveTextContent('Vencido hace')
  expect(screen.getByRole('link', { name: /TIC-6/ })).toHaveTextContent('Plazo en pausa')
  cleanup()
  abrir(r, [], ['soporte.tickets.repartir'])
  await elegida(/Por atender/)
})

it('avisa lo del inventario que conviene revisar, sin lo que está en cero', async () => {
  abrir({
    ...VACIO,
    estadisticas: { total: 1, activos: 1, estados: [{ estado: 'ASIGNADO', total: 1 }] },
    licencias: { porVencer: 2, vencidas: 1 },
    datosPorRevisar: { cesadosConEquipos: 4, reservasPorRevisar: 0 },
  } as unknown as ResumenInicio)
  expect(
    await screen.findByRole('link', { name: /Personas cesadas con equipos\s*4/ }),
  ).toHaveAttribute('href', '/inventario/calidad-datos?r=cesados')
  expect(
    screen.getByRole('link', { name: /Licencias vencidas o por vencer\s*3/ }),
  ).toBeInTheDocument()
  expect(screen.queryByText('Reservas por revisar')).toBeNull()
})
