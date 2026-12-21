import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { fireEvent, render, screen, waitFor, within } from '@testing-library/react'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { DetalleDeSolicitud } from './detalle-solicitud'
import type { DetalleSolicitud } from './modelo'

const NADA = {
  aprobar: false,
  cancelar: false,
  atender: false,
  completar: false,
  redirigir: false,
  reabrir: false,
  asignar: false,
}

const solicitud = (cambios: Partial<DetalleSolicitud> = {}): DetalleSolicitud => ({
  id: 31,
  codigo: 'SOL-00031',
  personaNombre: 'María Quispe',
  solicitante: 'Ana Ruiz',
  area: 'Logística',
  estado: 'pend_jefe',
  estadoEtiqueta: 'Pendiente del jefe',
  resumen: 'Correo; SIGA (1 módulo)',
  aprobadorActual: 'Jorge Jefe',
  filtro: 'Fiorella Filtro',
  jefe: 'Jorge Jefe',
  gerente: 'Gina Gerente',
  tecnico: null,
  creadaEn: '2026-12-20T09:00:00',
  esperaDesde: '2026-12-20T10:00:00',
  minutosEspera: 130,
  paraQuien: 'ingreso_nuevo',
  paraQuienEtiqueta: 'Para un ingreso nuevo',
  fechaIngreso: '2027-01-04',
  documento: '45678912',
  cargo: 'Asistente de almacén',
  empresa: 'OSF',
  sede: 'Lima',
  supervisor: null,
  contacto: null,
  solicitanteCorreo: null,
  aprobadaFiltroEn: '2026-12-20T10:00:00',
  aprobadaJefeEn: null,
  aprobadaGerenteEn: null,
  autoaprobada: false,
  rechazadaPor: null,
  motivoRechazo: null,
  enAtencionEn: null,
  completadaEn: null,
  notasAtencion: null,
  bloques: {
    correo: { tipo: 'Personal', licencias: [], detalle: null },
    siga: {
      empresas: ['OSF'],
      accesos: [{ modulo: 'Logística', permiso: 'Lectura' }],
      detalle: null,
    },
    sap: null,
    ia: null,
    equipo: null,
  },
  pideEquipos: false,
  historial: [],
  puede: NADA,
  tecnicos: [],
  areasParaRedirigir: [],
  personaId: null,
  tareas: [],
  ...cambios,
})

const json = (cuerpo: unknown) =>
  Promise.resolve(
    new Response(JSON.stringify(cuerpo), { headers: { 'Content-Type': 'application/json' } }),
  )

/** Abre el panel; las acciones solo quedan registradas (no se envía nada: aprobar o recordar avisan) */
function abrir(d: DetalleSolicitud, permisos: string[] = []) {
  const pedidos: { url: string; cuerpo: unknown }[] = []
  vi.stubGlobal('fetch', (url: string, opciones: RequestInit = {}) => {
    if ((opciones.method ?? 'GET') !== 'GET') {
      pedidos.push({ url, cuerpo: JSON.parse(String(opciones.body)) })
    }
    if (url.includes('/api/yo')) {
      return json({ id: 7, nombre: 'Juan Pérez', correo: null, roles: [], permisos })
    }
    return json(d)
  })
  render(
    <QueryClientProvider client={new QueryClient()}>
      <DetalleDeSolicitud id={31} />
    </QueryClientProvider>,
  )
  return pedidos
}

afterEach(() => vi.unstubAllGlobals())

describe('una solicitud abierta al lado de la bandeja', () => {
  it('muestra lo pedido y en qué paso de la aprobación va', async () => {
    abrir(solicitud())

    expect(await screen.findByText('Ingreso de María Quispe')).toBeInTheDocument()
    expect(screen.getByText('SIGA: Logística')).toBeInTheDocument()
    const aprobacion = within(screen.getByRole('region', { name: 'Aprobación' }))
    expect(aprobacion.getByText('Fiorella Filtro')).toBeInTheDocument()
    expect(aprobacion.getByText('Le toca · espera hace 2 h')).toBeInTheDocument()
    expect(aprobacion.getByText('Después')).toBeInTheDocument()
  })

  it('quien aprueba la aprueba o la rechaza con su motivo', async () => {
    const pedidos = abrir(solicitud({ puede: { ...NADA, aprobar: true } }))

    fireEvent.click(await screen.findByRole('button', { name: 'Rechazar…' }))
    fireEvent.click(screen.getByRole('button', { name: 'Rechazar' }))
    expect(screen.getByText('Escribe el motivo.')).toBeInTheDocument()
    fireEvent.change(screen.getByLabelText('Motivo'), { target: { value: 'No es de mi área' } })
    fireEvent.click(screen.getByRole('button', { name: 'Rechazar' }))
    await waitFor(() =>
      expect(pedidos).toEqual([
        {
          url: expect.stringContaining('/api/soporte/solicitudes/31/rechazar'),
          cuerpo: { motivo: 'No es de mi área' },
        },
      ]),
    )

    fireEvent.click(screen.getByRole('button', { name: 'Aprobar' }))
    await waitFor(() => expect(pedidos[1]?.url).toContain('/api/soporte/solicitudes/31/aprobar'))
  })

  it('quien la pidió ve con quién está y le puede recordar', async () => {
    const pedidos = abrir(solicitud({ puede: { ...NADA, cancelar: true } }))

    expect(
      await screen.findByText('Está con Jorge Jefe desde hace 2 h. Te avisamos en cada paso.'),
    ).toBeInTheDocument()
    fireEvent.click(screen.getByRole('button', { name: 'Recordar' }))
    await waitFor(() => expect(pedidos[0]?.url).toContain('/api/soporte/solicitudes/31/recordar'))
  })

  it('TI marca sus tareas y completa; las de equipos se hacen eligiendo el equipo', async () => {
    const tarea = {
      bloque: 'correo' as const,
      hecha: false,
      hechaPor: null,
      hechaEn: null,
      item: null,
      conEquipo: false,
      tipoActivoId: null,
      tipoEquipo: null,
      asignacionId: null,
      equipo: null,
      equipoDescripcion: null,
      actaId: null,
      actaCodigo: null,
      actaEstado: null,
      entregada: false,
      porLlegarFecha: null,
      porLlegarNota: null,
    }
    const pedidos = abrir(
      solicitud({
        estado: 'en_atencion',
        tecnico: 'Juan Pérez',
        aprobadaJefeEn: '2026-12-20T11:00:00',
        aprobadaGerenteEn: '2026-12-20T12:00:00',
        puede: { ...NADA, atender: true, completar: true },
        tareas: [
          { ...tarea, id: 1, titulo: 'Crear el correo' },
          {
            ...tarea,
            id: 2,
            bloque: 'equipo',
            titulo: 'Entregar Laptop',
            conEquipo: true,
            tipoEquipo: 'Laptop',
          },
        ],
      }),
      ['soporte.solicitudes.ver-todas'],
    )

    expect(await screen.findByText('0 de 2')).toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'Elegir equipo' })).toBeInTheDocument()
    fireEvent.click(screen.getByRole('checkbox', { name: 'Crear el correo: pendiente' }))
    await waitFor(() =>
      expect(pedidos[0]).toEqual({
        url: expect.stringContaining('/api/soporte/solicitudes/31/tareas/1'),
        cuerpo: { hecha: true },
      }),
    )

    fireEvent.click(screen.getByRole('button', { name: 'Completar (faltan 2)' }))
    expect(screen.getByText('Faltan: Crear el correo, Entregar Laptop.')).toBeInTheDocument()
  })
})
