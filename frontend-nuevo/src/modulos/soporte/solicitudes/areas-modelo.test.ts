import { describe, expect, it } from 'vitest'
import { areasDeLaVista, cuentasDeVistas, type FilaArea } from './areas-modelo'

const area = (cambios: Partial<FilaArea>): FilaArea => ({
  id: 1,
  nombre: 'Logística',
  padreId: null,
  padre: null,
  filtroId: null,
  filtro: null,
  jefeId: 10,
  jefe: 'Jorge Medina',
  gerenteId: null,
  gerente: null,
  estado: true,
  solicitudes: 3,
  personas: 5,
  gerenteRrhhSinUsuario: null,
  ...cambios,
})

const AREAS = [
  area({ id: 1 }),
  // Solo con filtro: el filtro no basta, nadie aprueba de verdad
  area({ id: 2, nombre: 'ALMACÉN PT', jefeId: null, jefe: null, filtroId: 7, filtro: 'Fiorella' }),
  // Vacía: sin personas ni solicitudes ni subáreas
  area({ id: 3, nombre: 'Captación', jefeId: null, jefe: null, personas: 0, solicitudes: 0 }),
  // Sin personas, pero con una subárea: no se quita
  area({ id: 4, nombre: 'Operaciones', personas: 0, solicitudes: 0 }),
  area({ id: 5, nombre: 'Operaciones Callao', padreId: 4 }),
  // Desactivada: no cuenta como sin aprobador (ya no recibe solicitudes)
  area({ id: 6, nombre: 'Brokerage', jefeId: null, jefe: null, estado: false }),
]

describe('las vistas de áreas y aprobadores', () => {
  it('cuenta las que no tienen jefe ni gerente, las vacías y las desactivadas', () => {
    expect(cuentasDeVistas(AREAS)).toEqual({
      sin_aprobador: 2,
      todas: 6,
      vacias: 1,
      desactivadas: 1,
    })
    expect(areasDeLaVista(AREAS, 'sin_aprobador').map((a) => a.id)).toEqual([2, 3])
    expect(areasDeLaVista(AREAS, 'vacias').map((a) => a.id)).toEqual([3])
  })

  it('busca sin tildes ni mayúsculas, también por aprobador, y ordena por nombre', () => {
    expect(areasDeLaVista(AREAS, 'todas', 'almacen').map((a) => a.id)).toEqual([2])
    expect(areasDeLaVista(AREAS, 'todas', 'jorge').map((a) => a.nombre)).toEqual([
      'Logística',
      'Operaciones',
      'Operaciones Callao',
    ])
  })
})
