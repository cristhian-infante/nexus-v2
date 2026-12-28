import { describe, expect, it } from 'vitest'
import { estadoDeFirma } from './firmas-modelo'
import { estadoDelUsuario, iniciales, rolesAGuardar, type FilaDirectorio } from './personas-modelo'
import { catalogoDe, catalogosVisibles, opcionesDe, validarBusquedaCatalogos } from './definiciones'

describe('catálogos', () => {
  it('la URL solo acepta catálogos que existen, páginas mayores que 1 y un id o "nuevo"', () => {
    expect(
      validarBusquedaCatalogos({ c: 'modelos', pagina: '3', id: '12', papelera: 'true' }),
    ).toEqual({
      c: 'modelos',
      q: undefined,
      pagina: 3,
      id: 12,
      papelera: true,
    })
    expect(validarBusquedaCatalogos({ c: 'otro', pagina: '1', id: 'nuevo' })).toEqual({
      c: undefined,
      q: undefined,
      pagina: undefined,
      id: 'nuevo',
      papelera: undefined,
    })
  })

  it('cada uno sale solo con su permiso de ver', () => {
    const permisos = new Set(['inventario.sedes.ver', 'inventario.firmas-usuarios.ver'])
    expect(catalogosVisibles((p) => permisos.has(p)).map((c) => c.clave)).toEqual([
      'sedes',
      'firmas',
    ])
  })

  it('los de Soporte y Solicitudes salen con su propio permiso', () => {
    const conUno = (permiso: string) => catalogosVisibles((p) => p === permiso).map((c) => c.clave)
    expect(conUno('soporte.catalogos.gestionar')).toEqual([
      'reportar',
      'reparto',
      'tiempos',
      'remoto',
      'pedidos',
    ])
    expect(conUno('soporte.solicitudes.configurar')).toEqual(['atienden'])
    expect(conUno('soporte.tickets.ver-todos')).toEqual(['respuestas'])
  })

  it('las opciones salen de la respuesta o de una de sus listas', () => {
    expect(opcionesDe({ api: '/x' }, [{ id: 4, nombre: 'Laptop' }])).toEqual([
      { valor: '4', titulo: 'Laptop' },
    ])
    expect(
      opcionesDe({ api: '/x', clave: 'empresas' }, { empresas: [{ id: 1, nombre: 'OSF' }] }),
    ).toEqual([{ valor: '1', titulo: 'OSF' }])
    expect(opcionesDe({ api: '/x', clave: 'empresas' }, undefined)).toEqual([])
  })

  it('los fabricantes son los que hacen el tipo elegido, más el que ya tenía', () => {
    const lista = [
      { id: 1, nombre: 'Alcatel', tipoActivos: [{ id: 15 }] },
      { id: 2, nombre: 'Lenovo', tipoActivos: [{ id: 12 }, { id: 13 }] },
    ]
    const segun = { de: 'tipoActivos', elegido: '12', actual: '' }
    expect(opcionesDe({ api: '/x' }, lista, segun).map((o) => o.titulo)).toEqual(['Lenovo'])
    expect(opcionesDe({ api: '/x' }, lista, { ...segun, actual: '1' })).toHaveLength(2)
  })

  it('un modelo se envía con números y sin moneda si no tiene precio', () => {
    const modelos = catalogoDe('modelos')!
    const fila = {
      id: 7,
      nombre: 'V15',
      tipoActivo: { id: 2, nombre: 'Laptop' },
      fabricante: { id: 3, nombre: 'Lenovo' },
      ramGb: 16,
      precioReposicion: null,
    }
    const valores = modelos.valores(fila)
    expect(valores).toMatchObject({ tipoActivoId: '2', fabricanteId: '3', ramGb: 16 })
    expect(modelos.datos!({ ...valores, ssdGb: '512', precioReposicion: '' })).toMatchObject({
      tipoActivoId: 2,
      fabricanteId: 3,
      ssdGb: 512,
      precioReposicion: null,
      monedaReposicion: null,
      cpu: null,
    })
  })

  it('un fabricante envía los ids de lo que fabrica', () => {
    const fabricantes = catalogoDe('fabricantes')!
    const valores = fabricantes.valores({
      id: 1,
      nombre: 'HP',
      tipoActivos: [{ id: 2 }, { id: 5 }],
    })
    expect(fabricantes.datos!(valores)).toEqual({ nombre: 'HP', tipoActivos: [2, 5] })
  })

  it('lo que está en uso dice cuánto (y con eso no se elimina)', () => {
    const sedes = catalogoDe('sedes')!
    expect(sedes.uso!({ id: 1, equipos: 1, personas: 0 })).toEqual({
      texto: '1 equipo · 0 personas',
      cantidad: 1,
    })
  })

  it('la firma de un técnico: sin firma, inactiva o activa', () => {
    const tecnico = { userId: 1, nombre: 'A', correo: null, cargo: null }
    expect(estadoDeFirma({ ...tecnico, firmaId: null, activa: false })).toBe('sin')
    expect(estadoDeFirma({ ...tecnico, firmaId: 3, activa: false })).toBe('inactiva')
    expect(estadoDeFirma({ ...tecnico, firmaId: 3, activa: true })).toBe('activa')
  })

  it('personas y usuarios: cómo se marca cada fila y sus iniciales', () => {
    const base = {
      tipo: 'PERSONA',
      usuarioId: null,
      usuarioActivo: null,
    } as unknown as FilaDirectorio
    expect(estadoDelUsuario(base)).toBe('sin')
    expect(estadoDelUsuario({ ...base, usuarioId: 4, usuarioActivo: true })).toBe('activo')
    expect(estadoDelUsuario({ ...base, usuarioId: 4, usuarioActivo: false })).toBe('inactivo')
    expect(estadoDelUsuario({ ...base, tipo: 'USUARIO' })).toBe('sinPersona')
    expect(iniciales('Quispe Rojas, Rosa')).toBe('QR')
  })

  it('los roles que no se pueden dar quedan como estaban al guardar', () => {
    const todos = [
      { id: 1, nombre: 'Admin', asignable: false },
      { id: 2, nombre: 'Técnico', asignable: true },
      { id: 3, nombre: 'Usuario', asignable: true },
    ]
    // Tenía Admin y Técnico; quien edita marca Usuario, quita Técnico e intenta quitar Admin
    expect(rolesAGuardar(todos, [1, 2], [3])).toEqual([1, 3])
  })
})
