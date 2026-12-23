import { useState } from 'react'
import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { act, fireEvent, render, screen, waitFor, within } from '@testing-library/react'
import { afterEach, beforeEach, expect, it, vi } from 'vitest'
import { EditorDeFormatos } from './formatos'
import { avanzar, deshacer, iniciar, rehacer } from './historial'
import {
  agregarFirma,
  borradorDe,
  iguales,
  llevarFirma,
  mover,
  porCompletar,
  requisitos,
  siguienteVersion,
  type DetalleDeFormato,
  type Proceso,
} from './modelo'
import { aHtml, aTexto } from './texto'

const PROCESO: Proceso = {
  clave: 'entrega',
  nombre: 'Al entregar un equipo',
  datos: [
    { nombre: 'Persona', datos: { nombre: 'Nombre', dni: 'DNI' } },
    { nombre: 'Equipo', datos: { marca: 'Marca', serie: 'Serie' } },
  ],
  firmas: { ti: 'Quien entrega (TI)', persona: 'Quien recibe', huella: 'Huella dactilar' },
  tablas: {},
  lista: true,
  fotos: false,
  requisitos: [
    { nombre: 'La serie del equipo', sirven: ['dato:serie'] },
    { nombre: 'La firma de quien recibe', sirven: ['firma:persona'] },
  ],
}

const ENTREGA: DetalleDeFormato = {
  clave: 'entrega',
  grupo: 'Actas',
  nombre: 'Entrega de equipo',
  excel: false,
  codigoObligatorio: true,
  propio: false,
  equipos: 'TODOS',
  estado: 'EN_USO',
  reemplaza: null,
  archivable: false,
  versionId: 0,
  codigo: 'OSFC-TI-FT-04',
  version: '06',
  aprobacion: '2022-05-17',
  titulo: 'ENTREGA',
  logo: null,
  logoImagen: 'data:image/png;base64,AA==',
  contenido: {
    encabezadoEnCadaHoja: false,
    bloques: [
      { tipo: 'parrafo', texto: 'Yo, {nombre}, recibo el equipo.', alineacion: 'justificado' },
      { tipo: 'datos', texto: 'Datos', filas: [{ etiqueta: 'Serie:', dato: 'serie' }] },
      { tipo: 'lista', texto: 'Check list', puntos: ['Office', 'VPN'] },
      {
        tipo: 'firmas',
        firmas: [
          { quien: 'ti', texto: 'Entregado por:', lugar: 0 },
          { quien: 'persona', texto: 'Recibido por:', lugar: 2 },
        ],
      },
    ],
  },
  proceso: PROCESO,
  borrador: null,
  versiones: [
    {
      id: 0,
      version: '06',
      codigo: 'OSFC-TI-FT-04',
      aprobacion: '2022-05-17',
      nota: 'La versión de origen',
      publicadoPor: null,
      desde: null,
    },
  ],
}
const CELULARES: DetalleDeFormato = {
  ...ENTREGA,
  clave: 'propio-1',
  nombre: 'Entrega de celulares',
  propio: true,
  equipos: 'MOVIL',
  estado: 'BORRADOR',
  version: '',
  aprobacion: null,
  borrador: {
    ...borradorDe(ENTREGA),
    desde: 0,
    guardadoPor: 'Ana',
    guardadoEn: '2026-12-23T10:00:00',
  },
  versiones: [],
}
const VACACIONES: DetalleDeFormato = {
  ...ENTREGA,
  clave: 'vacaciones',
  grupo: 'De otras áreas',
  nombre: 'Vacaciones (RR.HH.)',
  excel: true,
  proceso: null,
  codigo: 'OSF-RH-FT-34',
  version: '02',
}
const HTML = '<html><body><p>Yo</p></body></html>'

let pedidos: { metodo: string; url: string; cuerpo: any }[]
let completo: boolean

