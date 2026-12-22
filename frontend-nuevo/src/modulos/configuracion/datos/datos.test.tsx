import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { fireEvent, render, screen, waitFor } from '@testing-library/react'
import { afterEach, expect, it, vi } from 'vitest'
import { fijarMarca } from '@/nucleo/marca'
import { CargaInicial } from './carga'
import { CopiasDeSeguridad } from './copias'
import { Limpieza } from './limpieza'
import {
  deLoQueSeVacia,
  avanceDe,
  csvDeProblemas,
  PUEDE_CARGAR,
  situacion,
  type EstadoDeCopias,
} from './modelo'

const responder = (datos: unknown, estado = 200) =>
  Promise.resolve(new Response(JSON.stringify(datos), { status: estado }))

afterEach(() => vi.unstubAllGlobals())

function montar(pantalla: React.ReactNode, permisos: string[]) {
  const cliente = new QueryClient({
    defaultOptions: { queries: { staleTime: Infinity, retry: false } },
  })
  cliente.setQueryData(['yo'], { id: 1, nombre: 'TI', correo: null, roles: [], permisos })
  render(<QueryClientProvider client={cliente}>{pantalla}</QueryClientProvider>)
}

const ESTADO: EstadoDeCopias = {
  automaticas: true,
  ajustes: { hora: '02:00', diarias: 7, semanales: 4, mensuales: 6 },
  carpeta: '/archivos/copias',
  red: 'LISTA',
  carpetaDeRed: '/copias-red',
  falloDeRed: null,
  fallo: null,
  enCurso: null,
  copias: [
    {
      nombre: 'copia_2026-12-22_020000_AUTOMATICA.zip',
      fecha: '2026-12-22T02:00:00',
      tipo: 'AUTOMATICA',
      bytes: 9_000_000,
      enRed: true,
    },
  ],
}

it('solo dice "Protegido" con una copia reciente y en dos lugares', () => {
  const ahora = new Date('2026-12-22T09:00:00').getTime()
  const titulo = (cambios: Partial<EstadoDeCopias>, cuando = ahora) =>
    situacion({ ...ESTADO, ...cambios }, cuando).titulo

  expect(titulo({})).toBe('Protegido')
  expect(titulo({ red: 'NO_DISPONIBLE' })).toBe('La copia está solo en el servidor')
  expect(titulo({ copias: [{ ...ESTADO.copias[0], enRed: false }] })).toBe(
    'La copia está solo en el servidor',
  )
  expect(titulo({}, ahora + 3 * 24 * 3_600_000)).toBe('La última copia es de hace 3 días')
  expect(titulo({ copias: [] })).toBe('Todavía no hay ninguna copia')
  expect(titulo({ fallo: { fecha: '', mensaje: 'x' } })).toBe('La última copia falló')
})

it('calcula el avance y arma una lista que Excel no ejecuta', () => {
  const p = { fase: 'PROCESANDO', hoja: 'Equipos', numeroDeHoja: 2, hojas: 4, filas: 5 } as const
  expect(avanceDe({ ...p, totalFilas: 10 })).toBe(38)
  expect(csvDeProblemas([{ hoja: 'A', fila: 2, columna: '=X', mensaje: 'di "ok"' }])).toContain(
    `"A","2","'=X","di ""ok"""`,
  )
})

it('al vaciar nombra lo reconocible y suma lo demás', () => {
  expect(deLoQueSeVacia({ users: 5, model_has_roles: 5, equipos: 9, zonas: 0, jobs: 2 })).toEqual([
    ['Equipos', 9],
    ['Usuarios', 5],
    ['Historiales y otros detalles', 7],
  ])
})

