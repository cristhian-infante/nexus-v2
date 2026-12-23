import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { fireEvent, render, screen, waitFor, within } from '@testing-library/react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import {
  alMover,
  aQuienLeLlega,
  avisosDelReparto,
  cuandoVence,
  enLista,
  errorDeTiempo,
  type CatalogosDeSoporte,
  type Categoria,
  type ConfiguracionResponsables,
  type OpcionDePedido,
  type Parte,
  type Tecnico,
} from './modelo'
import { QuienAtiendeSolicitudes } from './atienden'
import { CategoriasDeTickets } from './categorias'
import { OpcionesDeSolicitud } from './opciones'
import { RepartoDeTickets } from './reparto'
import { TiemposDeAtencion } from './tiempos'

const abierto = vi.hoisted(() => ({ id: undefined as number | 'nuevo' | undefined }))
vi.mock('@tanstack/react-router', async (original) => ({
  ...(await original<object>()),
  getRouteApi: () => ({ useSearch: () => abierto, useNavigate: () => () => undefined }),
  Link: ({ to, children }: { to: string; children: React.ReactNode }) => (
    <a href={to}>{children}</a>
  ),
}))
vi.mock('@/nucleo/sesion', () => ({
  useSesion: () => ({ usuario: { nombre: 'Ana' }, puede: () => true }),
}))

const tecnico = (id: number, cambio: Partial<Tecnico> = {}): Tecnico => ({
  id,
  nombre: `Técnico ${id}`,
  email: '',
  configurado: true,
  disponible: true,
  zonas: [],
  categorias: [1],
  carga: 0,
  ...cambio,
})
const categoria = (id: number, nombre: string, cambio: Partial<Categoria> = {}): Categoria => ({
  id,
  nombre,
  descripcion: null,
  grupo: 'soporte',
  pregunta: null,
  prioridadDefecto: 'media',
  icono: 'tag',
  orden: id,
  estado: true,
  ticketsCount: 0,
  ...cambio,
})
const app = (id: number, responsables: number[]): Parte => ({
  id,
  nombre: `App ${id}`,
  estado: true,
  ticketsCount: 0,
  responsables: responsables.map((r) => ({ id: r, nombre: `Técnico ${r}` })),
  descripcion: 'La intranet',
  plataforma: 'ambas',
  orden: 7,
})
const base = (cambio: Partial<CatalogosDeSoporte> = {}): CatalogosDeSoporte => ({
  categorias: [
    categoria(1, 'Hardware'),
    categoria(2, 'Aplicaciones', { grupo: 'apps', pregunta: 'aplicacion' }),
  ],
  modulos: [],
  aplicaciones: [app(5, [])],
  zonas: [{ id: 1, nombre: 'Norte', sedesCount: 1 }],
  sedes: [
    { id: 1, nombre: 'Piura', zonaId: 1 },
    { id: 2, nombre: 'Lima', zonaId: null },
  ],
  tecnicos: [tecnico(1), tecnico(2, { configurado: false, categorias: [] })],
  slas: [
    { prioridad: 'baja', etiqueta: 'Baja', horasRespuesta: 24, horasResolucion: 72 },
    { prioridad: 'critica', etiqueta: 'Crítica', horasRespuesta: 1, horasResolucion: 4 },
  ],
  herramientas: [],
  opciones: {
    grupos: [
      { value: 'soporte', label: 'Soporte técnico' },
      { value: 'apps', label: 'Sistemas y aplicaciones' },
    ],
    preguntas: [{ value: 'aplicacion', label: 'Qué aplicación' }],
    prioridades: [{ value: 'media', label: 'Media' }],
    iconos: ['tag', 'monitor'],
    plataformas: [{ value: 'ambas', label: 'Web y móvil' }],
  },
  ...cambio,
})