beforeEach(() => {
  pedidos = []
  completo = false
  vi.stubGlobal('matchMedia', () => ({
    matches: true,
    addEventListener() {},
    removeEventListener() {},
  }))
  vi.stubGlobal('fetch', (url: string, opciones?: RequestInit) => {
    const cuerpo =
      typeof opciones?.body === 'string' ? JSON.parse(opciones.body) : (opciones?.body ?? null)
    const metodo = opciones?.method ?? 'GET'
    if (metodo !== 'GET') pedidos.push({ metodo, url, cuerpo })
    if (metodo === 'DELETE') return Promise.resolve(new Response(null, { status: 204 }))
    const datos = url.endsWith('/formatos')
      ? metodo === 'POST'
        ? CELULARES
        : [ENTREGA, CELULARES, VACACIONES]
      : url.endsWith('/procesos')
        ? [{ clave: 'entrega', nombre: PROCESO.nombre }]
        : url.includes('/vista')
          ? { html: HTML }
          : url.endsWith('/borrador')
            ? { ...ENTREGA, borrador: { ...cuerpo, logoImagen: '', guardadoPor: 'Ana' } }
            : url.endsWith('/revisar')
              ? {
                  codigo: 'OSF-RH-FT-34',
                  version: '03',
                  aprobacion: '2026-12-20',
                  completo,
                  html: completo ? HTML : null,
                  lugares: [
                    {
                      nombre: 'Firma del gerente',
                      encontrado: completo,
                      ayuda: 'Revisa el rótulo.',
                    },
                  ],
                }
              : url.endsWith('/versiones')
                ? { ...ENTREGA, versionId: 7, version: '07', contenido: cuerpo.contenido }
                : url.endsWith('/vacaciones')
                  ? VACACIONES
                  : url.endsWith('/propio-1')
                    ? CELULARES
                    : ENTREGA
    return Promise.resolve(new Response(JSON.stringify(datos)))
  })
})
afterEach(() => vi.unstubAllGlobals())

function Pantalla() {
  const [f, setF] = useState<string>()
  return <EditorDeFormatos elegido={f} alElegir={setF} />
}

const montar = () =>
  render(
    <QueryClientProvider
      client={new QueryClient({ defaultOptions: { queries: { retry: false } } })}
    >
      <Pantalla />
    </QueryClientProvider>,
  )

const escribir = (caja: HTMLElement, texto: string) => {
  caja.textContent = texto
  fireEvent.input(caja)
}
const enviado = (final: string) => pedidos.find((p) => p.url.endsWith(final))?.cuerpo

it('lo escrito en la hoja va y vuelve al texto que se guarda', () => {
  const nombres = { nombre: 'Nombre' }
  const caja = document.createElement('div')
  const texto = 'Yo, **{nombre}** <de> aquí\ny {apodo}'
  caja.innerHTML = aHtml(texto, nombres)
  expect(caja.querySelector('b [data-dato=nombre]')?.textContent).toBe('Nombre')
  expect(aTexto(caja)).toBe(texto)
  caja.innerHTML = 'uno<div>dos&nbsp;<strong>tres</strong></div><br>'
  expect(aTexto(caja)).toBe('uno\ndos **tres**\n')
})

it('mueve bloques, lleva firmas a otro lugar y dice qué falta', () => {
  expect(mover(['a', 'b', 'c'], 0, 2)).toEqual(['b', 'a', 'c'])
  expect(mover(['a', 'b', 'c'], 2, 0)).toEqual(['c', 'a', 'b'])

  const firmas = ENTREGA.contenido.bloques[3].firmas!
  expect(llevarFirma(firmas, 0, 4).map((f) => f.lugar)).toEqual([4, 2])
  // Si ya hay otra en ese lugar, se intercambian
  expect(llevarFirma(firmas, 0, 2).map((f) => f.lugar)).toEqual([2, 0])
  expect(agregarFirma(PROCESO, firmas).at(-1)).toEqual({ quien: 'huella', texto: '', lugar: 1 })

  expect(requisitos(PROCESO, ENTREGA.contenido).every((r) => r.listo)).toBe(true)
  const sinFirmas = { ...ENTREGA.contenido, bloques: ENTREGA.contenido.bloques.slice(0, 3) }
  expect(requisitos(PROCESO, sinFirmas).filter((r) => !r.listo)).toHaveLength(1)
  expect(porCompletar(ENTREGA.contenido)).toBeNull()
  expect(
    porCompletar({ encabezadoEnCadaHoja: false, bloques: [{ tipo: 'lista', puntos: ['a', 'a'] }] })
      ?.motivo,
  ).toContain('iguales')

  expect(siguienteVersion('09')).toBe('10')
  // El servidor devuelve las claves en otro orden y con lo que no se usa en null
  const actual = borradorDe(ENTREGA)
  const [parrafo, ...resto] = actual.contenido.bloques
  const { tipo, ...demas } = parrafo
  const devuelto = { ...demas, media: null, tipo } as unknown as typeof parrafo
  expect(
    iguales(actual, {
      ...actual,
      contenido: { ...actual.contenido, bloques: [devuelto, ...resto] },
    }),
  ).toBe(true)
})

