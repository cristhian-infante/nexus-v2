import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { fireEvent, render, screen, waitFor, within } from '@testing-library/react'
import { afterEach, beforeEach, expect, it, vi } from 'vitest'
import { Sheet, SheetContent } from '@/components/ui/sheet'
import { abreviaturaPropuesta } from '@/compartido/proveedor'
import { CompletarProveedores } from './completar'
import type { EquipoPendiente } from './compra-de-equipos'
import { FichaDeCompra } from './ficha'
import { FormularioCompra } from './formulario'
import {
  diferenciaConSubtotal,
  garantiaDe,
  itemParaGuardar,
  sumar,
  sumarMeses,
  validarBusquedaCompras,
  type CompraEnLista,
  type DetalleCompra,
  type ItemDetalle,
} from './modelo'

import { PorCompletar } from './por-completar'

let pedidos: { metodo: string; ruta: string; cuerpo: unknown }[]
let respuestas: Record<string, unknown>

beforeEach(() => {
  pedidos = []
  respuestas = {
    '/proveedores': [
      { id: 8, nombre: 'Deltron', abreviatura: 'DEL', logoUrl: null },
      { id: 9, nombre: 'Tech', abreviatura: 'TEC', logoUrl: null },
    ],
    '/empresas': [],
  }
  vi.stubGlobal('fetch', (ruta: string, opciones?: RequestInit) => {
    pedidos.push({
      metodo: opciones?.method ?? 'GET',
      ruta,
      cuerpo: typeof opciones?.body === 'string' ? JSON.parse(opciones.body) : undefined,
    })
    const clave = Object.keys(respuestas).find((r) => ruta.includes(r))
    return Promise.resolve(new Response(JSON.stringify(clave ? respuestas[clave] : { id: 1 })))
  })
})
afterEach(() => vi.unstubAllGlobals())

const compra = (id: number, mas: Partial<CompraEnLista> = {}): CompraEnLista => ({
  id,
  numeroDocumento: `F001-${id}`,
  tipoCompra: 'COMPRA',
  fechaCompra: '2024-03-10',
  proveedor: 'POR COMPLETAR',
  moneda: 'PEN',
  total: 118,
  items: 1,
  documentos: 0,
  sinGarantia: 1,
  equipos: '',
  ...mas,
})

const item = (equipoId: number, mas: Partial<ItemDetalle> = {}): ItemDetalle => ({
  equipoId,
  etiqueta: `OSF-LAP-${equipoId}`,
  equipo: 'Lenovo ThinkPad',
  numeroSerie: `S${equipoId}`,
  empresaId: 1,
  empresa: 'OSF',
  precioCompraSoles: 50,
  precioCompraDolares: null,
  precioAlquilerSoles: null,
  precioAlquilerDolares: null,
  garantiaMeses: null,
  observaciones: null,
  tipoActivo: 'Laptop',
  estado: 'disponible',
  asignadoA: null,
  reclamosGarantia: 0,
  reclamoAbierto: false,
  ...mas,
})

const detalle = (mas: Partial<DetalleCompra> = {}): DetalleCompra => ({
  id: 1,
  numeroDocumento: 'F001-1',
  tipoCompra: 'COMPRA',
  fechaCompra: '2024-01-31',
  proveedor: 'POR COMPLETAR',
  proveedorContacto: null,
  proveedorTelefono: null,
  moneda: 'PEN',
  subtotal: 100,
  igv: 18,
  total: 118,
  condicionesGarantia: null,
  documentos: ['http://storage.osf.pe/compras/FACTURA%201.pdf'],
  items: [item(1), item(2)],
  creadoPor: null,
  creadoEn: null,
  ...mas,
})

function mostrar(contenido: React.ReactNode, permisos: string[] = [], d?: DetalleCompra) {
  const cliente = new QueryClient({
    defaultOptions: { queries: { staleTime: Infinity, retry: false } },
  })
  cliente.setQueryData(['yo'], { id: 1, nombre: 'TI', correo: null, roles: [], permisos })
  if (d) cliente.setQueryData(['compras', 'detalle', d.id], d)
  render(<QueryClientProvider client={cliente}>{contenido}</QueryClientProvider>)
}

