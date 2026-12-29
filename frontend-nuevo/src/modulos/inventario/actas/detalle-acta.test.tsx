import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { fireEvent, render, screen, waitFor } from '@testing-library/react'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { DetalleDeActa } from './detalle-acta'
import type { DetalleActa, InformeDelActa } from './modelo'

const acta = (cambios: Partial<DetalleActa> = {}): DetalleActa => ({
  id: 41,
  codigo: 'ENT-2026-0041',
  tipo: 'ENTREGA',
  estado: 'PENDIENTE',
  version: 1,
  asignacionId: 9,
  snapshot: {
    equipo: { etiqueta: 'OSFCMP0158', fabricante: 'HP', modelo: 'ENVY x360' },
    persona: { nombres: 'María', apellidos: 'Quispe Rojas' },
  },
  checklist: { office: true, vpn: true, antivirus: false },
  observacionesAdmin: null,
  observacionesUsuario: null,
  motivoRechazo: null,
  fechaRechazo: null,
  rechazadoPor: null,
  fechaAprobacion: null,
  aprobadoPor: null,
  motivoDevolucion: null,
  estadoFisico: null,
  accesorios: ['Cargador'],
  precioVenta: null,
  monedaVenta: null,
  creadaEn: '2026-12-18T10:00:00',
  creadaPor: 'Cristhian Infante',
  entregadoPor: null,
  recibidoPor: null,
  firmas: [],
  evidencias: [],
  anterior: null,
  posteriores: [],
  esBeneficiario: false,
  firmadaEnPapel: false,
  motivoAnulacion: null,
  fechaAnulacion: null,
  anuladoPor: null,
  ...cambios,
})

const ENTREGA = {
  fechaAsignacion: '2026-12-18T10:00:25',
  fechaDevolucionEstimada: null,
  tipoAsignacion: 'ASIGNACION_DIRECTA',
  precioReposicion: 3200,
  monedaReposicion: 'PEN',
  condicionEquipo: 'USADO',
  accesorios: 'Cargador',
  nombrePc: 'PC-MARIA',
  nombreUsuarioPc: 'mquispe',
  esComputo: true,
}

const json = (cuerpo: unknown) =>
  Promise.resolve(
    new Response(JSON.stringify(cuerpo), { headers: { 'Content-Type': 'application/json' } }),
  )

/** Abre el acta; las acciones solo quedan registradas (no se envía nada: recordar avisa por correo y Teams) */
function abrir(a: DetalleActa, permisos: string[] = [], informe?: InformeDelActa) {
  const pedidos: { url: string; cuerpo: unknown }[] = []
  vi.stubGlobal('fetch', (url: string, opciones: RequestInit = {}) => {
    if ((opciones.method ?? 'GET') !== 'GET') {
      pedidos.push({ url, cuerpo: opciones.body ? JSON.parse(String(opciones.body)) : null })
      if (url.endsWith('/recordar-firma')) return json({ via: 'USUARIO' })
    }
    if (url.includes('/api/yo')) {
      return json({ id: 7, nombre: 'Juan Pérez', correo: null, roles: [], permisos })
    }
    if (url.endsWith('/informe-tecnico')) return json(informe ?? null)
    if (url.endsWith('/datos-entrega')) return json(ENTREGA)
    if (url.endsWith('/terminos')) {
      return json([{ titulo: 'Compromisos', parrafos: ['Cuidar el equipo.'] }])
    }
    return json(a)
  })
  render(
    <QueryClientProvider client={new QueryClient()}>
      <DetalleDeActa id={41} />
    </QueryClientProvider>,
  )
  return pedidos
}

afterEach(() => vi.unstubAllGlobals())

