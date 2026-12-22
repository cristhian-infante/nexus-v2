import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { fireEvent, render, screen, waitFor } from '@testing-library/react'
import { afterEach, beforeEach, expect, it, vi } from 'vitest'
import { Sheet, SheetContent } from '@/components/ui/sheet'
import { CalendarioDelEquipo } from './calendario'
import { DetalleDeVacaciones } from './detalle'
import {
  barrasDelMes,
  crucesCon,
  diasDelPeriodo,
  isoLocal,
  rangoCorto,
  validarBusquedaVacaciones,
  type CalendarioDelEquipo as Calendario,
  type DetalleVacacion,
} from './modelo'
import { SolicitarVacaciones } from './solicitar'

const EQUIPO: Calendario = {
  personas: [
    { userId: 1, nombre: 'Ana Ríos', diasDelAnio: 10, soyYo: true },
    { userId: 2, nombre: 'Luis Paz', diasDelAnio: 5, soyYo: false },
    { userId: 3, nombre: 'Eva Sol', diasDelAnio: 0, soyYo: false },
  ],
  vacaciones: [
    {
      id: 1,
      userId: 1,
      fechaInicio: '2027-01-04',
      fechaFin: '2027-01-08',
      dias: 5,
      estado: 'por_revisar',
    },
    {
      id: 2,
      userId: 2,
      fechaInicio: '2026-12-28',
      fechaFin: '2027-01-05',
      dias: 9,
      estado: 'pendiente',
    },
    {
      id: null,
      userId: 3,
      fechaInicio: '2027-01-05',
      fechaFin: '2027-01-06',
      dias: 2,
      estado: 'creado',
    },
  ],
}

let pedidos: { metodo: string; ruta: string; cuerpo: unknown }[]

beforeEach(() => {
  pedidos = []
  vi.stubGlobal('fetch', (ruta: string, opciones?: RequestInit) => {
    pedidos.push({
      metodo: opciones?.method ?? 'GET',
      ruta,
      cuerpo: typeof opciones?.body === 'string' ? JSON.parse(opciones.body) : opciones?.body,
    })
    const respuesta = ruta.includes('/calendario')
      ? EQUIPO
      : ruta.includes('/mi-firma')
        ? { tengoFirma: true }
        : /vacaciones\/1$/.test(ruta)
          ? detalle()
          : { id: 9 }
    return Promise.resolve(new Response(JSON.stringify(respuesta)))
  })
})
afterEach(() => vi.unstubAllGlobals())

function mostrar(contenido: React.ReactNode, permisos: string[] = [], d?: DetalleVacacion) {
  const cliente = new QueryClient({
    defaultOptions: { queries: { staleTime: Infinity, retry: false } },
  })
  cliente.setQueryData(['yo'], { id: 1, nombre: 'TI', correo: null, roles: [], permisos })
  if (d) cliente.setQueryData(['vacaciones', 'detalle', 1], d)
  render(
    <QueryClientProvider client={cliente}>
      <Sheet open>
        <SheetContent>{contenido}</SheetContent>
      </Sheet>
    </QueryClientProvider>,
  )
}

const detalle = (mas: Partial<DetalleVacacion> = {}): DetalleVacacion => ({
  vacacion: {
    id: 1,
    codigo: 'VAC-1',
    estado: 'por_revisar',
    userId: 1,
    colaborador: 'Ana Ríos',
    documento: null,
    fechaInicio: '2027-01-04',
    fechaFin: '2027-01-08',
    dias: 5,
    observaciones: null,
    tieneFormato: true,
    firmado: false,
    registradoPor: null,
  },
  cargo: null,
  empresa: null,
  motivo: null,
  formatoNombre: null,
  formatoSubidoAt: null,
  firmadoPor: null,
  firmadoAt: null,
  esMia: false,
  tengoFirma: true,
  puedoAprobar: true,
  aprueba: null,
  ...mas,
})

it('las fechas: días contando los dos extremos y el rango corto', () => {
  expect(diasDelPeriodo('2027-01-04', '2027-01-08')).toBe(5)
  expect(diasDelPeriodo('2027-01-08', '2027-01-04')).toBeNull()
  expect(diasDelPeriodo('', '2027-01-04')).toBeNull()
  expect(isoLocal(new Date(2026, 11, 31, 23, 30))).toBe('2026-12-31')
  expect(rangoCorto('2026-12-28', '2027-01-05')).toBe('28 dic al 5 ene')
  expect(rangoCorto('2026-12-15', '2026-12-19')).toBe('15 al 19 dic')
  expect(validarBusquedaVacaciones({ v: '7', vista: 'otra' })).toEqual({ v: 7 })
})