const elegirProveedor = async (nombre: string) => {
  fireEvent.click(screen.getByLabelText('Proveedor'))
  fireEvent.click(await screen.findByRole('option', { name: nombre }))
}
const guardados = () => pedidos.filter((p) => p.metodo !== 'GET')

const enPanel = (contenido: React.ReactNode) => (
  <Sheet open>
    <SheetContent>{contenido}</SheetContent>
  </Sheet>
)

it('las cuentas de la compra: centavos exactos, fin de mes y la garantía que vence antes', () => {
  expect(sumar([0.1, 0.2, null])).toBe(0.3)
  expect(sumarMeses('2024-01-31', 1)).toBe('2024-02-29')
  expect(diferenciaConSubtotal(detalle())).toBe(0)
  expect(garantiaDe(detalle(), '2026-01-01')).toBeNull()
  const con = detalle({ items: [item(1, { garantiaMeses: 36 }), item(2, { garantiaMeses: 12 })] })
  expect(garantiaDe(con, '2025-06-01')).toMatchObject({ meses: 12, vencida: true, distintas: true })
  expect(abreviaturaPropuesta('Grupo Deltron S.A.')).toBe('DELTRON')
  expect(abreviaturaPropuesta('FT Leasing S.A.C.')).toBe('LEASING')
  expect(validarBusquedaCompras({ q: 1234, c: '7', t: 'otro' })).toEqual({ q: '1234', c: 7 })
})

it('al cambiar de moneda, el precio pasa a su columna y no queda el anterior', () => {
  const enFormulario = {
    equipoId: 1,
    etiqueta: 'a',
    equipo: null,
    numeroSerie: null,
    empresaId: 1,
    precio: '50',
    garantia: '',
    observaciones: ' ',
    original: { ...item(1), precioAlquilerSoles: 9 },
  }
  expect(itemParaGuardar(enFormulario, 'COMPRA', 'USD', false)).toMatchObject({
    precioCompraSoles: null,
    precioCompraDolares: 50,
    precioAlquilerSoles: null,
    observaciones: null,
  })
  expect(itemParaGuardar(enFormulario, 'COMPRA', 'PEN', true)).toMatchObject({
    precioCompraSoles: 50,
    precioAlquilerSoles: 9,
  })
})

it('se marcan varias compras y el proveedor se escribe una vez', async () => {
  respuestas['/proveedor'] = { actualizadas: 2 }
  mostrar(
    enPanel(
      <CompletarProveedores
        compras={[compra(1), compra(2), compra(3), compra(4, { proveedor: 'Deltron' })]}
        inicial={2}
        alTerminar={vi.fn()}
      />,
    ),
  )
  fireEvent.click(screen.getByRole('button', { name: 'Guardar en 1' }))
  expect(await screen.findByText('Elige el proveedor.')).toBeTruthy()
  expect(guardados()).toHaveLength(0)

  fireEvent.click(screen.getByRole('checkbox', { name: /F001-3/ }))
  await elegirProveedor('Deltron')
  fireEvent.click(screen.getByRole('button', { name: 'Guardar en 2' }))
  await waitFor(() => expect(guardados()).toHaveLength(1))
  expect(guardados()[0]).toMatchObject({
    metodo: 'PATCH',
    ruta: '/api/operaciones/compras/proveedor',
    cuerpo: { compras: [2, 3], proveedor: 'Deltron' },
  })
})

