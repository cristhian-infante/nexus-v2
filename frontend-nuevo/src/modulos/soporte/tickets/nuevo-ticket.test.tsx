import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { fireEvent, render, screen, waitFor } from '@testing-library/react'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { NuevoTicket, type FormularioTicket } from './nuevo-ticket'

const FORMULARIO: FormularioTicket = {
  categorias: [
    {
      id: 1,
      nombre: 'Computadora',
      descripcion: 'No enciende o está lenta.',
      grupo: 'soporte',
      pregunta: null,
      icono: 'laptop',
      prioridad: 'media',
    },
    {
      id: 2,
      nombre: 'SIGA',
      descripcion: null,
      grupo: 'apps',
      pregunta: 'modulo_siga',
      icono: 'database',
      prioridad: 'alta',
    },
  ],
  modulosSiga: [{ id: 7, nombre: 'Logística', descripcion: null }],
  aplicaciones: [],
  sedes: [{ id: 3, nombre: 'Piura', descripcion: null }],
  sedeUsuario: 3,
  misEquipos: [
    {
      id: 21,
      etiqueta: 'OSFCMP0021',
      descripcion: 'Laptop Lenovo',
      accesos: [{ herramienta: 'anydesk', codigo: '159753' }],
      admiteRemoto: true,
    },
  ],
  limitesAdjuntos: { extensiones: ['png', 'pdf'], maxKb: 10240, maxArchivos: 5 },
  herramientasRemotas: { anydesk: 'AnyDesk' },
  iconosHerramientas: {},
  horasRespuesta: { media: 8, alta: 4 },
}

const json = (cuerpo: unknown, estado = 200) =>
  Promise.resolve(
    new Response(JSON.stringify(cuerpo), {
      status: estado,
      headers: { 'Content-Type': 'application/json' },
    }),
  )

function abrir({ parecidos = [] as unknown[] } = {}) {
  const enviados: FormData[] = []
  vi.stubGlobal('fetch', (url: string, opciones: RequestInit = {}) => {
    if (opciones.method === 'POST') {
      enviados.push(opciones.body as FormData)
      return json({ id: 99, codigo: 'TIC-00099' }, 201)
    }
    if (url.includes('/formulario')) return json(FORMULARIO)
    if (url.includes('/parecidos')) return json(parecidos)
    return json({ ticket: { asignado: 'Cecilia Palacios' } })
  })
  const alVer = vi.fn()
  render(
    <QueryClientProvider client={new QueryClient()}>
      <NuevoTicket abierto alCerrar={() => {}} alVer={alVer} />
    </QueryClientProvider>,
  )
  return { enviados, alVer }
}

const datosEnviados = async (envio: FormData) =>
  JSON.parse(await (envio.get('datos') as Blob).text()) as Record<string, unknown>

afterEach(() => vi.unstubAllGlobals())