it('hace una copia y muestra por dónde va', async () => {
  const pedidos: string[] = []
  vi.stubGlobal('fetch', (url: string, o?: RequestInit) => {
    pedidos.push(`${o?.method} ${url}`)
    return responder(
      o?.method === 'POST' ? { ...ESTADO, enCurso: { tipo: 'MANUAL', paso: 'ARCHIVOS' } } : ESTADO,
    )
  })
  montar(<CopiasDeSeguridad />, ['sistema.copias-seguridad'])
  expect((await screen.findByRole('link', { name: 'Descargar' })).getAttribute('href')).toBe(
    '/api/sistema/copias/copia_2026-12-22_020000_AUTOMATICA.zip/archivo',
  )
  fireEvent.click(screen.getByRole('button', { name: 'Hacer copia ahora' }))
  const paso = await screen.findByText('Agregando fotos, firmas y adjuntos')
  expect(paso.getAttribute('aria-current')).toBe('step')
  expect(pedidos).toContain('POST /api/sistema/copias')
})

it('revisa la plantilla antes de cargarla, y con datos por corregir no deja', async () => {
  const pedidos: string[] = []
  let problemas = 1
  vi.stubGlobal('fetch', (url: string, o?: RequestInit) => {
    // Al cargar se refresca todo, también la sesión
    if (o?.method !== 'POST') return responder({ permisos: [PUEDE_CARGAR] })
    pedidos.push(url.split('?')[0])
    const guardado = !url.includes('revisar')
    return responder({
      guardado,
      hojas: [{ hoja: 'Equipos', filas: 3, cargadas: 2, existentes: 1, actualizadas: 1 }],
      problemas: problemas
        ? [{ hoja: 'Equipos', fila: 4, columna: 'Sede', mensaje: 'No existe' }]
        : [],
      totalProblemas: problemas,
      cambios: problemas
        ? []
        : [
            {
              hoja: 'Equipos',
              fila: 2,
              registro: 'LAP-1',
              columna: 'Sede',
              antes: 'Lima',
              despues: 'Paita',
            },
          ],
      totalCambios: problemas ? 0 : 1,
    })
  })
  montar(<CargaInicial />, [PUEDE_CARGAR])
  const elegir = () =>
    fireEvent.change(screen.getByLabelText(/Elegir la plantilla llena/), {
      target: { files: [new File(['x'], 'datos.xlsx')] },
    })
  await screen.findByText('Elegir la plantilla llena')
  elegir()
  await screen.findByText('1 dato por corregir')
  expect(screen.queryByRole('button', { name: 'Copiar y cargar' })).toBeNull()

  problemas = 0
  elegir()
  await screen.findByText('LAP-1')
  fireEvent.click(screen.getByRole('button', { name: 'Copiar y cargar' }))
  await screen.findByText('Se cargaron 2 registros y se corrigieron 1 datos.')
  expect(pedidos).toEqual([
    '/api/sistema/carga-inicial/revisar',
    '/api/sistema/carga-inicial/revisar',
    '/api/sistema/carga-inicial',
  ])
})

it('no borra hasta escribir la palabra, y cada quien ve solo lo que puede', async () => {
  fijarMarca({ nombre: 'Orvex' })
  const borrados: unknown[] = []
  vi.stubGlobal('fetch', (_url: string, o?: RequestInit) => {
    if (o?.method === 'POST') {
      borrados.push(JSON.parse(String(o.body)))
      return responder({ message: 'La copia falló' }, 422)
    }
    return responder({ equipos: 830, areas: 0 })
  })
  montar(<Limpieza />, [PUEDE_CARGAR])
  expect(await screen.findByText('Vaciar todo')).toBeTruthy()
  expect(screen.queryByText('Solicitudes importadas')).toBeNull()

  fireEvent.click(screen.getAllByRole('button', { name: 'Ver qué se borraría' })[1])
  const palabra = await screen.findByLabelText(/para confirmar/)
  const boton = screen.getByRole('button', { name: 'Vaciar Orvex' })
  expect(screen.queryByText('Areas')).toBeNull()
  fireEvent.change(palabra, { target: { value: 'VACIAR NEXUS' } })
  expect(boton).toHaveProperty('disabled', true)
  fireEvent.change(palabra, { target: { value: 'VACIAR ORVEX' } })
  fireEvent.click(boton)
  await waitFor(() => expect(borrados).toEqual([{ confirmacion: 'VACIAR NEXUS' }]))
})