it('una compra nueva propone el IGV, busca sus equipos y pone el precio a todos', async () => {
  respuestas['/empresas'] = [{ id: 1, nombre: 'OSF' }]
  respuestas['/equipos'] = [11, 12].map((id) => ({
    id,
    etiqueta: `OSF-LAP-${id}`,
    descripcion: 'Lenovo ThinkPad',
    numeroSerie: `S${id}`,
    empresaId: 1,
    modeloId: 1,
  }))
  const alTerminar = vi.fn()
  mostrar(enPanel(<FormularioCompra compra={null} alCambiar={vi.fn()} alTerminar={alTerminar} />))
  fireEvent.change(screen.getByLabelText('N.º de documento'), { target: { value: 'F9' } })
  await elegirProveedor('Deltron')
  fireEvent.change(screen.getByLabelText('Agregar equipos'), { target: { value: 'lenovo' } })
  fireEvent.click(await screen.findByRole('button', { name: 'Agregar los 2' }))
  fireEvent.change(screen.getByLabelText('Precio sin IGV'), { target: { value: '1000' } })
  fireEvent.click(screen.getByRole('button', { name: 'Poner a todos' }))
  fireEvent.click(screen.getByRole('button', { name: /Usar lo que suman los equipos/ }))
  expect(screen.getByLabelText('IGV')).toHaveProperty('value', '360')
  fireEvent.click(screen.getByRole('button', { name: 'Registrar compra' }))

  await waitFor(() => expect(alTerminar).toHaveBeenCalledWith(1))
  const envio = pedidos.find((p) => p.metodo === 'POST')!.cuerpo as Record<string, unknown>
  expect(envio).toMatchObject({
    numeroDocumento: 'F9',
    proveedor: 'Deltron',
    subtotal: 2000,
    igv: 360,
    items: [
      { equipoId: 11, precioCompraSoles: 1000, empresaId: 1 },
      { equipoId: 12, precioCompraSoles: 1000, empresaId: 1 },
    ],
  })
})

const OPCIONES = {
  tiposActivo: [
    { id: 1, nombre: 'Laptop', categoria: 'COMPUTO' },
    { id: 2, nombre: 'Smartphone', categoria: 'MOVIL' },
  ],
  fabricantes: [{ id: 1, nombre: 'Lenovo' }],
  modelos: [
    { id: 10, nombre: 'ThinkPad E16', fabricanteId: 1, tipoActivoId: 1 },
    { id: 20, nombre: 'Moto G9', fabricanteId: 1, tipoActivoId: 2 },
  ],
  empresas: [{ id: 1, nombre: 'PLX LOGISTICS', perteneceHolding: true }],
  sedes: [{ id: 5, nombre: 'Surco' }],
  sistemasOperativos: [{ id: 7, nombre: 'Windows 11 Pro' }],
}
const PUEDE_REGISTRAR = ['inventario.equipos.crear', 'inventario.equipos.ver']

function abrirCompra(permisos: string[], d: DetalleCompra | null = null) {
  respuestas = {
    '/compras/equipos': [],
    '/compras/proveedores': [],
    '/compras/empresas': [{ id: 1, nombre: 'PLX LOGISTICS' }],
    '/equipos/opciones': OPCIONES,
    '/facetas': { modelos: {} },
    '/siguiente-etiqueta': { etiqueta: 'PLXCMP0009', aviso: null },
    '/inventario/equipos?': { datos: [], total: 0 },
  }
  mostrar(
    enPanel(<FormularioCompra compra={d} alCambiar={vi.fn()} alTerminar={vi.fn()} />),
    permisos,
  )
}
const buscarEquipo = (codigo: string) =>
  fireEvent.change(screen.getByLabelText('Agregar equipos'), { target: { value: codigo } })