it('el cruce no cuenta las propias ni las observadas', () => {
  expect(crucesCon(EQUIPO, '2027-01-04', '2027-01-08', 1).map((c) => c.nombre)).toEqual([
    'Luis Paz',
  ])
  expect(crucesCon(EQUIPO, '2027-01-04', '2027-01-08').map((c) => c.nombre)).toEqual(['Luis Paz'])
  expect(crucesCon(EQUIPO, '2027-01-05', '2027-01-05', 2)).toEqual([
    { nombre: 'Ana Ríos', rango: '4 al 8 ene', porAprobar: true },
  ])
})

it('una salida que empezó el mes pasado se corta en el día 1', () => {
  const barras = barrasDelMes(EQUIPO, new Date(2027, 0, 1))
  expect(barras.get(2)).toMatchObject([
    { desde: 1, hasta: 5, sigueAntes: true, sigueDespues: false },
  ])
  expect(barrasDelMes(EQUIPO, new Date(2027, 1, 1)).size).toBe(0)
})

it('el calendario muestra a todo el equipo', async () => {
  mostrar(<CalendarioDelEquipo alAbrir={vi.fn()} />)
  expect((await screen.findAllByText(/Luis Paz/)).length).toBeGreaterThan(0)
  expect(screen.getAllByText(/Eva Sol/).length).toBeGreaterThan(0)
})

it('al solicitar avisa quién más sale, pero deja enviarla', async () => {
  const alTerminar = vi.fn()
  mostrar(<SolicitarVacaciones alTerminar={alTerminar} />)
  const enviar = await screen.findByRole('button', { name: 'Enviar solicitud' })
  await waitFor(() => expect(enviar).toHaveProperty('disabled', false))
  fireEvent.change(screen.getByLabelText('Desde'), { target: { value: '2027-01-04' } })
  fireEvent.change(screen.getByLabelText('Hasta'), { target: { value: '2027-01-08' } })
  expect(await screen.findByText('Luis Paz')).toBeTruthy()
  fireEvent.click(enviar)
  await waitFor(() => expect(alTerminar).toHaveBeenCalledWith(9))
  expect(pedidos.find((p) => p.metodo === 'POST')).toMatchObject({
    ruta: '/api/operaciones/vacaciones/mias',
    cuerpo: { fechaInicio: '2027-01-04', fechaFin: '2027-01-08', firma: null },
  })
})

it('quien aprueba ve el cruce y firma con su firma registrada', async () => {
  mostrar(
    <DetalleDeVacaciones id={1} alCerrar={vi.fn()} />,
    ['operaciones.vacaciones.editar'],
    detalle(),
  )
  expect(await screen.findByText('Luis Paz')).toBeTruthy()
  fireEvent.click(screen.getByRole('button', { name: 'Aprobar y firmar' }))
  expect(screen.getByRole('radio', { name: /Con mi firma registrada/ })).toHaveProperty(
    'checked',
    true,
  )
  fireEvent.click(screen.getByRole('button', { name: 'Aprobar y firmar' }))
  await waitFor(() =>
    expect(pedidos.some((p) => p.ruta === '/api/operaciones/vacaciones/1/aprobar')).toBe(true),
  )
})

it('observar pide el motivo; quien no aprueba no ve los botones', async () => {
  mostrar(
    <DetalleDeVacaciones id={1} accion="observar" alCerrar={vi.fn()} />,
    ['operaciones.vacaciones.editar'],
    detalle(),
  )
  fireEvent.click(screen.getByRole('button', { name: 'Devolver' }))
  expect(await screen.findByText('Escribe el motivo.')).toBeTruthy()
  expect(pedidos.some((p) => p.metodo === 'POST')).toBe(false)
})

it('el colaborador corrige o retira la suya, sin aprobarla', () => {
  mostrar(
    <DetalleDeVacaciones id={1} alCerrar={vi.fn()} />,
    ['operaciones.vacaciones.colaborador'],
    detalle({ esMia: true, puedoAprobar: false }),
  )
  expect(screen.getByRole('button', { name: 'Corregir solicitud' })).toBeTruthy()
  expect(screen.getByRole('button', { name: 'Retirar solicitud' })).toBeTruthy()
  expect(screen.queryByRole('button', { name: 'Aprobar y firmar' })).toBeNull()
})
