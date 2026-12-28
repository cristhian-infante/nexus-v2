import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { fireEvent, render, screen, waitFor } from '@testing-library/react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { etiquetaMas, leerCodigo, leerDeExcel, nuevoEquipo } from './modelo'
import { PanelDeRegistro } from './registrar-equipos'

const OPCIONES = {
  tiposActivo: [
    { id: 1, nombre: 'Laptop', categoria: 'COMPUTO' },
    { id: 2, nombre: 'Smartphone', categoria: 'MOVIL' },
  ],
  fabricantes: [
    { id: 1, nombre: 'Lenovo' },
    { id: 2, nombre: 'Honor' },
  ],
  modelos: [
    { id: 10, nombre: 'ThinkPad E16', fabricanteId: 1, tipoActivoId: 1 },
    { id: 20, nombre: 'X5C Plus', fabricanteId: 2, tipoActivoId: 2 },
  ],
  empresas: [
    { id: 1, nombre: 'PLX LOGISTICS', perteneceHolding: true },
    { id: 2, nombre: 'FT LEASING', perteneceHolding: false },
  ],
  sedes: [{ id: 5, nombre: 'Surco' }],
  sistemasOperativos: [{ id: 7, nombre: 'Windows 11 Pro' }],
}
const TODO = ['inventario.equipos.crear', 'operaciones.compras.crear', 'operaciones.compras.editar']

let pedidos: { ruta: string; cuerpo: Record<string, unknown> }[]
let respuestas: Record<string, { estado?: number; cuerpo: unknown }>

beforeEach(() => {
  localStorage.clear()
  pedidos = []
  respuestas = {
    '/opciones': { cuerpo: OPCIONES },
    '/facetas': { cuerpo: { modelos: { 20: 9 } } },
    '/siguiente-etiqueta': { cuerpo: { etiqueta: 'PLXCMP0009', aviso: null } },
    '/series-registradas': { cuerpo: { registradas: [] } },
    '/contratos': { cuerpo: [] },
    '/ingreso': { cuerpo: { etiquetas: [['PLXCMP0009']], compraId: 1 } },
  }
  vi.stubGlobal('fetch', (ruta: string, opciones?: RequestInit) => {
    if (opciones?.method === 'POST')
      pedidos.push({ ruta, cuerpo: JSON.parse(String(opciones.body)) })
    const r = respuestas[Object.keys(respuestas).find((k) => ruta.includes(k)) ?? '']
    return Promise.resolve(
      new Response(JSON.stringify(r?.cuerpo ?? []), { status: r?.estado ?? 200 }),
    )
  })
})
afterEach(() => vi.unstubAllGlobals())

function abrir({ empresaId = '1', permisos = TODO, modeloId = '10' } = {}) {
  // Con el paso 1 lleno: las listas desplegables se prueban aparte
  localStorage.setItem(
    'registro-de-equipos.1',
    JSON.stringify({
      paso: 1,
      empresaId,
      sedeId: '5',
      actual: 0,
      grupos: [
        {
          modeloId,
          color: 'Negro',
          dominio: 'osf.pe',
          sistemaOperativoId: '7',
          serieEnEspera: '',
          equipos: [],
          precio: '',
        },
      ],
      compra: {
        contrato: '',
        numero: '',
        fecha: '2026-12-28',
        proveedor: '',
        moneda: 'USD',
        garantia: '12',
        documentos: [],
      },
    }),
  )
  const cliente = new QueryClient({ defaultOptions: { queries: { retry: false } } })
  cliente.setQueryData(['yo'], { id: 1, nombre: 'TI', correo: null, roles: [], permisos })
  return render(
    <QueryClientProvider client={cliente}>
      <PanelDeRegistro abierto alCerrar={() => {}} />
    </QueryClientProvider>,
  )
}

const boton = (name: string | RegExp) => screen.getByRole('button', { name })
const escanear = (codigo: string) => {
  const entrada = screen.getByPlaceholderText('Escanea o escribe, y Enter')
  fireEvent.change(entrada, { target: { value: codigo } })
  fireEvent.keyDown(entrada, { key: 'Enter' })
}
const irACodigos = async () => {
  await screen.findByText('PLXCMP0009', {}, { timeout: 5000 })
  fireEvent.click(boton('Continuar'))
}