it('una serie sin registrar se registra en la misma compra, y la siguiente sale igual', async () => {
  abrirCompra(PUEDE_REGISTRAR)
  buscarEquipo('PF5NEW01')
  fireEvent.click(await screen.findByRole('button', { name: 'Registrar equipo' }))
  fireEvent.click(await screen.findByRole('button', { name: /ThinkPad E16/ }))
  fireEvent.click(screen.getByRole('button', { name: 'Agregar a la compra' }))
  expect(screen.getByText('Elige la empresa.')).toBeInTheDocument()
  expect(screen.getByText('Elige la sede.')).toBeInTheDocument()
  expect(screen.getByLabelText('MAC WiFi')).toHaveAttribute('aria-invalid', 'true')
  // A medio llenar no se guarda la compra
  fireEvent.click(screen.getByRole('button', { name: 'Registrar compra' }))
  expect(pedidos.some((p) => p.metodo === 'POST')).toBe(false)

  const elegir = async (campo: string, opcion: string) => {
    const lista = screen.getByLabelText(campo)
    lista.focus()
    fireEvent.keyDown(lista, { key: 'Enter' })
    fireEvent.click(await screen.findByRole('option', { name: opcion }))
  }
  await elegir('Empresa dueña', 'PLX LOGISTICS')
  await elegir('Sede', 'Surco')
  fireEvent.change(screen.getByLabelText('Color'), { target: { value: 'Negro' } })
  expect(await screen.findByText('PLXCMP0009')).toBeInTheDocument()
  fireEvent.change(screen.getByLabelText('MAC WiFi'), { target: { value: 'aabbccddee01' } })
  fireEvent.keyDown(screen.getByLabelText('MAC WiFi'), { key: 'Enter' })
  expect(await screen.findByText('Nuevo')).toBeInTheDocument()
  fireEvent.change(screen.getByLabelText('Precio de PF5NEW01'), { target: { value: '100' } })

  buscarEquipo('PF5NEW02')
  fireEvent.click(await screen.findByRole('button', { name: 'Usar' }))
  // La etiqueta sigue a la del primero
  expect(await screen.findByText('PLXCMP0010')).toBeInTheDocument()
  fireEvent.change(screen.getByLabelText('MAC WiFi'), { target: { value: 'aabbccddee02' } })
  fireEvent.click(screen.getByRole('button', { name: 'Agregar a la compra' }))
  expect(await screen.findByLabelText('Precio de PF5NEW02')).toHaveProperty('value', '100')

  fireEvent.click(screen.getByRole('button', { name: 'Registrar compra' }))
  await waitFor(() => expect(pedidos.some((p) => p.metodo === 'POST')).toBe(true))
  expect(pedidos.find((p) => p.metodo === 'POST')!.cuerpo).toMatchObject({
    items: [
      {
        equipoId: null,
        empresaId: 1,
        precioCompraSoles: 100,
        nuevo: {
          tipoActivoId: 1,
          modeloId: 10,
          empresaId: 1,
          sedeId: 5,
          color: 'Negro',
          equipos: [{ numeroSerie: 'PF5NEW01', macWifi: 'AA:BB:CC:DD:EE:01' }],
        },
      },
      { equipoId: null, nuevo: { equipos: [{ numeroSerie: 'PF5NEW02' }] } },
    ],
  })
}, 15_000)

it('un equipo que ya está en otra compra no se ofrece registrar', async () => {
  abrirCompra(PUEDE_REGISTRAR)
  respuestas['/inventario/equipos?'] = {
    datos: [{ etiqueta: 'PLXCMP0001', numeroSerie: 'PF3ABC12' }],
    total: 1,
  }
  buscarEquipo('PF3ABC12')
  expect(await screen.findByText('Es PLXCMP0001: ya está en otra compra.')).toBeInTheDocument()
  expect(screen.queryByRole('button', { name: 'Registrar equipo' })).toBeNull()
})

it('sin permiso de crear equipos no se ofrece registrar', async () => {
  abrirCompra([])
  buscarEquipo('PF5NEW01')
  expect(await screen.findByText(/Ninguno sin compra coincide/)).toBeInTheDocument()
  expect(screen.queryByRole('button', { name: 'Registrar equipo' })).toBeNull()
})

it('una compra sin proveedor se corrige sin obligar a ponerlo', async () => {
  mostrar(enPanel(<FormularioCompra compra={detalle()} alCambiar={vi.fn()} alTerminar={vi.fn()} />))
  expect(screen.getByLabelText('Proveedor')).toHaveTextContent('Elige el proveedor')
  fireEvent.click(screen.getByRole('button', { name: 'Guardar cambios' }))
  await waitFor(() => expect(pedidos.some((p) => p.metodo === 'PUT')).toBe(true))
  expect(pedidos.find((p) => p.metodo === 'PUT')!.cuerpo).toMatchObject({
    proveedor: 'POR COMPLETAR',
    igv: 18,
  })
})

