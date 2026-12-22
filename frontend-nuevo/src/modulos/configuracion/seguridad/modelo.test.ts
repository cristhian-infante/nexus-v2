import { describe, expect, it } from 'vitest'
import {
  agruparPermisos,
  cambiosDePermisos,
  equipoDe,
  filtrarGrupos,
  validarBusquedaSeguridad,
} from './modelo'

const permisos = [
  { id: 1, nombre: 'inventario.lineas.devolver' },
  { id: 2, nombre: 'inventario.lineas.ver' },
  { id: 3, nombre: 'reportes.ver' },
  { id: 4, nombre: 'seguridad.auditoria.ver' },
]

describe('seguridad', () => {
  it('agrupa los permisos por módulo, con ver primero y sin perder los de dos partes', () => {
    const grupos = agruparPermisos(permisos)
    expect(grupos.map((g) => `${g.modulo} › ${g.titulo}`)).toEqual([
      'Inventario › Líneas móviles',
      'Reportes › General',
      'Seguridad › Auditoría',
    ])
    expect(grupos[0].acciones.map((a) => a.titulo)).toEqual(['Ver', 'Devolver'])
    expect(grupos.flatMap((g) => g.acciones)).toHaveLength(permisos.length)
  })

  it('busca un permiso sin importar tildes ni el orden de las palabras', () => {
    const ids = (texto: string) =>
      filtrarGrupos(agruparPermisos(permisos), texto).flatMap((g) => g.acciones.map((a) => a.id))
    expect(ids('DEVOLVER')).toEqual([1])
    expect(ids('ver lineas')).toEqual([2, 1])
    expect(ids('auditoria')).toEqual([4])
    expect(ids('nada')).toEqual([])
  })

  it('dice qué se agrega y qué se quita', () => {
    expect(cambiosDePermisos([1, 2], new Set([2, 3]))).toEqual({ agrega: [3], quita: [1] })
    expect(cambiosDePermisos([1, 2], new Set([2, 1]))).toEqual({ agrega: [], quita: [] })
  })

  it('lee la URL: 0 es Sistema y lo raro se ignora', () => {
    const b = validarBusquedaSeguridad({ p: 'auditoria', usuario: 0, desde: 'ayer', pagina: 3 })
    expect(b).toMatchObject({ p: 'auditoria', usuario: 0, desde: undefined, pagina: 3 })
    expect(validarBusquedaSeguridad({ p: 'x', usuario: '', r: '-1' })).toMatchObject({
      p: undefined,
      usuario: undefined,
      r: undefined,
    })
  })

  it('reconoce el equipo de un movimiento', () => {
    expect(equipoDe({ enlace: '/inventario/equipos/OSFLAP0124' })).toBe('OSFLAP0124')
    expect(equipoDe({ enlace: '/inventario/actas/3' })).toBeNull()
    expect(equipoDe({ enlace: null })).toBeNull()
  })
})
