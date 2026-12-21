import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { fireEvent, render, screen, waitFor } from '@testing-library/react'
import { afterEach, describe, expect, it, vi } from 'vitest'
import type { FormularioSolicitud } from './modelo'
import { NuevaSolicitud } from './nueva-solicitud'

const op = (...pares: [string, string][]) => pares.map(([valor, etiqueta]) => ({ valor, etiqueta }))

const formulario: FormularioSolicitud = {
  areas: [
    { id: 3, nombre: 'Logística', filtro: null, jefe: 'Jorge Jefe', gerente: 'Gina Gerente' },
  ],
  areaSugerida: 3,
  empresas: [
    { id: 1, razonSocial: 'OSF S.A.C.', abreviatura: 'OSF', aplicaSiga: true, aplicaSap: false },
  ],
  sedes: [{ id: 5, nombre: 'Lima' }],
  modulosSiga: [{ id: 9, nombre: 'Logística' }],
  yo: {
    nombre: 'Ana Ruiz',
    documento: '40000000',
    cargo: 'Analista',
    empresaId: 1,
    sedeId: 5,
    areaAd: 'Logística',
    jefe: 'Jorge Jefe',
    gerente: 'Gina Gerente',
    gerenteEnNexus: true,
  },
  opciones: {
    paraQuien: op(['para_mi', 'Para mí'], ['ingreso_nuevo', 'Para un ingreso nuevo']),
    tiposCorreo: op(['personal', 'Personal'], ['generica', 'Genérica']),
    licencias: op(['power_bi', 'Microsoft Power BI']),
    permisosSiga: op(['lectura', 'Lectura'], ['edicion', 'Edición']),
    modosSap: op(['lectura', 'Lectura']),
    herramientasIa: op(['claude', 'Claude']),
    equipos: op(['laptop', 'Laptop']),
    telefonia: op(['ninguna', 'No necesita'], ['solo_linea', 'Solo línea móvil']),
  },
}

const json = (cuerpo: unknown) =>
  Promise.resolve(
    new Response(JSON.stringify(cuerpo), { headers: { 'Content-Type': 'application/json' } }),
  )

/** El envío solo queda registrado (enviar avisa a los aprobadores) */
function abrir() {
  const enviados: unknown[] = []
  vi.stubGlobal('fetch', (url: string, opciones: RequestInit = {}) => {
    if (opciones.method === 'POST') {
      enviados.push(JSON.parse(String(opciones.body)))
      return json({
        id: 40,
        codigo: 'SOL-00040',
        autoaprobada: false,
        mensaje: 'Ahora la revisa Jorge Jefe.',
      })
    }
    if (url.includes('/rrhh/')) {
      return json({
        encontrado: true,
        nombres: 'María',
        apellidos: 'Quispe Rojas',
        empresaId: 1,
        sedeId: 5,
        cargo: 'Asistente de almacén',
      })
    }
    return json(formulario)
  })
  const alVer = vi.fn()
  render(
    <QueryClientProvider client={new QueryClient()}>
      <NuevaSolicitud abierta alCerrar={() => {}} alVer={alVer} />
    </QueryClientProvider>,
  )
  return { enviados, alVer }
}

afterEach(() => vi.unstubAllGlobals())

describe('nueva solicitud', () => {
  it('para uno mismo: elige qué necesita, revisa quién aprueba y la envía', async () => {
    const { enviados, alVer } = abrir()

    expect(await screen.findByText('Ana Ruiz')).toBeInTheDocument()
    fireEvent.click(screen.getByRole('button', { name: 'Siguiente' }))

    fireEvent.click(screen.getByRole('button', { name: 'Siguiente' }))
    expect(screen.getByText('Elige al menos una cosa para pedir.')).toBeInTheDocument()

    fireEvent.click(screen.getByRole('checkbox', { name: /Accesos a SIGA/ }))
    fireEvent.click(screen.getByRole('button', { name: 'Siguiente' }))
    expect(screen.getByText('Elige el módulo.')).toBeInTheDocument()
    fireEvent.click(screen.getByRole('checkbox', { name: /Accesos a SIGA/ }))
    fireEvent.click(screen.getByRole('checkbox', { name: /Correo y licencias/ }))
    fireEvent.click(screen.getByRole('checkbox', { name: 'Microsoft Power BI' }))
    fireEvent.click(screen.getByRole('button', { name: 'Siguiente' }))

    expect(screen.getByText('Correo y licencias:')).toBeInTheDocument()
    expect(screen.getByText('Jorge Jefe (jefe)')).toBeInTheDocument()
    expect(screen.getByText('Gina Gerente (gerente)')).toBeInTheDocument()

    fireEvent.click(screen.getByRole('button', { name: 'Enviar solicitud' }))
    expect(await screen.findByText('SOL-00040 enviada')).toBeInTheDocument()
    expect(enviados).toEqual([
      expect.objectContaining({
        paraQuien: 'para_mi',
        areaId: 3,
        correo: { tipo: 'personal', licencias: ['power_bi'], detalle: null },
        siga: null,
        sap: null,
        ia: null,
        equipo: null,
      }),
    ])
    fireEvent.click(screen.getByRole('button', { name: 'Ver mi solicitud' }))
    expect(alVer).toHaveBeenCalledWith(40)
  })

  it('para alguien que ingresa: el documento trae sus datos de Planillas', async () => {
    abrir()
    fireEvent.click(await screen.findByRole('radio', { name: /Alguien que ingresa/ }))
    fireEvent.click(screen.getByRole('button', { name: 'Siguiente' }))
    expect(screen.getByText('Escribe su documento.')).toBeInTheDocument()

    fireEvent.change(screen.getByLabelText('DNI o documento'), { target: { value: '45678912' } })
    await waitFor(() =>
      expect(screen.getByLabelText('Nombre completo')).toHaveValue('María Quispe Rojas'),
    )
    expect(screen.getByLabelText('Cargo')).toHaveValue('Asistente de almacén')
    expect(screen.getByText('Datos traídos de Planillas.')).toBeInTheDocument()
  })
})