it('una compra migrada solo con su total lo conserva al editarla', async () => {
  const migrada = detalle({ subtotal: 0, igv: 0, total: 100 })
  expect(diferenciaConSubtotal(migrada)).toBe(0)
  mostrar(enPanel(<FormularioCompra compra={migrada} alCambiar={vi.fn()} alTerminar={vi.fn()} />))
  fireEvent.click(screen.getByRole('button', { name: 'Guardar cambios' }))
  await waitFor(() => expect(pedidos.some((p) => p.metodo === 'PUT')).toBe(true))
  expect(pedidos.find((p) => p.metodo === 'PUT')!.cuerpo).toMatchObject({ subtotal: 100, igv: 0 })
})

it('la ficha junta los equipos iguales y pone la garantía a todos', async () => {
  mostrar(
    <FichaDeCompra
      compra={compra(1)}
      alEditar={vi.fn()}
      alCompletar={vi.fn()}
      alEliminar={vi.fn()}
    />,
    ['operaciones.compras.ver-detalles', 'operaciones.compras.editar'],
    detalle(),
  )
  expect(screen.getByText('FACTURA 1.pdf')).toBeTruthy()
  expect(screen.getByText(/cuadran con el subtotal/)).toBeTruthy()
  expect(within(screen.getByLabelText('Equipos')).getByText('× 2')).toBeTruthy()
  fireEvent.change(screen.getByLabelText('Meses de garantía'), { target: { value: '36' } })
  fireEvent.click(screen.getByRole('button', { name: 'Poner a todos' }))
  await waitFor(() =>
    expect(pedidos).toContainEqual({
      metodo: 'PATCH',
      ruta: '/api/operaciones/compras/1/garantia',
      cuerpo: { meses: 36 },
    }),
  )
})

const pendiente = (id: number, mas: Partial<EquipoPendiente> = {}): EquipoPendiente => ({
  id,
  etiqueta: `PLXCMP${id}`,
  numeroSerie: `S${id}`,
  modeloId: 10,
  modelo: 'Lenovo E16',
  tipo: 'Laptop',
  empresaId: 1,
  empresa: 'PLX',
  alquiler: false,
  desde: '2026-12-28T10:00:00',
  registradoPor: 'Ana',
  ...mas,
})

it('los que se registraron juntos se completan en una sola compra; los antiguos van aparte', async () => {
  const cliente = new QueryClient()
  cliente.setQueryData(['yo'], {
    id: 1,
    nombre: 'TI',
    correo: null,
    roles: [],
    permisos: ['operaciones.compras.crear'],
  })
  const alTerminar = vi.fn()
  render(
    <QueryClientProvider client={cliente}>
      <Sheet open>
        <SheetContent>
          <PorCompletar
            equipos={[pendiente(1), pendiente(2), pendiente(3, { desde: null })]}
            alCambiar={() => {}}
            alTerminar={alTerminar}
          />
        </SheetContent>
      </Sheet>
    </QueryClientProvider>,
  )
  expect(screen.getByRole('region', { name: 'Anteriores' })).toHaveTextContent('1 equipo de PLX')
  fireEvent.click(screen.getByRole('button', { name: /2 equipos: Lenovo E16/ }))
  // Uno era de otra factura
  fireEvent.click(screen.getByRole('checkbox', { name: /PLXCMP2/ }))
  fireEvent.change(screen.getByLabelText('N.º de factura u orden'), { target: { value: 'F1' } })
  await elegirProveedor('Tech')
  fireEvent.change(screen.getByLabelText(/Lenovo E16 × 1/), { target: { value: '900' } })
  fireEvent.click(screen.getByRole('button', { name: 'Guardar' }))
  await waitFor(() => expect(alTerminar).toHaveBeenCalledWith(1))
  expect(pedidos.find((p) => p.ruta.includes('/de-equipos'))!.cuerpo).toMatchObject({
    compra: { numeroDocumento: 'F1' },
    equipos: [{ equipoId: 1, precio: 900 }],
  })
})

