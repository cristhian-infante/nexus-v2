import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { fireEvent, render, screen, waitFor } from '@testing-library/react'
import { afterEach, describe, expect, it, vi } from 'vitest'
import type { InformeDelActa } from '@/modulos/inventario/actas/modelo'
import { accionesDelInforme, agregarInforme, borradorDe, type InformeGuardado } from './modelo'
import { TarjetaDelInforme } from './tarjeta'

const guardado = (cambios: Partial<InformeGuardado> = {}): InformeGuardado => ({
  id: 1,
  origen: 'REDACTADO',
  fecha: '2026-12-20',
  encargado: 'Técnico de TI',
  datos: { ...borradorDe(null).datos, descripcion: 'No enciende: falla de la placa.' },
  validacion: 'PENDIENTE',
  motivoRechazo: null,
  ...cambios,
})
const visto = (cambios: Partial<InformeDelActa> = {}): InformeDelActa => ({
  informe: null,
  esUsuario: false,
  falta: false,
  sinInforme: false,
  ...cambios,
})

const json = (cuerpo: unknown) =>
  Promise.resolve(
    new Response(JSON.stringify(cuerpo), { headers: { 'Content-Type': 'application/json' } }),
  )

function abrir(informe: InformeDelActa, estadoDelActa = 'PENDIENTE') {
  const pedidos: { metodo: string; url: string; cuerpo: unknown }[] = []
  vi.stubGlobal('fetch', (url: string, opciones: RequestInit = {}) => {
    const metodo = opciones.method ?? 'GET'
    if (metodo !== 'GET') pedidos.push({ metodo, url, cuerpo: opciones.body })
    if (url.includes('/api/yo')) {
      return json({
        id: 7,
        nombre: 'Juan Pérez',
        correo: null,
        roles: [],
        permisos: ['inventario.asignaciones.ver', 'inventario.asignaciones.devolver'],
      })
    }
    return json({
      cabecera: {
        usuarioNombre: 'María Quispe',
        usuarioDocumento: '12345678',
        tipo: 'Laptop',
        marca: 'Lenovo',
        modelo: 'ThinkPad E15',
        serie: 'PF1',
        caracteristicas: 'Core i7 / 16 GB',
      },
      informe: informe.informe,
    })
  })
  render(
    <QueryClientProvider client={new QueryClient()}>
      <TarjetaDelInforme
        actaId={41}
        estadoDelActa={estadoDelActa}
        asignacionId={9}
        etiqueta="OSFCMP0158"
        informe={informe}
        alVerDocumento={vi.fn()}
      />
    </QueryClientProvider>,
  )
  return pedidos
}

afterEach(() => vi.unstubAllGlobals())

describe('qué se puede hacer con el informe', () => {
  it('con el acta firmada no se toca el que la persona firmó ni el PDF subido', () => {
    for (const validacion of ['VALIDADO', null] as const) {
      const v = visto({ informe: guardado({ validacion }) })
      expect(accionesDelInforme('PENDIENTE', v)).toMatchObject({ corregir: true, quitar: true })
      expect(accionesDelInforme('APROBADO', v)).toMatchObject({ corregir: false, quitar: false })
      expect(accionesDelInforme('EN_REVISION', v)).toMatchObject({ corregir: false, quitar: false })
    }
  })

  it('el que falta se puede agregar aunque el acta ya esté firmada, y corregir si no está de acuerdo', () => {
    expect(accionesDelInforme('APROBADO', visto({ falta: true })).hacer).toBe(true)
    const rechazado = visto({ informe: guardado({ validacion: 'RECHAZADO' }) })
    expect(accionesDelInforme('APROBADO', rechazado)).toMatchObject({
      corregir: true,
      quitar: false,
    })
  })

  it('lo de seguir sin informe se deshace solo mientras el acta no se firme', () => {
    const v = visto({ sinInforme: true })
    expect(accionesDelInforme('PENDIENTE', v).volverAEsperar).toBe(true)
    expect(accionesDelInforme('APROBADO', v)).toMatchObject({ volverAEsperar: false, hacer: false })
  })
})

it('sin el PDF o el diagnóstico no se envía; las características sin tocar van en null', async () => {
  expect(agregarInforme(new FormData(), { ...borradorDe(null), modo: 'SUBIR' })).toEqual({
    informePdf: 'Elige el PDF del informe.',
  })
  const envio = new FormData()
  const borrador = borradorDe(null)
  expect(agregarInforme(envio, borrador)).toHaveProperty('informeDescripcion')
  expect(envio.has('informe')).toBe(false)
  borrador.datos.descripcion = 'No enciende: falla de la placa.'
  expect(agregarInforme(envio, borrador)).toBeNull()
  expect(envio.has('informe')).toBe(true)
  expect(borradorDe(null).datos.caracteristicas).toBeNull()
})

it('si la persona no está de acuerdo, se ve su motivo y se corrige lo ya escrito', async () => {
  const pedidos = abrir(
    visto({
      informe: guardado({ validacion: 'RECHAZADO', motivoRechazo: 'No se golpeó nunca.' }),
    }),
  )
  expect(await screen.findByText(/No se golpeó nunca/)).toBeInTheDocument()
  fireEvent.click(await screen.findByRole('button', { name: 'Corregir y reenviar' }))

  const texto = await screen.findByLabelText('Problema y diagnóstico')
  expect(texto).toHaveValue('No enciende: falla de la placa.')
  expect(screen.getByLabelText('Características')).toHaveValue('Core i7 / 16 GB')
  fireEvent.change(texto, { target: { value: 'No enciende: la placa falló sola.' } })
  // La hoja se va llenando con lo que se escribe
  expect(screen.getByRole('region', { name: 'Así va quedando' })).toHaveTextContent(
    'la placa falló sola',
  )

  fireEvent.click(screen.getByRole('button', { name: 'Guardar y enviar a firmar' }))
  await waitFor(() => expect(pedidos).toHaveLength(1))
  expect(pedidos[0]).toMatchObject({
    metodo: 'POST',
    url: expect.stringContaining('/asignaciones/9/informe-tecnico'),
  })
  expect((pedidos[0].cuerpo as FormData).has('informe')).toBe(true)
})

it('quitarlo pide confirmar', async () => {
  const pedidos = abrir(visto({ informe: guardado() }))
  fireEvent.click(await screen.findByRole('button', { name: 'Quitar' }))
  expect(pedidos).toEqual([])
  fireEvent.click(await screen.findByRole('button', { name: 'Quitar informe' }))
  await waitFor(() =>
    expect(pedidos).toEqual([
      expect.objectContaining({
        metodo: 'DELETE',
        url: expect.stringContaining('/asignaciones/9/informe-tecnico'),
      }),
    ]),
  )
})
