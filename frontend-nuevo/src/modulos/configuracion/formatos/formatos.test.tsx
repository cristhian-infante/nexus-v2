import { useState } from 'react'
import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { fireEvent, render, screen, waitFor, within } from '@testing-library/react'
import { afterEach, beforeEach, expect, it, vi } from 'vitest'
import { EditorDeFormatos } from './formatos'
import {
  borradorDe,
  errorDeTexto,
  hayCambios,
  siguienteVersion,
  type DetalleDeFormato,
} from './modelo'

const CONSTANCIA: DetalleDeFormato = {
  clave: 'constancia',
  grupo: 'Actas',
  nombre: 'Constancia de entrega',
  excel: false,
  codigoObligatorio: true,
  versionId: 0,
  codigo: 'OSFC-TI-FT-05',
  version: '03',
  aprobacion: '2022-03-30',
  titulo: 'CONSTANCIA',
  logo: null,
  logoImagen: 'data:image/png;base64,AA==',
  textos: [
    {
      clave: 'recibe',
      etiqueta: 'Quién recibe',
      texto: 'Yo, {nombre} con {documento}:',
      corto: false,
      datos: ['nombre', 'documento', 'condicion'],
      obligatorios: ['nombre', 'documento'],
    },
    {
      clave: 'cese',
      etiqueta: 'Si deja la empresa',
      texto: 'En 24 horas.',
      corto: false,
      datos: [],
      obligatorios: [],
    },
  ],
  versiones: [
    {
      id: 0,
      version: '03',
      codigo: 'OSFC-TI-FT-05',
      aprobacion: '2022-03-30',
      nota: 'La versión de origen',
      publicadoPor: null,
      desde: null,
    },
  ],
}
const VACACIONES: DetalleDeFormato = {
  ...CONSTANCIA,
  clave: 'vacaciones',
  grupo: 'De otras áreas',
  nombre: 'Vacaciones (RR.HH.)',
  excel: true,
  codigo: 'OSF-RH-FT-34',
  version: '02',
  textos: [],
}
const HTML =
  '<html><body><p data-texto="recibe">Yo</p><p data-texto="cese">En 24 horas.</p></body></html>'

let pedidos: { url: string; cuerpo: unknown }[]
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
    if (opciones?.method === 'POST') pedidos.push({ url, cuerpo })
    const datos = url.endsWith('/formatos')
      ? [CONSTANCIA, VACACIONES]
      : url.endsWith('/vista')
        ? { html: HTML }
        : url.endsWith('/revisar')
          ? {
              codigo: 'OSF-RH-FT-34',
              version: '03',
              aprobacion: '2026-12-20',
              completo,
              html: completo ? HTML : null,
              lugares: [
                { nombre: 'Firma del gerente', encontrado: completo, ayuda: 'Revisa el rótulo.' },
              ],
            }
          : url.endsWith('/versiones')
            ? { ...CONSTANCIA, versionId: 7, version: '04' }
            : url.endsWith('/vacaciones')
              ? VACACIONES
              : CONSTANCIA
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

it('dice por qué un texto no se puede publicar', () => {
  const recibe = CONSTANCIA.textos[0]
  expect(errorDeTexto(recibe, recibe.texto)).toBeNull()
  expect(errorDeTexto(recibe, ' ')).toBe('No puede quedar vacío.')
  expect(errorDeTexto(recibe, 'Yo, {nombre} {apodo}')).toContain('{apodo} no es un dato')
  expect(errorDeTexto(recibe, 'Yo, {nombre}')).toContain('Falta el dato {documento}')
  expect(siguienteVersion('03')).toBe('04')
  expect(siguienteVersion('09')).toBe('10')
  expect(siguienteVersion('A-1')).toBe('')
  const borrador = borradorDe(CONSTANCIA)
  expect(hayCambios(CONSTANCIA, borrador)).toBe(false)
  expect(hayCambios(CONSTANCIA, { ...borrador, titulo: 'OTRO' })).toBe(true)
})

it('cambia un texto, agrega un dato y publica la versión siguiente', async () => {
  montar()
  const cese = await screen.findByLabelText(/Si deja la empresa/)
  const publicar = screen.getByRole('button', { name: 'Publicar versión' })
  expect(publicar).toHaveProperty('disabled', true)

  fireEvent.change(cese, { target: { value: 'En 48 horas.' } })
  expect(screen.getAllByText('Cambios sin publicar').length).toBeGreaterThan(0)

  const recibe = screen.getByLabelText<HTMLTextAreaElement>(/^Quién recibe/)
  recibe.setSelectionRange(0, 0)
  fireEvent.click(screen.getByRole('button', { name: '+ nuevo o usado' }))
  expect(recibe.value).toBe('{condicion}Yo, {nombre} con {documento}:')

  // La vista previa se pide con lo que se está escribiendo
  await waitFor(() =>
    expect(pedidos.filter((p) => p.url.endsWith('/vista')).at(-1)?.cuerpo).toMatchObject({
      textos: { cese: 'En 48 horas.' },
    }),
  )

  fireEvent.click(publicar)
  const dialogo = within(await screen.findByRole('dialog'))
  const enviar = dialogo.getByRole('button', { name: 'Publicar versión 04' })
  expect(enviar).toHaveProperty('disabled', true)
  fireEvent.change(dialogo.getByLabelText('Qué cambió'), { target: { value: 'Plazo' } })
  fireEvent.click(enviar)
  await waitFor(() => expect(screen.queryByRole('dialog')).toBeNull())
  expect(pedidos.find((p) => p.url.endsWith('/versiones'))?.cuerpo).toMatchObject({
    desde: 0,
    version: '04',
    nota: 'Plazo',
    textos: { cese: 'En 48 horas.' },
  })
  expect(screen.queryByText('Descartar')).toBeNull()
})

it('no deja publicar un documento incompleto y conserva lo escrito al ver otro formato', async () => {
  montar()
  fireEvent.change(await screen.findByLabelText(/Si deja la empresa/), { target: { value: '' } })
  fireEvent.click(screen.getByRole('button', { name: 'Publicar versión' }))
  expect((await screen.findByRole('dialog')).textContent).toContain('No puede quedar vacío.')
  fireEvent.click(screen.getByRole('button', { name: 'Corregir' }))

  fireEvent.click(await screen.findByRole('button', { name: /Vacaciones/ }))
  await screen.findByText('Subir el Excel nuevo')
  fireEvent.click(screen.getByRole('button', { name: /Constancia de entrega/ }))
  expect((await screen.findByLabelText<HTMLTextAreaElement>(/Si deja la empresa/)).value).toBe('')
  expect(pedidos.some((p) => p.url.endsWith('/versiones'))).toBe(false)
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

it('al descartar vuelve a lo publicado, aunque otra persona haya publicado mientras tanto', async () => {
  montar()
  fireEvent.change(await screen.findByLabelText(/Si deja la empresa/), { target: { value: 'Mío' } })
  const original = CONSTANCIA.textos[1].texto
  CONSTANCIA.textos[1].texto = 'En 72 horas.'
  try {
    fireEvent.click(screen.getByRole('button', { name: 'Descartar' }))
    await waitFor(() =>
      expect(screen.getByLabelText<HTMLTextAreaElement>(/Si deja la empresa/).value).toBe(
        'En 72 horas.',
      ),
    )
  } finally {
    CONSTANCIA.textos[1].texto = original
  }
})