it('un proveedor que falta se crea ahí mismo, fuera del holding, y queda elegido', async () => {
  mostrar(enPanel(<FormularioCompra compra={null} alCambiar={vi.fn()} alTerminar={vi.fn()} />), [
    'inventario.empresas.crear',
  ])
  fireEvent.click(screen.getByLabelText('Proveedor'))
  fireEvent.change(await screen.findByLabelText('Buscar proveedor'), {
    target: { value: 'Impresiones Lima SAC' },
  })
  fireEvent.click(
    await screen.findByRole('option', { name: 'Crear proveedor «Impresiones Lima SAC»' }),
  )
  expect(screen.getByLabelText('Abreviatura')).toHaveValue('IMPRESIONE')
  // Enter crea el proveedor, no guarda la compra
  fireEvent.keyDown(screen.getByLabelText('Razón social'), { key: 'Enter' })
  await waitFor(() =>
    expect(screen.getByLabelText('Proveedor')).toHaveTextContent('Impresiones Lima SAC'),
  )
  expect(guardados()).toEqual([
    {
      metodo: 'POST',
      ruta: '/api/inventario/empresas',
      cuerpo: {
        razonSocial: 'Impresiones Lima SAC',
        abreviatura: 'IMPRESIONE',
        ruc: null,
        perteneceHolding: false,
      },
    },
  ])
})

it('si otra empresa ya usa la abreviatura propuesta, prueba con la siguiente', async () => {
  const normal = fetch
  vi.stubGlobal('fetch', async (ruta: string, opciones?: RequestInit) => {
    const respuesta = await normal(ruta, opciones)
    return String(opciones?.body).includes('"IMPRESIONE"')
      ? new Response(JSON.stringify({ errors: { abreviatura: ['Ya está en uso.'] } }), {
          status: 422,
        })
      : respuesta
  })
  mostrar(enPanel(<FormularioCompra compra={null} alCambiar={vi.fn()} alTerminar={vi.fn()} />), [
    'inventario.empresas.crear',
  ])
  fireEvent.click(screen.getByLabelText('Proveedor'))
  fireEvent.change(await screen.findByLabelText('Buscar proveedor'), {
    target: { value: 'Impresiones Lima SAC' },
  })
  fireEvent.click(await screen.findByRole('option', { name: /Crear proveedor/ }))
  fireEvent.click(screen.getByRole('button', { name: 'Crear y elegir' }))
  await waitFor(() =>
    expect(screen.getByLabelText('Proveedor')).toHaveTextContent('Impresiones Lima SAC'),
  )
  expect(guardados().map((p) => (p.cuerpo as { abreviatura: string }).abreviatura)).toEqual([
    'IMPRESIONE',
    'IMPRESION2',
  ])
})

it('sin permiso para crear empresas, dice qué pedir', async () => {
  mostrar(enPanel(<FormularioCompra compra={null} alCambiar={vi.fn()} alTerminar={vi.fn()} />))
  fireEvent.click(screen.getByLabelText('Proveedor'))
  fireEvent.change(await screen.findByLabelText('Buscar proveedor'), { target: { value: 'zzz' } })
  expect(await screen.findByText(/Pide que lo agreguen en Empresas/)).toBeInTheDocument()
  expect(screen.queryByRole('option')).toBeNull()
})

it('en un alquiler, el proveedor sale de la empresa del equipo', async () => {
  respuestas['/equipos'] = [
    {
      id: 11,
      etiqueta: 'FT-LAP-11',
      descripcion: 'Lenovo ThinkPad',
      numeroSerie: 'S11',
      empresaId: 9,
      modeloId: 1,
    },
  ]
  mostrar(enPanel(<FormularioCompra compra={null} alCambiar={vi.fn()} alTerminar={vi.fn()} />))
  fireEvent.click(screen.getByRole('radio', { name: 'Alquiler' }))
  fireEvent.change(screen.getByLabelText('Agregar equipos'), { target: { value: 'lenovo' } })
  fireEvent.click(await screen.findByRole('checkbox', { name: /FT-LAP-11/ }))
  await waitFor(() => expect(screen.getByLabelText('Proveedor')).toHaveTextContent('Tech'))
})
