import { describe, expect, it, vi } from 'vitest'
import { calcularAcciones } from './acciones'
import type { DetalleEquipo } from './modelo'

const equipo = (cambios: Partial<DetalleEquipo>) =>
  ({
    id: 1,
    etiqueta: 'OSFLAP0001',
    estado: 'DISPONIBLE',
    estadosSiguientes: ['RESERVADO', 'EN_MANTENIMIENTO', 'INOPERATIVO', 'INACTIVO'],
    enGarantia: false,
    asignacionActual: null,
    ...cambios,
  }) as DetalleEquipo

const TODOS = [
  'inventario.equipos.cambiar-estado',
  'inventario.equipos.editar',
  'inventario.equipos.eliminar',
  'inventario.equipos.dar-baja',
  'inventario.equipos.vender',
  'inventario.asignaciones.asignar',
  'inventario.asignaciones.devolver',
  'soporte.tickets.atender',
]

function acciones(e: DetalleEquipo, permisos = TODOS) {
  const { principales, grupos } = calcularAcciones(e, (p) => permisos.includes(p), vi.fn(), {
    registrarSoporte: vi.fn(),
    eliminar: vi.fn(),
  })
  const menu = Object.fromEntries(grupos.flatMap((g) => g.acciones).map((a) => [a.id, a.motivo]))
  return { principales: principales.map((a) => a.id), menu }
}

describe('acciones del equipo', () => {
  it('un equipo disponible se asigna, y se puede reservar y vender', () => {
    const { principales, menu } = acciones(equipo({}))
    expect(principales).toEqual(['asignar'])
    expect(menu.reservar).toBeNull()
    expect(menu.vender).toBeNull()
    expect(menu.baja).toBeNull()
    expect(menu.editar).toBeNull()
  })

  it('con persona: transferir y devolver; vender y dar de baja dicen por qué no', () => {
    const { principales, menu } = acciones(
      equipo({
        estado: 'ASIGNADO',
        estadosSiguientes: [],
        asignacionActual: { id: 9, persona: 'Ana Ruiz', dni: '1', desde: '2026-01-01' },
      }),
    )
    expect(principales).toEqual(['transferir', 'devolver'])
    expect(menu.vender).toBe('Primero devuélvelo: está con Ana Ruiz')
    expect(menu.baja).toBe('Primero devuélvelo')
    expect(menu.reservar).toBe('Solo equipos disponibles')
  })

  it('inoperativo: la principal es enviar a garantía; en garantía no hay principal', () => {
    expect(acciones(equipo({ estado: 'INOPERATIVO' })).principales).toEqual(['garantia-principal'])
    const enGarantia = acciones(equipo({ estado: 'EN_REPARACION', enGarantia: true }))
    expect(enGarantia.principales).toEqual([])
    expect(enGarantia.menu.garantia).toBe('Ya tiene un caso abierto con el proveedor')
    expect(enGarantia.menu.estado).toBe('Primero cierra la garantía en curso')
  })

  it('sin permiso, la acción no aparece', () => {
    const { principales, menu } = acciones(equipo({}), ['inventario.equipos.editar'])
    expect(principales).toEqual([])
    expect(Object.keys(menu)).toEqual(['editar', 'ubicacion', 'etiqueta'])
  })
})