describe('a quién le llega un ticket', () => {
  it('al que atiende la categoría con menos pendientes; si empatan, al primero registrado', () => {
    const t = [tecnico(3, { carga: 2 }), tecnico(2, { carga: 1 }), tecnico(1, { carga: 1 })]
    expect(aQuienLeLlega(t, 1, null).tecnico?.id).toBe(1)
    expect(aQuienLeLlega(t, 9, null).tecnico).toBeNull()
  })

  it('no a quien está sin configurar o no recibe', () => {
    const t = [tecnico(1, { configurado: false }), tecnico(2, { disponible: false })]
    expect(aQuienLeLlega(t, 1, null).tecnico).toBeNull()
  })

  it('con zonas, solo de sus sedes; una sede sin zona le toca a quien cubre todas', () => {
    const t = [tecnico(1, { zonas: [1] }), tecnico(2, { carga: 5 })]
    expect(aQuienLeLlega(t, 1, 1).tecnico?.id).toBe(1)
    expect(aQuienLeLlega(t, 1, 2).tecnico?.id).toBe(2)
    expect(aQuienLeLlega(t, 1, null).tecnico?.id).toBe(2)
  })

  it('el responsable de la app va primero, aunque no esté en el reparto; no si dejó de recibir', () => {
    const t = [tecnico(1), tecnico(2, { configurado: false, categorias: [], carga: 9 })]
    expect(aQuienLeLlega(t, 1, null, app(5, [2]))).toMatchObject({ directo: true, tecnico: t[1] })
    t[1] = tecnico(2, { disponible: false })
    expect(aQuienLeLlega(t, 1, null, app(5, [2]))).toMatchObject({ directo: false, tecnico: t[0] })
  })

  it('avisa de las categorías que nadie recibe, salvo si cada app tiene a su responsable', () => {
    expect(avisosDelReparto(base())).toEqual(['Nadie recibe Aplicaciones.'])
    expect(avisosDelReparto(base({ aplicaciones: [app(5, [2])] }))).toEqual([])
    expect(avisosDelReparto(base({ aplicaciones: [app(5, [2]), app(6, [])] }))).toEqual([
      'Nadie recibe Aplicaciones (1 app sin responsable).',
    ])
  })

  it('avisa por categoría de las sedes sin cubrir, aunque otro técnico cubra todas en lo suyo', () => {
    const d = base({
      tecnicos: [tecnico(1), tecnico(2, { categorias: [2], zonas: [1] })],
    })
    expect(avisosDelReparto(d)).toEqual(['Aplicaciones: nadie cubre Lima.'])
    // Con responsable, la app ya no depende de la sede
    expect(avisosDelReparto({ ...d, aplicaciones: [app(5, [2])] })).toEqual([])
  })

  it('en SIGA, con todos los módulos asignados, solo quedan las actualizaciones', () => {
    const siga = (responsables: number[]) =>
      base({
        categorias: [categoria(3, 'SIGA', { grupo: 'apps', pregunta: 'modulo_siga' })],
        modulos: [app(1, [2]), app(2, responsables)],
      })
    expect(avisosDelReparto(siga([]))).toEqual(['Nadie recibe SIGA (1 módulo sin responsable).'])
    expect(avisosDelReparto(siga([2]))).toEqual(['Nadie recibe SIGA (actualizaciones).'])
  })
})

it('mover renumera desde 1 y solo guarda lo que cambia', () => {
  const l = [
    { n: 'a', orden: 1 },
    { n: 'b', orden: 2 },
    { n: 'c', orden: 99 },
  ]
  expect(alMover(l, 1, -1).map((x) => [x.fila.n, x.orden])).toEqual([
    ['b', 1],
    ['a', 2],
    ['c', 3],
  ])
  expect(alMover(l, 0, -1)).toEqual([])
  expect(alMover(l, 2, 1)).toEqual([])
})

it('los tiempos se explican con un ejemplo y no se cruzan', () => {
  expect(cuandoVence(4)).toBe('hoy a las 14:00')
  expect(cuandoVence(14)).toBe('mañana a las 00:00')
  expect(cuandoVence(72)).toBe('en 3 días a las 10:00')
  expect(errorDeTiempo(1, 4)).toBeNull()
  expect(errorDeTiempo(8, 4)).toContain('antes')
  expect(errorDeTiempo(0, 4)).toContain('enteras')
  expect(errorDeTiempo(1.5, 4)).toContain('enteras')
  expect(errorDeTiempo(1, 3000)).toContain('2160')
  expect(enLista(['a', 'b', 'c'], 'ni')).toBe('a, b ni c')
})

