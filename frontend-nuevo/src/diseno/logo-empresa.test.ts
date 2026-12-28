import { expect, it } from 'vitest'
import { logoDeEmpresa } from './logo-empresa'

it('usa el logo registrado; si no, el que viene con el sistema; si no hay, ninguno', () => {
  const registrados = [{ nombre: 'OCEANO SEAFOOD S.A.', logo: '/api/publico/empresas/11/logo?v=1' }]
  expect(logoDeEmpresa('OCEANO SEAFOOD S.A.', registrados)).toBe(
    '/api/publico/empresas/11/logo?v=1',
  )
  expect(logoDeEmpresa('PLX LOGISTICS S.A.C.', registrados)).toBe('/images/logos/plx.png')
  expect(logoDeEmpresa('FT LEASING', registrados)).toBeNull()
})