it('lo escrito de corrido se deshace de una vez', () => {
  let h = iniciar('')
  h = avanzar(h, 'a', 'x')
  h = avanzar(h, 'ab', 'x')
  h = avanzar(h, 'ab!')
  h = deshacer(h)
  expect(h.presente).toBe('ab')
  h = deshacer(h)
  expect(h.presente).toBe('')
  expect(rehacer(h).presente).toBe('ab')
})

it('cambia la hoja, la guarda como borrador y publica la versión siguiente', async () => {
  montar()
  const publicar = await screen.findByRole('button', { name: 'Publicar versión' })
  const parrafo = await screen.findByRole('textbox', { name: 'Párrafo' })
  expect(publicar).toHaveProperty('disabled', true)

  escribir(parrafo, 'Recibo el equipo.')
  fireEvent.click(screen.getByRole('button', { name: 'Guardar borrador' }))
  await waitFor(() =>
    expect(enviado('/borrador')?.contenido.bloques[0].texto).toBe('Recibo el equipo.'),
  )
  await waitFor(() => expect(screen.queryByRole('button', { name: 'Guardar borrador' })).toBeNull())

  // Un punto más en el check list
  fireEvent.mouseDown(screen.getByRole('region', { name: 'Check list' }))
  fireEvent.click(screen.getByRole('button', { name: 'Agregar punto' }))
  fireEvent.change(screen.getByLabelText('Punto 3 en el panel'), { target: { value: 'OneDrive' } })
  expect(screen.getByRole('textbox', { name: 'Punto 3' }).textContent).toBe('OneDrive')

  fireEvent.click(publicar)
  const dialogo = within(await screen.findByRole('dialog'))
  fireEvent.change(dialogo.getByLabelText('Qué cambió'), { target: { value: 'OneDrive' } })
  fireEvent.click(dialogo.getByRole('button', { name: 'Publicar versión 07' }))
  await waitFor(() => expect(screen.queryByRole('dialog')).toBeNull())
  expect(enviado('/versiones')).toMatchObject({ version: '07', nota: 'OneDrive', desde: 0 })
  expect(enviado('/versiones').contenido.bloques[2].puntos).toEqual(['Office', 'VPN', 'OneDrive'])
})

it('pone cada firma donde se elige y avisa si falta una obligatoria', async () => {
  montar()
  await screen.findByRole('textbox', { name: 'Párrafo' })
  fireEvent.mouseDown(screen.getByRole('region', { name: 'Firmas' }))
  const posicion = within(screen.getByRole('group', { name: 'Posición de la firma 2' }))
  fireEvent.click(posicion.getByRole('button', { name: 'Abajo centro' }))
  expect(screen.getByRole('textbox', { name: 'Texto de la firma abajo centro' }).textContent).toBe(
    'Recibido por:',
  )

  fireEvent.click(screen.getByRole('button', { name: 'Quitar la firma 2' }))
  fireEvent.click(screen.getByRole('button', { name: 'Publicar versión' }))
  expect(screen.getByRole('alert').textContent).toContain('La firma de quien recibe')
  expect(screen.queryByRole('dialog')).toBeNull()

  // Se deshace paso a paso hasta quedar como estaba
  fireEvent.click(screen.getByRole('button', { name: 'Deshacer' }))
  fireEvent.click(screen.getByRole('button', { name: 'Deshacer' }))
  expect(screen.getByRole('button', { name: 'Publicar versión' })).toHaveProperty('disabled', true)
})