describe('pantallas', () => {
  let pedidos: { metodo: string; url: string; cuerpo: unknown }[]
  let datos: CatalogosDeSoporte
  let opciones: OpcionDePedido[]
  let falla: object | null
  let responsables: ConfiguracionResponsables

  beforeEach(() => {
    pedidos = []
    datos = base()
    falla = null
    responsables = {
      responsables: [
        {
          bloque: 'siga',
          titulo: 'Accesos a SIGA',
          responsableId: 1,
          responsable: 'Técnico 1',
          suplenteId: 2,
          suplente: 'Técnico 2',
        },
      ],
      tecnicos: [
        { id: 1, nombre: 'Técnico 1' },
        { id: 2, nombre: 'Técnico 2' },
      ],
    }
    abierto.id = undefined
    opciones = [
      { id: 1, tipo: 'ia', nombre: 'Claude', orden: 1, activo: true, usos: 2, deSiempre: true },
      { id: 2, tipo: 'ia', nombre: 'Otra', orden: 2, activo: true, usos: 0, deSiempre: false },
    ]
    vi.stubGlobal('matchMedia', () => ({
      matches: true,
      addEventListener: () => undefined,
      removeEventListener: () => undefined,
    }))
    vi.stubGlobal('fetch', async (url: RequestInfo | URL, init?: RequestInit) => {
      const u = String(url instanceof Request ? url.url : url)
      const metodo = (init?.method ?? 'GET').toUpperCase()
      const json = (c: unknown, status = 200) =>
        new Response(JSON.stringify(c), {
          status,
          headers: { 'Content-Type': 'application/json' },
        })
      if (metodo !== 'GET') {
        pedidos.push({ metodo, url: u, cuerpo: init?.body ? JSON.parse(String(init.body)) : null })
        return falla ? json(falla, 422) : json({ id: 9, message: 'ok' })
      }
      if (u.includes('opciones-solicitud')) return json(opciones)
      if (u.includes('responsables')) return json(responsables)
      return json(datos)
    })
  })
  afterEach(() => vi.unstubAllGlobals())

  const abrir = (pantalla: React.ReactNode) =>
    render(
      <QueryClientProvider
        client={new QueryClient({ defaultOptions: { queries: { retry: false } } })}
      >
        {pantalla}
      </QueryClientProvider>,
    )

  it('reparto: dos casillas seguidas se guardan en orden, sin perder la primera', async () => {
    abrir(<RepartoDeTickets />)
    expect(await screen.findByText('Nadie recibe Aplicaciones.')).toBeTruthy()
    fireEvent.click(screen.getByLabelText('Técnico 1 atiende Aplicaciones'))
    fireEvent.click(screen.getByLabelText('Técnico 1 atiende Hardware'))
    await waitFor(() => expect(pedidos).toHaveLength(2))
    expect(pedidos.map((p) => p.cuerpo)).toEqual([
      { disponible: true, zonas: [], categorias: [1, 2] },
      { disponible: true, zonas: [], categorias: [2] },
    ])
    expect(pedidos[0].url).toContain('/tecnicos/1')
  })

  it('reparto: ahí mismo se elige quién atiende cada módulo de SIGA', async () => {
    datos = base({
      categorias: [categoria(3, 'SIGA', { grupo: 'apps', pregunta: 'modulo_siga' })],
      modulos: [{ id: 4, nombre: 'Almacén', estado: true, ticketsCount: 0, responsables: [] }],
    })
    abrir(<RepartoDeTickets />)
    fireEvent.click(await screen.findByLabelText('Quién recibe Almacén'))
    fireEvent.click(await screen.findByLabelText('Técnico 2'))
    await waitFor(() => expect(pedidos).toHaveLength(1))
    expect(pedidos[0].url).toContain('/modulos-siga/4')
    expect(pedidos[0].cuerpo).toEqual({ nombre: 'Almacén', estado: true, responsables: [2] })
  })

  it('reparto: si el servidor no lo acepta, la casilla vuelve a como estaba', async () => {
    falla = { message: 'No se pudo', errors: {} }
    abrir(<RepartoDeTickets />)
    const casilla = (await screen.findByLabelText(
      'Técnico 1 atiende Aplicaciones',
    )) as HTMLInputElement
    fireEvent.click(casilla)
    await waitFor(() => expect(pedidos).toHaveLength(1))
    await waitFor(() => expect(casilla.checked).toBe(false))
  })

  it('una app nueva responsable conserva su plataforma, orden y descripción', async () => {
    abierto.id = 2
    abrir(<CategoriasDeTickets />)
    fireEvent.click(await screen.findByRole('button', { name: 'Aplicaciones (1)' }))
    fireEvent.click(screen.getByLabelText('Quién recibe App 5'))
    fireEvent.click(await screen.findByLabelText('Técnico 2'))
    await waitFor(() => expect(pedidos).toHaveLength(1))
    expect(pedidos[0]).toMatchObject({
      metodo: 'PUT',
      cuerpo: {
        nombre: 'App 5',
        descripcion: 'La intranet',
        plataforma: 'ambas',
        orden: 7,
        estado: true,
        responsables: [2],
      },
    })
  })

  it('una categoría nueva va al final de su grupo', async () => {
    abierto.id = 'nuevo'
    abrir(<CategoriasDeTickets />)
    fireEvent.change(await screen.findByLabelText('Nombre'), { target: { value: ' Correo ' } })
    fireEvent.click(screen.getByRole('button', { name: 'Crear' }))
    await waitFor(() => expect(pedidos).toHaveLength(1))
    expect(pedidos[0].cuerpo).toMatchObject({
      nombre: 'Correo',
      grupo: 'soporte',
      pregunta: null,
      orden: 2,
      estado: true,
    })
  })

  it('tiempos: de lo más urgente a lo menos; no deja guardar si se cruzan', async () => {
    abrir(<TiemposDeAtencion />)
    const respuestas = await screen.findAllByLabelText('Primera respuesta')
    expect(respuestas.map((r) => (r as HTMLInputElement).value)).toEqual(['1', '24'])
    const guardar = screen.getByRole('button', { name: 'Guardar tiempos' }) as HTMLButtonElement
    fireEvent.change(respuestas[0], { target: { value: '5' } })
    expect(screen.getByRole('alert').textContent).toContain('antes')
    expect(guardar.disabled).toBe(true)
    fireEvent.change(respuestas[0], { target: { value: '2' } })
    fireEvent.click(guardar)
    await waitFor(() => expect(pedidos).toHaveLength(1))
    expect(pedidos[0].cuerpo).toEqual({
      slas: [
        { prioridad: 'critica', horasRespuesta: 2, horasResolucion: 4 },
        { prioridad: 'baja', horasRespuesta: 24, horasResolucion: 72 },
      ],
    })
  })

  it('solicitudes: si el suplente pasa a responsable, deja de ser suplente', async () => {
    abrir(<QuienAtiendeSolicitudes />)
    const responsable = await screen.findByLabelText('Responsable')
    fireEvent.keyDown(responsable, { key: 'ArrowDown' })
    fireEvent.click(await screen.findByRole('option', { name: 'Técnico 2' }))
    await waitFor(() => expect(pedidos).toHaveLength(1))
    expect(pedidos[0]).toMatchObject({
      metodo: 'PUT',
      cuerpo: [{ bloque: 'siga', responsableId: 2, suplenteId: null }],
    })
  })

  it('pedidos: solo se elimina lo que nadie pidió y no es de siempre; el nombre se cambia ahí', async () => {
    abrir(<OpcionesDeSolicitud />)
    const ia = within(await screen.findByRole('region', { name: 'Cuentas de IA' }))
    expect(ia.queryByLabelText('Eliminar Claude')).toBeNull()
    expect(ia.getByLabelText('Eliminar Otra')).toBeTruthy()
    const nombre = ia.getByLabelText('Nombre de Otra')
    fireEvent.change(nombre, { target: { value: 'Gemini' } })
    fireEvent.blur(nombre)
    await waitFor(() => expect(pedidos).toHaveLength(1))
    expect(pedidos[0].cuerpo).toEqual({ nombre: 'Gemini', orden: 2, activo: true })
  })
})