describe('la persona y su acta', () => {
  it('firma en dos pasos: primero acepta los términos, luego dibuja su firma', async () => {
    const pedidos = abrir(acta({ esBeneficiario: true }))

    fireEvent.click(await screen.findByRole('button', { name: 'Revisar y firmar' }))
    expect(screen.getByText('OSFCMP0158 · HP ENVY x360')).toBeInTheDocument()
    fireEvent.click(screen.getByRole('button', { name: 'Siguiente' }))
    expect(screen.getByText('Marca que aceptas los términos para seguir.')).toBeInTheDocument()

    fireEvent.click(screen.getByLabelText('Leí y acepto los términos del acta'))
    fireEvent.click(screen.getByRole('button', { name: 'Siguiente' }))
    expect(screen.getByLabelText('Recuadro para dibujar tu firma')).toBeInTheDocument()
    // Sin firma no se envía
    fireEvent.click(screen.getByRole('button', { name: 'Firmar acta' }))
    expect(screen.getByText('Dibuja tu firma completa en el recuadro.')).toBeInTheDocument()
    expect(pedidos).toEqual([])
  })

  it('si no es lo que recibió, lo rechaza con su motivo', async () => {
    const pedidos = abrir(acta({ esBeneficiario: true }))

    fireEvent.click(await screen.findByRole('button', { name: 'No es lo que recibí…' }))
    fireEvent.change(screen.getByLabelText('Motivo'), { target: { value: 'Corto' } })
    fireEvent.click(screen.getByRole('button', { name: 'Enviar a TI' }))
    expect(screen.getByText('El motivo debe tener al menos 10 caracteres.')).toBeInTheDocument()

    fireEvent.change(screen.getByLabelText('Motivo'), {
      target: { value: 'El cargador no venía en la caja' },
    })
    fireEvent.click(screen.getByRole('button', { name: 'Enviar a TI' }))
    await waitFor(() =>
      expect(pedidos).toEqual([
        {
          url: expect.stringContaining('/api/inventario/actas/41/rechazar'),
          cuerpo: { motivo: 'El cargador no venía en la caja' },
        },
      ]),
    )
  })

  it('en una devolución por avería, no firma hasta que esté el informe técnico', async () => {
    abrir(acta({ tipo: 'DEVOLUCION', esBeneficiario: true }), [], {
      informe: null,
      esUsuario: true,
      falta: true,
      sinInforme: false,
    })

    expect(await screen.findByText(/TI aún está preparando el informe técnico/)).toBeInTheDocument()
    await waitFor(() =>
      expect(screen.getByRole('button', { name: 'Revisar y firmar' })).toBeDisabled(),
    )
  })
})

describe('TI y el acta', () => {
  it('recuerda la firma a la persona', async () => {
    const pedidos = abrir(acta(), ['inventario.actas.regenerar'])

    fireEvent.click(await screen.findByRole('button', { name: 'Recordar' }))
    await waitFor(() =>
      expect(pedidos).toEqual([
        { url: expect.stringContaining('/api/inventario/actas/41/recordar-firma'), cuerpo: {} },
      ]),
    )
  })

  it('el acta en papel por revisar se aprueba o se pide firmar de nuevo', async () => {
    const pedidos = abrir(acta({ estado: 'EN_REVISION' }), ['inventario.actas.regenerar'])

    expect(await screen.findByText(/La persona subió el acta firmada en papel/)).toBeInTheDocument()
    fireEvent.click(screen.getByRole('button', { name: 'Aprobar' }))
    await waitFor(() =>
      expect(pedidos).toEqual([
        {
          url: expect.stringContaining('/api/inventario/actas/41/revision-papel'),
          cuerpo: { aceptar: true },
        },
      ]),
    )
  })

  it('antes de la firma se corrigen todos los datos de la entrega, no solo lo configurado', async () => {
    const pedidos = abrir(acta(), ['inventario.actas.regenerar'])

    const mas = await screen.findByRole('button', { name: 'Más acciones del acta' })
    fireEvent.pointerDown(mas, { button: 0, ctrlKey: false })
    fireEvent.click(await screen.findByRole('menuitem', { name: 'Editar el acta' }))
    const precio = await screen.findByLabelText('Precio si se pierde (opcional)')
    expect(precio).toHaveValue(3200)

    // Vacío no lo borraría en el servidor: se dice, y no se envía
    fireEvent.change(precio, { target: { value: '' } })
    fireEvent.click(screen.getByRole('button', { name: 'Guardar' }))
    expect(
      await screen.findByText('El precio se puede cambiar, pero no dejar vacío.'),
    ).toBeInTheDocument()
    expect(pedidos).toEqual([])

    fireEvent.change(precio, { target: { value: '3500.5' } })
    fireEvent.change(screen.getByLabelText('Accesorios'), {
      target: { value: 'Cargador, mochila' },
    })
    fireEvent.change(screen.getByLabelText('Nombre de la PC'), { target: { value: 'PC-02' } })
    fireEvent.click(screen.getByRole('radio', { name: 'Nuevo' }))
    fireEvent.click(screen.getByRole('button', { name: 'Guardar' }))

    await waitFor(() => expect(pedidos).toHaveLength(1))
    expect(pedidos[0].url).toMatch(/\/actas\/41$/)
    expect(pedidos[0].cuerpo).toEqual({
      checklist: { office: true, vpn: true, antivirus: false },
      observacionesAdmin: '',
      tipoAsignacion: 'ASIGNACION_DIRECTA',
      precioReposicion: 3500.5,
      monedaReposicion: 'PEN',
      fechaAsignacion: null,
      fechaDevolucionEstimada: null,
      condicionEquipo: 'NUEVO',
      accesoriosEntregados: 'Cargador, mochila',
      nombrePc: 'PC-02',
      nombreUsuarioPc: 'mquispe',
    })
  })

  it('sin permiso para gestionar actas, no ofrece recordar ni corregir', async () => {
    abrir(acta())

    expect(await screen.findByText('ENT-2026-0041')).toBeInTheDocument()
    expect(screen.queryByRole('button', { name: 'Recordar' })).not.toBeInTheDocument()
    expect(screen.queryByRole('button', { name: 'Más acciones del acta' })).not.toBeInTheDocument()
  })
})
