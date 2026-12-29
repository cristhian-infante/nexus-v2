import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { fireEvent, render, screen, waitFor } from '@testing-library/react'
import { afterEach, expect, it, vi } from 'vitest'
import { Sheet, SheetContent } from '@/components/ui/sheet'
import { DevolverEquipo } from './accion-asignacion'
import type { DetalleEquipo } from './modelo'

const json = (cuerpo: unknown) => Promise.resolve(new Response(JSON.stringify(cuerpo)))

function abrir() {
  const enviados: FormData[] = []
  vi.stubGlobal('fetch', (url: string, opciones: RequestInit = {}) => {
    if (opciones.method === 'POST') {
      enviados.push(opciones.body as FormData)
      return json({ actaId: 5, codigoActa: 'DEV-2026-0001' })
    }
    if (url.endsWith('/informe-tecnico')) {
      return json({ cabecera: { caracteristicas: 'Intel Core i7' }, informe: null })
    }
    return json({
      persona: { nombre: 'María Quispe' },
      lineas: [],
      precioReposicion: 4500,
      monedaReposicion: 'PEN',
      actas: [{ codigo: 'ENT-2026-0012', tipo: 'ENTREGA', estado: 'APROBADO' }],
    })
  })
  render(
    <QueryClientProvider client={new QueryClient()}>
      <Sheet open>
        <SheetContent>
          <DevolverEquipo
            e={{ etiqueta: 'OSFLAP0001', asignacionActual: { id: 9 } } as DetalleEquipo}
            alTerminar={() => {}}
          />
        </SheetContent>
      </Sheet>
    </QueryClientProvider>,
  )
  return enviados
}

afterEach(() => vi.unstubAllGlobals())

it('por avería pide qué se paga y el informe técnico, y los envía con la devolución', async () => {
  const enviados = abrir()
  fireEvent.click(screen.getByRole('combobox', { name: 'Motivo' }))
  fireEvent.click(await screen.findByRole('option', { name: 'Avería' }))

  // Falta todo: se dice en cada campo y no se envía
  const diagnostico = await screen.findByLabelText('Problema y diagnóstico')
  fireEvent.click(screen.getByRole('button', { name: 'Registrar devolución' }))
  expect(screen.getByText('Indica por qué se dañó.')).toBeInTheDocument()
  expect(screen.getByText('Describe el problema y el diagnóstico.')).toBeInTheDocument()
  expect(enviados).toEqual([])
  // Lo que falta puede estar fuera de la vista: lleva al primero y dice cuántos son
  expect(screen.getByRole('alert')).toHaveTextContent('Falta corregir 2 datos.')
  expect(screen.getByRole('radio', { name: /Falla del equipo/ })).toHaveFocus()

  fireEvent.click(screen.getByRole('radio', { name: /Daño del usuario/ }))
  expect(await screen.findByText('ENT-2026-0012')).toBeInTheDocument()
  fireEvent.click(screen.getByRole('radio', { name: /No tiene arreglo/ }))
  fireEvent.change(diagnostico, { target: { value: 'Se derramó líquido: placa quemada.' } })
  fireEvent.click(screen.getByRole('button', { name: 'Registrar devolución' }))

  await waitFor(() => expect(enviados).toHaveLength(1))
  const leer = (parte: string) => (enviados[0].get(parte) as Blob).text().then(JSON.parse)
  expect(await leer('datos')).toMatchObject({
    motivoDevolucion: 'AVERIA',
    causaAveria: 'ERROR_USUARIO',
    resultadoAveria: 'REPONER',
    costoReparacion: 4500,
    monedaReparacion: 'PEN',
    sinInformeTecnico: false,
  })
  expect((await leer('informe')).descripcion).toBe('Se derramó líquido: placa quemada.')
})