describe('nuevo ticket', () => {
  it('en tres pasos: de qué se trata, qué pasa y revisar; confirma el acceso remoto y dice el plazo', async () => {
    const { enviados, alVer } = abrir()

    fireEvent.click(await screen.findByRole('button', { name: /^Computadora.*No enciende/ }))
    fireEvent.click(screen.getByRole('button', { name: 'Siguiente' }))
    expect(screen.getByText('Escribe un título corto para tu problema.')).toBeInTheDocument()
    expect(screen.getByText('Cuéntanos qué pasa.')).toBeInTheDocument()

    fireEvent.change(screen.getByLabelText('Título'), { target: { value: 'No prende la laptop' } })
    fireEvent.change(screen.getByLabelText('¿Qué pasa?'), {
      target: { value: 'Desde hoy no enciende para nada.' },
    })
    // Su equipo viene elegido
    expect(screen.getByRole('radio', { name: 'Laptop Lenovo' })).toHaveAttribute(
      'aria-checked',
      'true',
    )
    fireEvent.click(screen.getByRole('button', { name: 'Siguiente' }))

    expect(screen.getByText(/TI te responde en menos de 8 horas hábiles/)).toBeInTheDocument()
    expect(screen.getByText('Es el mismo')).toBeInTheDocument()
    fireEvent.click(screen.getByRole('button', { name: 'Enviar ticket' }))

    expect(await screen.findByText('TIC-00099 registrado')).toBeInTheDocument()
    expect(await screen.findByText('Lo atiende Cecilia Palacios.')).toBeInTheDocument()
    expect(await datosEnviados(enviados[0])).toMatchObject({
      categoriaId: 1,
      titulo: 'No prende la laptop',
      sedeId: 3,
      equipoId: 21,
      // Confirmó los accesos de siempre: no se tocan
      equipoAccesoId: null,
      moduloSigaId: null,
    })

    fireEvent.click(screen.getByRole('button', { name: 'Ver mi ticket' }))
    expect(alVer).toHaveBeenCalledWith(99)
  })

  it('SIGA pide el módulo y no pregunta por el equipo', async () => {
    abrir()
    fireEvent.click(await screen.findByRole('button', { name: 'SIGA' }))
    expect(screen.queryByRole('radiogroup', { name: '¿Con qué equipo?' })).not.toBeInTheDocument()
    expect(screen.getByRole('radio', { name: 'ERP (producción)' })).toHaveAttribute(
      'aria-checked',
      'true',
    )
    fireEvent.change(screen.getByLabelText('Título'), { target: { value: 'No graba la orden' } })
    fireEvent.change(screen.getByLabelText('¿Qué pasa?'), {
      target: { value: 'Sale un error al grabar la orden de compra.' },
    })
    fireEvent.click(screen.getByRole('button', { name: 'Siguiente' }))
    expect(screen.getByText('Elige el módulo de SIGA.')).toBeInTheDocument()
  })

  it('si cambió su acceso remoto, se escribe y se envía para guardarlo en su equipo', async () => {
    const { enviados } = abrir()
    fireEvent.click(await screen.findByRole('button', { name: /^Computadora.*No enciende/ }))
    fireEvent.change(screen.getByLabelText('Título'), { target: { value: 'Pantalla azul' } })
    fireEvent.change(screen.getByLabelText('¿Qué pasa?'), {
      target: { value: 'Se reinicia con pantalla azul.' },
    })
    fireEvent.click(screen.getByRole('button', { name: 'Siguiente' }))

    fireEvent.click(screen.getByRole('button', { name: 'Cambió' }))
    fireEvent.change(screen.getByLabelText('ID de AnyDesk'), { target: { value: '' } })
    fireEvent.click(screen.getByRole('button', { name: 'Enviar ticket' }))
    expect(screen.getByText('Escribe el ID de cada programa.')).toBeInTheDocument()
    expect(enviados).toHaveLength(0)

    fireEvent.change(screen.getByLabelText('ID de AnyDesk'), { target: { value: ' 888 999 ' } })
    fireEvent.click(screen.getByRole('button', { name: 'Enviar ticket' }))
    await waitFor(() => expect(enviados).toHaveLength(1))
    expect(await datosEnviados(enviados[0])).toMatchObject({
      equipoAccesoId: 21,
      accesosRemotos: [{ herramienta: 'anydesk', codigo: '888 999' }],
    })
  })

  it('avisa si ya tiene abierto uno parecido y lo lleva ahí', async () => {
    const { alVer } = abrir({
      parecidos: [{ id: 11, codigo: 'TIC-00011', titulo: 'Fallo de cámara' }],
    })
    fireEvent.click(await screen.findByRole('button', { name: /^Computadora.*No enciende/ }))
    fireEvent.change(screen.getByLabelText('Título'), { target: { value: 'La cámara no va' } })

    fireEvent.click(await screen.findByRole('button', { name: 'Agregar ahí' }, { timeout: 2000 }))
    expect(alVer).toHaveBeenCalledWith(11)
  })
})