describe('leer los códigos', () => {
  it('una MAC no pasa como serie, ni una serie repetida', () => {
    expect(leerCodigo('AA:BB:CC:DD:EE:01', '', 'COMPUTO', [])).toHaveProperty('error')
    expect(leerCodigo('pf1', '', 'COMPUTO', [nuevoEquipo('PF1')])).toHaveProperty('error')
    expect(leerCodigo('S/N', '', 'PERIFERICO', [nuevoEquipo('S/N')])).toHaveProperty('equipo')
  })

  it('en una computadora pide la MAC y le da su formato', () => {
    expect(leerCodigo(' PF1 ', '', 'COMPUTO', [])).toEqual({ espera: 'PF1' })
    expect(leerCodigo('aabbccddee01', 'PF1', 'COMPUTO', [])).toEqual({
      equipo: { serie: 'PF1', macWifi: 'AA:BB:CC:DD:EE:01', macEthernet: '', imei2: '' },
    })
  })

  it('en un celular el IMEI tiene 15 números y el segundo es otro', () => {
    expect(leerCodigo('123', '', 'MOVIL', [])).toHaveProperty('error')
    const imei = '356789012345678'
    expect(leerCodigo(imei, '', 'MOVIL', [])).toEqual({ espera: imei })
    expect(leerCodigo(imei, imei, 'MOVIL', [])).toHaveProperty('error')
  })

  it('de Excel agrega las filas buenas y explica las demás', () => {
    const { equipos, problemas } = leerDeExcel(
      'N° de serie\tMAC WiFi\tMAC Ethernet\nPF1\tAABBCCDDEE01\tAABBCCDDEE02\nPF2\nPF1\tAABBCCDDEE03',
      'COMPUTO',
      [],
    )
    expect(equipos.map((e) => e.serie)).toEqual(['PF1'])
    expect(equipos[0].macEthernet).toBe('AA:BB:CC:DD:EE:02')
    expect(problemas).toEqual([
      'Fila 3 (PF2): Falta la MAC WiFi.',
      'Fila 4 (PF1): Ese código ya está en la lista.',
    ])
  })

  it('cuenta las etiquetas siguientes sin perder los ceros', () => {
    expect(etiquetaMas('PLXCMP0099', 2)).toBe('PLXCMP0101')
  })
})

