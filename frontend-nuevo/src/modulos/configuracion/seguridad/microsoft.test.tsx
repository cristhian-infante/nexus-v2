import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { fireEvent, render, screen } from '@testing-library/react'
import { afterEach, expect, it, vi } from 'vitest'
import { UsuariosDeMicrosoft } from './microsoft'

const responder = (datos: unknown, estado = 200) =>
  Promise.resolve(
    new Response(JSON.stringify(datos), {
      status: estado,
      headers: { 'Content-Type': 'application/json' },
    }),
  )

afterEach(() => vi.unstubAllGlobals())

it('revisa antes de aplicar, y aplica con la misma confirmación con que se revisó', async () => {
  const pedidos: { simular: boolean; forzar: boolean }[] = []
  vi.stubGlobal('fetch', (_url: string, opciones?: RequestInit) => {
    if (opciones?.method !== 'POST') {
      return responder({ configurada: true, sincronizaRoles: false, ultima: null })
    }
    const pedido = JSON.parse(String(opciones.body))
    pedidos.push(pedido)
    if (!pedido.forzar) {
      return responder({ message: 'Se desactivarían 6 de 6 usuarios.', forzable: true }, 422)
    }
    return responder({
      simulado: pedido.simular,
      fecha: '2026-12-22T09:00:00-05:00',
      totales: {
        creados: 0,
        vinculados: 0,
        actualizados: 0,
        desactivados: 1,
        omitidos: 0,
        sinCambios: 4,
        errores: 0,
      },
      cambios: [{ accion: 'desactivado', nombre: 'Ana Ruiz', correo: 'ana@x.pe', detalle: '' }],
      personas: {},
    })
  })
  const cliente = new QueryClient({ defaultOptions: { queries: { staleTime: Infinity } } })
  cliente.setQueryData(['yo'], {
    id: 1,
    nombre: 'TI',
    correo: null,
    roles: [],
    permisos: ['seguridad.usuarios.crear'],
  })
  render(
    <QueryClientProvider client={cliente}>
      <UsuariosDeMicrosoft />
    </QueryClientProvider>,
  )

  fireEvent.click(await screen.findByRole('button', { name: 'Revisar cambios' }))
  const incluir = await screen.findByRole('button', { name: 'Revisar incluyéndolos' })
  expect(incluir).toHaveProperty('disabled', true)
  fireEvent.click(screen.getByRole('checkbox'))
  fireEvent.click(incluir)
  fireEvent.click(await screen.findByRole('button', { name: 'Aplicar 1 cambio' }))
  await screen.findByText('Listo: los cambios se guardaron.')

  expect(pedidos).toEqual([
    { simular: true, forzar: false },
    { simular: true, forzar: true },
    { simular: false, forzar: true },
  ])
})
