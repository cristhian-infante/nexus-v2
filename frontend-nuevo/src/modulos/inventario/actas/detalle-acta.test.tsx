import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { ComprobarEquipo } from './comprobar-equipo'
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
  causaAveria: null,
  resultadoAveria: null,
  costoReparacion: null,
  monedaReparacion: null,
  precioFirmado: null,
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
function abrir(a: DetalleActa, permisos: string[] = [], informe?: InformeDelActa, conGuia = false) {
  const pedidos: { url: string; cuerpo: unknown }[] = []
  vi.stubGlobal('fetch', (url: string, opciones: RequestInit = {}) => {
    if ((opciones.method ?? 'GET') !== 'GET') {
      pedidos.push({
        url,
        cuerpo: typeof opciones.body === 'string' ? JSON.parse(opciones.body) : opciones.body,
      })
      if (url.endsWith('/recordar-firma')) return json({ via: 'USUARIO' })
    }
    if (url.includes('/api/yo')) {
      return json({ id: 7, nombre: 'Juan Pérez', correo: null, roles: [], permisos })
    }
    if (url.endsWith('/asignaciones/9/informe-tecnico')) {
      return json({ cabecera: { caracteristicas: null }, informe: null })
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
      <DetalleDeActa id={41} conGuia={conGuia} />
    </QueryClientProvider>,
  )
  return pedidos
}

afterEach(() => vi.unstubAllGlobals())

describe('la persona y su acta', () => {
  it('firma en dos pasos: primero comprueba el equipo y acepta los términos, luego dibuja su firma', async () => {
    const pedidos = abrir(acta({ esBeneficiario: true }))

    fireEvent.click(await screen.findByRole('button', { name: 'Revisar y firmar' }))
    expect(within(screen.getByRole('dialog')).getByText('HP ENVY x360')).toBeInTheDocument()
    fireEvent.click(screen.getByRole('button', { name: 'Coincide, firmar' }))
    expect(screen.getByText('Marca que aceptas los términos para seguir.')).toBeInTheDocument()

    fireEvent.click(screen.getByLabelText('Leí y acepto los términos del acta'))
    fireEvent.click(screen.getByRole('button', { name: 'Coincide, firmar' }))
    expect(screen.getByLabelText('Recuadro para dibujar tu firma')).toBeInTheDocument()
    // Sin firma no se envía
    fireEvent.click(screen.getByRole('button', { name: 'Firmar acta' }))
    expect(screen.getByText('Dibuja tu firma completa en el recuadro.')).toBeInTheDocument()
    expect(pedidos).toEqual([])
  })

  it('desde el correo abre la guía con su número, y si no coincide la rechaza', async () => {
    const equipo = {
      etiqueta: 'OSFTLF0001',
      tipo: 'Smartphone',
      fabricante: 'Samsung',
      modelo: 'Galaxy A55',
    }
    abrir(
      acta({
        esBeneficiario: true,
        snapshot: { equipo: { ...equipo, numero_serie: '350000000000001' } },
      }),
      undefined,
      undefined,
      true,
    )

    const ventana = within(await screen.findByRole('dialog'))
    expect(ventana.getByText('IMEI', { selector: 'span' })).toBeInTheDocument()
    expect(ventana.getByText(/marca \*#06#/)).toBeVisible()
    fireEvent.click(ventana.getByRole('button', { name: 'No coincide' }))
    expect(screen.getByLabelText('Motivo')).toBeInTheDocument()
  })

  it('sin número de serie dice qué revisar, y a TI no se le abre la firma', async () => {
    const { rerender } = render(<ComprobarEquipo acta={acta()} abierta />)
    expect(screen.getByText(/TI no registró su número de serie/)).toHaveTextContent(
      'pregúntale a Cristhian Infante',
    )
    // Un celular con otro número: marcar *#06# mostraría uno distinto
    rerender(
      <ComprobarEquipo
        acta={acta({ snapshot: { equipo: { tipo: 'Smartphone', numero_serie: 'R58N12ABCDE' } } })}
        abierta
      />,
    )
    expect(screen.queryByText(/\*#06#/)).toBeNull()
    cleanup()

    abrir(acta(), undefined, undefined, true)
    await screen.findByText('ENT-2026-0041')
    expect(screen.queryByRole('dialog')).toBeNull()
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

const AVERIA: Partial<DetalleActa> = {
  tipo: 'DEVOLUCION',
  motivoDevolucion: 'AVERIA',
  causaAveria: 'ERROR_USUARIO',
  resultadoAveria: 'REPARAR',
  costoReparacion: 350,
  monedaReparacion: 'PEN',
  precioFirmado: { monto: 4500, moneda: 'PEN', acta: 'ENT-2026-0012' },
}
const INFORME: InformeDelActa = { informe: null, esUsuario: false, falta: true, sinInforme: false }
const GESTIONA = [
  'inventario.actas.regenerar',
  'inventario.asignaciones.devolver',
  'inventario.asignaciones.ver',
]

async function editarActa() {
  const mas = await screen.findByRole('button', { name: 'Más acciones del acta' })
  await screen.findByRole('region', { name: 'Informe técnico' })
  fireEvent.pointerDown(mas, { button: 0, ctrlKey: false })
  fireEvent.click(await screen.findByRole('menuitem', { name: 'Editar el acta' }))
}

describe('la devolución por avería', () => {
  it('antes de firmar, la persona ve la causa, cuánto paga y el precio que firmó', async () => {
    abrir(acta({ ...AVERIA, esBeneficiario: true }), [], { ...INFORME, falta: false })

    fireEvent.click(await screen.findByRole('button', { name: 'Revisar y firmar' }))
    const firmar = within(screen.getByRole('dialog'))
    expect(firmar.getByText('Motivo: Avería (daño del usuario)')).toBeInTheDocument()
    expect(firmar.getByText('Pagas por la reparación')).toBeInTheDocument()
    expect(firmar.getByText(/350/)).toBeInTheDocument()
    expect(firmar.getByText('ENT-2026-0012')).toBeInTheDocument()
  })

  it('sin el monto no se firma; TI lo pone desde ahí mismo', async () => {
    const porCotizar = { ...AVERIA, resultadoAveria: 'POR_COTIZAR', costoReparacion: null } as const
    abrir(acta({ ...porCotizar, esBeneficiario: true }), [], { ...INFORME, falta: false })

    expect(await screen.findByRole('button', { name: 'Revisar y firmar' })).toBeDisabled()
    expect(screen.getByText('Por confirmar')).toBeInTheDocument()
    cleanup()

    const pedidos = abrir(acta(porCotizar), GESTIONA, {
      ...INFORME,
      falta: false,
      sinInforme: true,
    })
    await screen.findByRole('region', { name: 'Informe técnico' })
    fireEvent.click(screen.getByRole('button', { name: 'Poner el monto' }))
    // Sin arreglo propone el precio que firmó; al repararlo, el monto lo escribe TI
    fireEvent.click(await screen.findByRole('radio', { name: /No tiene arreglo/ }))
    expect(screen.getByLabelText('Monto a pagar por el equipo')).toHaveValue(4500)
    fireEvent.click(screen.getByRole('radio', { name: /Se repara/ }))
    const costo = screen.getByLabelText('Costo de la reparación')
    expect(costo).toHaveValue(null)
    fireEvent.click(screen.getByRole('button', { name: 'Guardar' }))
    expect(screen.getByText('Escribe lo que cobra el taller.')).toBeInTheDocument()

    fireEvent.change(costo, { target: { value: '5000' } })
    expect(screen.getByText(/cuesta más que el precio que firmó/)).toBeInTheDocument()
    fireEvent.change(costo, { target: { value: '280' } })
    fireEvent.click(screen.getByRole('button', { name: 'Guardar' }))
    await waitFor(() => expect(pedidos).toHaveLength(1))
    expect(pedidos[0].cuerpo).toMatchObject({
      causaAveria: 'ERROR_USUARIO',
      resultadoAveria: 'REPARAR',
      costoReparacion: 280,
      monedaReparacion: 'PEN',
    })
  })

  it('al editar el acta, el informe técnico se completa ahí mismo', async () => {
    const pedidos = abrir(acta({ ...AVERIA }), GESTIONA, INFORME)
    await editarActa()

    fireEvent.click(await screen.findByRole('radio', { name: /Falla del equipo/ }))
    const diagnostico = await screen.findByLabelText('Problema y diagnóstico')
    fireEvent.click(screen.getByRole('button', { name: 'Guardar' }))
    expect(screen.getByText('Describe el problema y el diagnóstico.')).toBeInTheDocument()
    expect(pedidos).toEqual([])

    fireEvent.change(diagnostico, { target: { value: 'No enciende: falla de la placa.' } })
    fireEvent.click(screen.getByRole('button', { name: 'Guardar' }))
    await waitFor(() => expect(pedidos).toHaveLength(2))
    expect(pedidos[0].cuerpo).toMatchObject({
      motivoDevolucion: 'AVERIA',
      causaAveria: 'FALLA_EQUIPO',
      costoReparacion: null,
    })
    expect(pedidos[1].url).toMatch(/\/asignaciones\/9\/informe-tecnico$/)
    expect(pedidos[1].cuerpo).toBeInstanceOf(FormData)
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
