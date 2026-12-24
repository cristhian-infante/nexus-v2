import { expect, it } from 'vitest'
import { scriptPrincipal } from './service-worker'

it('reconoce el archivo principal de la página publicada, que cambia con cada versión', () => {
  const pagina = (script: string) =>
    `<head><script type="module" crossorigin src="${script}"></script></head>`
  expect(scriptPrincipal(pagina('/assets/index-AB12cd34.js'))).toBe('/assets/index-AB12cd34.js')
  expect(scriptPrincipal('<body>Bad gateway</body>')).toBeNull()
})
