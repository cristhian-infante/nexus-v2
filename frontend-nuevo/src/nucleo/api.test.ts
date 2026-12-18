import { ErrorApi } from './api'

describe('ErrorApi', () => {
  it('toma el primer mensaje de cada campo en una validación (422)', async () => {
    const cuerpo = {
      message: 'Revisa los datos.',
      errors: { serie: ['La serie ya existe.', 'otro'] },
    }
    const error = await ErrorApi.desdeRespuesta(
      new Response(JSON.stringify(cuerpo), { status: 422 }),
    )
    expect(error.estado).toBe(422)
    expect(error.message).toBe('Revisa los datos.')
    expect(error.errores).toEqual({ serie: 'La serie ya existe.' })
  })

  it('explica el error cuando el servidor no manda mensaje', async () => {
    const error = await ErrorApi.desdeRespuesta(new Response('', { status: 503 }))
    expect(error.message).toContain('actualizando')
  })
})
