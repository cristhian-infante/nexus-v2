import { afterEach, beforeEach, expect, it, vi } from 'vitest'

const responde = (estado: number) =>
  vi.stubGlobal(
    'fetch',
    vi.fn(() => Promise.resolve(new Response('{"nombre":"ORVEX"}', { status: estado }))),
  )
/** Como al abrir la página: el módulo empieza de cero */
const alAbrir = async () => {
  vi.resetModules()
  return import('./marca')
}

beforeEach(() => localStorage.clear())
afterEach(() => vi.unstubAllGlobals())

it('una respuesta de antes, sin descripción, no pone la descripción como eslogan', async () => {
  const marca = await alAbrir()
  marca.fijarMarca({ nombre: 'ORVEX', eslogan: 'Equipos y actas.' })
  expect(marca.esloganApp()).toBe('Todo conectado. Todo respaldado.')
})

it('con el servidor caído usa el último nombre que dio, y si nunca respondió ninguno', async () => {
  responde(502)
  let marca = await alAbrir()
  await marca.cargarMarca()
  expect(marca.nombreApp()).toBe('El sistema')

  responde(200)
  await marca.asegurarMarca()
  expect(marca.nombreApp()).toBe('ORVEX')

  responde(502)
  marca = await alAbrir()
  await marca.cargarMarca()
  expect(marca.nombreApp()).toBe('ORVEX')
})