describe('registrar equipos', () => {
  it('registra el equipo con su compra', async () => {
    abrir()
    await irACodigos()
    escanear('PF1')
    escanear('AABBCCDDEE01')
    fireEvent.click(boton('Continuar'))

    fireEvent.click(await screen.findByRole('button', { name: 'Registrar 1 equipo' }))
    expect(screen.getByText('Escribe el número de la factura u orden.')).toBeInTheDocument()
    expect(screen.getByText('Escribe el precio.')).toBeInTheDocument()

    fireEvent.change(screen.getByLabelText('N.º de factura u orden'), { target: { value: 'F1' } })
    fireEvent.change(screen.getByLabelText('Proveedor'), { target: { value: 'Tech' } })
    fireEvent.change(screen.getByLabelText(/ThinkPad E16/), { target: { value: '1000' } })
    fireEvent.click(boton('Registrar 1 equipo'))

    expect(await screen.findByText('Equipo registrado')).toBeInTheDocument()
    expect(pedidos.at(-1)!.cuerpo).toMatchObject({
      precios: [1000],
      compra: { numeroDocumento: 'F1', proveedor: 'Tech', moneda: 'USD', garantiaMeses: 12 },
      grupos: [
        {
          tipoActivoId: 1,
          fabricanteId: 1,
          modeloId: 10,
          empresaId: 1,
          equipos: [{ numeroSerie: 'PF1', macWifi: 'AA:BB:CC:DD:EE:01' }],
        },
      ],
    })
    expect(localStorage.getItem('registro-de-equipos.1')).toBeNull()
  })

  it('una empresa externa es alquiler y propone su contrato', async () => {
    respuestas['/contratos'] = {
      cuerpo: [{ id: 33, numeroDocumento: 'ALQ-FT', moneda: 'USD', equipos: 134 }],
    }
    abrir({ empresaId: '2' })
    await irACodigos()
    escanear('PF1')
    escanear('AABBCCDDEE01')
    fireEvent.click(boton('Continuar'))

    expect(await screen.findByLabelText('Contrato')).toHaveTextContent('ALQ-FT, con 134 equipos')
    expect(screen.queryByLabelText('Proveedor')).toBeNull()
    fireEvent.change(screen.getByLabelText(/ThinkPad E16/), { target: { value: '25,50' } })
    fireEvent.click(boton('Registrar 1 equipo'))
    await screen.findByText('Equipo registrado')
    expect(pedidos.at(-1)!.cuerpo).toMatchObject({ precios: [25.5], compra: { compraId: 33 } })
  })

  it('"Completar después" registra sin compra', async () => {
    abrir()
    await irACodigos()
    escanear('PF1')
    escanear('AABBCCDDEE01')
    fireEvent.click(boton('Continuar'))
    fireEvent.click(await screen.findByRole('button', { name: 'Completar después' }))
    expect(await screen.findByText(/Falta la compra/)).toBeInTheDocument()
    expect(pedidos.at(-1)!.cuerpo.compra).toBeNull()
  })

  it('sin permiso de compras termina en el paso 2 y queda pendiente', async () => {
    abrir({ permisos: ['inventario.equipos.crear'] })
    await irACodigos()
    expect(screen.getByText(/Paso 2 de 2/)).toBeInTheDocument()
    escanear('PF1')
    escanear('AABBCCDDEE01')
    fireEvent.click(boton('Registrar 1 equipo'))
    expect(await screen.findByText(/Quien lleva las compras/)).toBeInTheDocument()
  })

  it('suma otro modelo y numera después de los anteriores', async () => {
    abrir()
    await irACodigos()
    escanear('PF1')
    escanear('AABBCCDDEE01')
    fireEvent.click(boton('Agregar otro modelo'))
    fireEvent.click(await screen.findByRole('button', { name: /ThinkPad E16/ }))
    expect(await screen.findByText('PLXCMP0010')).toBeInTheDocument()
  })

  it('una serie ya registrada se marca en su fila y no avanza', async () => {
    respuestas['/series-registradas'] = { cuerpo: { registradas: ['PF1'] } }
    abrir()
    await irACodigos()
    escanear('PF1')
    escanear('AABBCCDDEE01')
    fireEvent.click(boton('Continuar'))
    expect(await screen.findByText('Ya está registrado en otro equipo.')).toBeInTheDocument()
    expect(screen.getByText(/Paso 2 de 3/)).toBeInTheDocument()
  })

  it('el error del servidor lleva a la fila que hay que corregir', async () => {
    respuestas['/ingreso'] = {
      estado: 422,
      cuerpo: {
        message: 'Esta MAC ya está registrada en X.',
        errors: { 'grupos.0.equipos.0.macWifi': ['Esta MAC ya está registrada en X.'] },
      },
    }
    abrir()
    await irACodigos()
    escanear('PF1')
    escanear('AABBCCDDEE01')
    fireEvent.click(boton('Continuar'))
    fireEvent.click(await screen.findByRole('button', { name: 'Completar después' }))
    expect(await screen.findByText('Esta MAC ya está registrada en X.')).toBeInTheDocument()
    expect(boton('Quitar PF1')).toBeInTheDocument()
  })

  it('al volver a abrir sigue donde quedó, y se puede empezar de cero', async () => {
    const { unmount } = abrir()
    await irACodigos()
    escanear('PF1')
    await waitFor(() => expect(localStorage.getItem('registro-de-equipos.1')).toContain('PF1'))
    unmount()
    expect(localStorage.getItem('registro-de-equipos.1')).toContain('"serieEnEspera":"PF1"')
  })

  it('"Empezar de cero" vuelve a pedir el modelo', async () => {
    abrir()
    fireEvent.click(await screen.findByRole('button', { name: 'Empezar de cero' }))
    expect(await screen.findByLabelText('Modelo')).toBeInTheDocument()
    expect(localStorage.getItem('registro-de-equipos.1')).toBeNull()
  })
})