it('agrega, mueve y quita bloques, y conserva lo cambiado al ver otro formato', async () => {
  montar()
  await screen.findByRole('textbox', { name: 'Párrafo' })
  const orden = () =>
    screen
      .getAllByRole('region')
      .map((r) => r.getAttribute('aria-label'))
      .filter((n) => n !== 'Este formato debe llevar')

  // Sin nada elegido, antes de las firmas
  fireEvent.click(screen.getByRole('button', { name: 'Subtítulo' }))
  expect(orden()).toEqual([
    'Encabezado',
    'Párrafo',
    'Tabla de datos',
    'Check list',
    'Subtítulo',
    'Firmas',
  ])
  fireEvent.click(screen.getByRole('button', { name: 'Subir' }))
  expect(orden().slice(3)).toEqual(['Subtítulo', 'Check list', 'Firmas'])
  fireEvent.click(screen.getByRole('button', { name: 'Quitar' }))
  fireEvent.mouseDown(screen.getByRole('region', { name: 'Check list' }))
  fireEvent.click(screen.getByRole('button', { name: 'Quitar' }))
  expect(orden()).toEqual(['Encabezado', 'Párrafo', 'Tabla de datos', 'Firmas'])

  fireEvent.click(screen.getByRole('button', { name: /Vacaciones/ }))
  await screen.findByText('Subir el Excel nuevo')
  fireEvent.click(screen.getByRole('button', { name: /Entrega de equipo/ }))
  await screen.findByRole('textbox', { name: 'Párrafo' })
  expect(orden()).toEqual(['Encabezado', 'Párrafo', 'Tabla de datos', 'Firmas'])
})

it('inserta un dato donde está el cursor', async () => {
  montar()
  const parrafo = await screen.findByRole('textbox', { name: 'Párrafo' })
  fireEvent.mouseDown(screen.getByRole('region', { name: 'Párrafo' }))
  act(() => {
    const rango = document.createRange()
    rango.setStart(parrafo.firstChild!, 0)
    window.getSelection()?.removeAllRanges()
    window.getSelection()?.addRange(rango)
    document.dispatchEvent(new Event('selectionchange'))
  })
  fireEvent.click(screen.getByRole('button', { name: 'DNI' }))
  expect(aTexto(parrafo)).toBe('{dni} Yo, {nombre}, recibo el equipo.')
  fireEvent.click(screen.getByRole('button', { name: 'Guardar borrador' }))
  await waitFor(() =>
    expect(enviado('/borrador')?.contenido.bloques[0].texto).toMatch(/^\{dni\} Yo/),
  )
})

it('crea un formato propio como borrador y lo elimina si nunca se publicó', async () => {
  montar()
  fireEvent.click(await screen.findByRole('button', { name: 'Nuevo formato' }))
  const nuevo = within(await screen.findByRole('dialog'))
  fireEvent.change(nuevo.getByLabelText('Nombre'), { target: { value: 'Entrega de celulares' } })
  fireEvent.click(nuevo.getByRole('button', { name: 'Crear borrador' }))
  await waitFor(() =>
    expect(enviado('/formatos')).toEqual({
      nombre: 'Entrega de celulares',
      proceso: 'entrega',
      equipos: 'TODOS',
      copiaDe: null,
    }),
  )

  await screen.findByRole('heading', { name: 'Entrega de celulares' })
  // Solo se puede ver con un celular
  expect(screen.queryByRole('button', { name: 'Ver con laptop' })).toBeNull()
  fireEvent.keyDown(screen.getByRole('button', { name: 'Más opciones del formato' }), {
    key: 'Enter',
  })
  fireEvent.click(await screen.findByRole('menuitem', { name: 'Eliminar borrador' }))
  fireEvent.click(await screen.findByRole('button', { name: 'Eliminar' }))
  await waitFor(() =>
    expect(pedidos.some((p) => p.metodo === 'DELETE' && p.url.endsWith('/propio-1'))).toBe(true),
  )
})

it('el Excel de RR.HH. solo se puede usar si tiene lugar para cada dato', async () => {
  montar()
  fireEvent.click(await screen.findByRole('button', { name: /Vacaciones/ }))
  const subir = async () =>
    fireEvent.change(await screen.findByLabelText('Excel nuevo'), {
      target: { files: [new File(['x'], 'nuevo.xlsx')] },
    })

  await subir()
  await screen.findByText(/No se encontró dónde va. Revisa el rótulo./)
  expect(screen.queryByRole('button', { name: 'Usar este Excel' })).toBeNull()

  completo = true
  await subir()
  fireEvent.click(await screen.findByRole('button', { name: 'Usar este Excel' }))
  // Propone lo que dice la hoja
  expect(await screen.findByLabelText<HTMLInputElement>('Versión')).toHaveProperty('value', '03')
  expect(screen.getByLabelText<HTMLInputElement>('Fecha de aprobación').value).toBe('2026-12-20')
})
