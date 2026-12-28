/**
 * Los catálogos de Administración › Catálogos: cada uno dice su API, sus permisos (inventario.{recurso}.*), cómo se ve
 * una fila y qué campos tiene su formulario. La pantalla es una sola para todos.
 */

import { dinero } from '@/modulos/inventario/lineas/modelo'
import { fecha } from '@/nucleo/formato'
import { API_SOPORTE, PUEDE_CATALOGOS_SOPORTE, PUEDE_RESPONSABLES } from './soporte/modelo'

export type ClaveCatalogo =
  | 'empresas'
  | 'sedes'
  | 'personas'
  | 'tipos'
  | 'fabricantes'
  | 'modelos'
  | 'operadores'
  | 'planes'
  | 'contratos'
  | 'firmas'
  | 'reportar'
  | 'reparto'
  | 'tiempos'
  | 'respuestas'
  | 'remoto'
  | 'pedidos'
  | 'atienden'

export type Fila = { id: number; estado?: boolean } & Record<string, unknown>

export interface Opcion {
  valor: string
  titulo: string
}

/** De dónde salen las opciones de una lista: fijas o de la API */
export type Fuente =
  { fijas: Opcion[] } | { api: string; clave?: string; valor?: string; titulo?: string }

export interface CampoCatalogo {
  clave: string
  etiqueta: string
  tipo: 'texto' | 'area' | 'numero' | 'fecha' | 'si-no' | 'opcion' | 'varias'
  fuente?: Fuente
  /** Solo las opciones que en `de` traen lo elegido en `campo` (los fabricantes de ese tipo); al cambiarlo se vacía */
  segun?: { campo: string; de: string; falta: string }
  ayuda?: string
  placeholder?: string
  /** Ocupa todo el ancho del formulario */
  ancho?: boolean
}

export interface Catalogo {
  clave: ClaveCatalogo
  titulo: string
  grupo: 'Organización' | 'Equipos' | 'Líneas' | 'Firmas' | 'Soporte' | 'Solicitudes'
  /** "tipo de activo", para los mensajes */
  singular: string
  femenino?: boolean
  api: string
  /** Prefijo de los permisos: inventario.tipo-activos → .ver, .crear, .editar… */
  permisos: string
  /** El permiso para verlo, si no es {permisos}.ver (Soporte usa uno solo para todo) */
  permisoDeVer?: string
  /** Con su propia papelera en la pantalla; lo de los demás se restaura en Administración › Papelera */
  papelera: boolean
  campos: CampoCatalogo[]
  nombre: (f: Fila) => string
  detalle?: (f: Fila) => string | null
  /** Cuánto se usa ("286 equipos"): con algo en uso no se elimina, se desactiva */
  uso?: (f: Fila) => { texto: string; cantidad: number } | null
  /** El filtro de la lista de equipos para "Ver equipos" */
  filtroEquipos?: 'tipo' | 'fabricante' | 'modelo' | 'empresa' | 'sede'
  /** Lo que se edita, desde la fila (o vacío, para crear) */
  valores: (f: Fila | null) => Record<string, unknown>
  /** Lo que se envía a la API (por defecto, los valores tal cual) */
  datos?: (v: Record<string, unknown>) => Record<string, unknown>
  /** Los valores se piden a la API (GET api/{id}) en vez de salir de la fila */
  cargarValores?: boolean
  /** No se elimina desde aquí (personas: se unen con su duplicado) */
  sinEliminar?: boolean
  /** Activar o desactivar dice cómo queda (PUT {activo}) en vez de alternar (PATCH) */
  estadoFijo?: boolean
  /** Su logo o foto: se ve en la lista y se cambia en el panel */
  imagen?: ImagenCatalogo
  /** Pantalla propia (firmas de TI, los de Soporte) */
  especial?: boolean
}

export interface ImagenCatalogo {
  /** Logo (se ve entero, sobre blanco) o foto (llena el cuadro) */
  forma: 'logo' | 'foto'
  /** La que tiene ahora (null: ninguna) */
  url: (f: Fila) => string | null
  /** Si la que tiene es propia y se puede quitar (un logo puede venir con Nexus) */
  propia: (f: Fila) => boolean
  /** POST multipart / DELETE */
  ruta: (id: number) => string
  /** El nombre del archivo en el multipart */
  parte: 'logo' | 'imagen'
}

/** Una ruta de la API se pide al servidor; otra (un logo que viene con Nexus) se usa tal cual */
export const rutaDeImagen = (
  url: string | null | undefined,
  ponerBase: (ruta: string) => string,
) => (!url ? null : url.startsWith('/api/') ? ponerBase(url) : url)

const LOGO = (api: string): ImagenCatalogo => ({
  forma: 'logo',
  url: (f) => (f.logoUrl as string | null) ?? null,
  propia: (f) => (f.logoPropio === undefined ? !!f.logoUrl : !!f.logoPropio),
  ruta: (id) => `${api}/${id}/logo`,
  parte: 'logo',
})

const MONEDAS: Fuente = {
  fijas: [
    { valor: 'PEN', titulo: 'Soles (PEN)' },
    { valor: 'USD', titulo: 'Dólares (USD)' },
  ],
}

export const CATEGORIAS_ACTIVO: Record<string, string> = {
  COMPUTO: 'Cómputo',
  MOVIL: 'Móvil',
  CONECTIVIDAD: 'Conectividad',
  PERIFERICO: 'Periférico',
}

const texto = (v: unknown) => (typeof v === 'string' && v.trim() ? v.trim() : null)
const numero = (v: unknown) => (v === '' || v == null ? null : Number(v))
const ref = (v: unknown) => (v as { id: number; nombre: string } | null) ?? null
const plural = (n: number, uno: string, varios: string) => `${n} ${n === 1 ? uno : varios}`
const unir = (partes: unknown[]) => partes.filter(Boolean).join(' · ') || null

/** Los de Soporte y Solicitudes tienen cada uno su pantalla (carpeta soporte/) */
const deSoporte = (
  clave: ClaveCatalogo,
  titulo: string,
  grupo: Catalogo['grupo'],
  singular: string,
  permisoDeVer = PUEDE_CATALOGOS_SOPORTE,
): Catalogo => ({
  clave,
  titulo,
  grupo,
  singular,
  api: API_SOPORTE,
  permisos: 'soporte.catalogos',
  permisoDeVer,
  papelera: false,
  campos: [],
  especial: true,
  nombre: (f) => String(f.nombre),
  valores: () => ({}),
})

export const CATALOGOS: Catalogo[] = [
  {
    clave: 'empresas',
    titulo: 'Empresas',
    grupo: 'Organización',
    singular: 'empresa',
    femenino: true,
    api: '/api/inventario/empresas',
    permisos: 'inventario.empresas',
    papelera: false,
    imagen: LOGO('/api/inventario/empresas'),
    filtroEquipos: 'empresa',
    campos: [
      { clave: 'razonSocial', etiqueta: 'Razón social', tipo: 'texto', ancho: true },
      { clave: 'abreviatura', etiqueta: 'Abreviatura', tipo: 'texto', placeholder: 'OSF' },
      { clave: 'ruc', etiqueta: 'RUC', tipo: 'texto', placeholder: '20100000000' },
      { clave: 'esMatriz', etiqueta: 'Es la matriz', tipo: 'si-no' },
      { clave: 'perteneceHolding', etiqueta: 'Pertenece al holding', tipo: 'si-no' },
      { clave: 'aplicaSiga', etiqueta: 'Usa SIGA', tipo: 'si-no' },
      { clave: 'aplicaSap', etiqueta: 'Usa SAP', tipo: 'si-no' },
      {
        clave: 'mostrarEnInicio',
        etiqueta: 'Sale en la pantalla de ingreso',
        tipo: 'si-no',
        ayuda: 'Solo si tiene logo.',
      },
      { clave: 'ordenInicio', etiqueta: 'Orden en el ingreso', tipo: 'numero' },
    ],
    nombre: (f) => String(f.nombre),
    detalle: (f) => unir([f.abreviatura, f.ruc && `RUC ${f.ruc}`]),
    uso: (f) => ({
      texto: plural(Number(f.equipos), 'equipo', 'equipos'),
      cantidad: Number(f.equipos),
    }),
    valores: (f) => ({
      razonSocial: f?.nombre ?? '',
      abreviatura: f?.abreviatura ?? '',
      ruc: f?.ruc ?? '',
      esMatriz: f?.esMatriz ?? false,
      perteneceHolding: f?.perteneceHolding ?? true,
      aplicaSiga: f?.aplicaSiga ?? false,
      aplicaSap: f?.aplicaSap ?? false,
      mostrarEnInicio: f?.mostrarEnInicio ?? false,
      ordenInicio: f?.ordenInicio ?? 0,
    }),
    datos: (v) => ({ ...v, ruc: texto(v.ruc), ordenInicio: numero(v.ordenInicio) ?? 0 }),
  },
  {
    clave: 'sedes',
    titulo: 'Sedes',
    grupo: 'Organización',
    singular: 'sede',
    femenino: true,
    api: '/api/inventario/sedes',
    permisos: 'inventario.sedes',
    papelera: false,
    filtroEquipos: 'sede',
    campos: [
      { clave: 'nombre', etiqueta: 'Nombre', tipo: 'texto', ancho: true },
      { clave: 'localidad', etiqueta: 'Localidad', tipo: 'texto', placeholder: 'Lima' },
      { clave: 'pais', etiqueta: 'País', tipo: 'texto', placeholder: 'Perú' },
      {
        clave: 'direccion',
        etiqueta: 'Dirección',
        tipo: 'area',
        ancho: true,
        ayuda: 'Sale en la firma de correo de quienes trabajan en la sede.',
      },
    ],
    nombre: (f) => String(f.nombre),
    detalle: (f) => unir([f.localidad, f.pais]),
    uso: (f) => ({
      texto: `${plural(Number(f.equipos), 'equipo', 'equipos')} · ${plural(Number(f.personas), 'persona', 'personas')}`,
      cantidad: Number(f.equipos) + Number(f.personas),
    }),
    valores: (f) => ({
      nombre: f?.nombre ?? '',
      localidad: f?.localidad ?? '',
      pais: f?.pais ?? 'Perú',
      direccion: f?.direccion ?? '',
    }),
    datos: (v) => ({
      ...v,
      localidad: texto(v.localidad),
      pais: texto(v.pais),
      direccion: texto(v.direccion),
    }),
  },
  {
    clave: 'personas',
    titulo: 'Personas',
    grupo: 'Organización',
    singular: 'persona',
    femenino: true,
    api: '/api/personas-y-usuarios/personas',
    permisos: 'organizacion.personas',
    estadoFijo: true,
    papelera: false,
    cargarValores: true,
    sinEliminar: true,
    especial: true,
    campos: [
      {
        clave: 'tipoDocumento',
        etiqueta: 'Documento',
        tipo: 'opcion',
        fuente: {
          fijas: [
            { valor: 'DNI', titulo: 'DNI' },
            { valor: 'CARNÉ EXT.', titulo: 'Carné de extranjería' },
            { valor: 'PASAPORTE', titulo: 'Pasaporte' },
          ],
        },
      },
      { clave: 'numeroDocumento', etiqueta: 'Número', tipo: 'texto' },
      { clave: 'nombres', etiqueta: 'Nombres', tipo: 'texto' },
      { clave: 'apellidos', etiqueta: 'Apellidos', tipo: 'texto' },
      { clave: 'correo', etiqueta: 'Correo', tipo: 'texto', ancho: true },
      {
        clave: 'empresaId',
        etiqueta: 'Empresa',
        tipo: 'opcion',
        fuente: { api: '/api/personas-y-usuarios/opciones', clave: 'empresas' },
      },
      {
        clave: 'sedeId',
        etiqueta: 'Sede',
        tipo: 'opcion',
        fuente: { api: '/api/personas-y-usuarios/opciones', clave: 'sedes' },
        ayuda: 'La que se elige aquí ya no la cambia RR.HH.',
      },
      {
        clave: 'cargoId',
        etiqueta: 'Cargo',
        tipo: 'opcion',
        fuente: { api: '/api/personas-y-usuarios/opciones', clave: 'cargos' },
        ancho: true,
      },
    ],
    nombre: (f) => String(f.nombre),
    detalle: (f) =>
      unir([
        f.numeroDocumento && `${f.tipoDocumento ?? 'DNI'} ${f.numeroDocumento}`,
        f.empresa,
        f.sede,
      ]),
    uso: (f) => ({
      texto: plural(Number(f.equipos), 'equipo', 'equipos'),
      cantidad: Number(f.equipos),
    }),
    valores: (f) => ({
      tipoDocumento: f?.tipoDocumento ?? 'DNI',
      numeroDocumento: f?.numeroDocumento ?? '',
      nombres: f?.nombres ?? '',
      apellidos: f?.apellidos ?? '',
      correo: f?.correo ?? '',
      empresaId: f?.empresaId != null ? String(f.empresaId) : '',
      sedeId: f?.sedeId != null ? String(f.sedeId) : '',
      cargoId: f?.cargoId != null ? String(f.cargoId) : '',
    }),
    datos: (v) => ({
      ...v,
      numeroDocumento: texto(v.numeroDocumento),
      correo: texto(v.correo),
      empresaId: numero(v.empresaId),
      sedeId: numero(v.sedeId),
      cargoId: numero(v.cargoId),
    }),
  },
  {
    clave: 'tipos',
    titulo: 'Tipos de activo',
    grupo: 'Equipos',
    singular: 'tipo de activo',
    api: '/api/inventario/tipo-activos',
    permisos: 'inventario.tipo-activos',
    papelera: true,
    filtroEquipos: 'tipo',
    campos: [
      { clave: 'nombre', etiqueta: 'Nombre', tipo: 'texto', placeholder: 'Laptop' },
      {
        clave: 'abreviatura',
        etiqueta: 'Abreviatura',
        tipo: 'texto',
        placeholder: 'LAP',
        ayuda: 'Forma la etiqueta de los equipos (OSFLAP0001).',
      },
      {
        clave: 'categoria',
        etiqueta: 'Categoría',
        tipo: 'opcion',
        fuente: {
          fijas: Object.entries(CATEGORIAS_ACTIVO).map(([valor, titulo]) => ({ valor, titulo })),
        },
        ayuda: 'Decide qué se pide al asignarlo.',
      },
      {
        clave: 'fijo',
        etiqueta: 'Equipo fijo',
        tipo: 'si-no',
        ayuda: 'Impresora, PC, servidor: se ubica en un lugar de la sede.',
      },
      { clave: 'descripcion', etiqueta: 'Descripción', tipo: 'area', ancho: true },
    ],
    nombre: (f) => String(f.nombre),
    detalle: (f) => unir([f.abreviatura, CATEGORIAS_ACTIVO[String(f.categoria)], f.fijo && 'Fijo']),
    valores: (f) => ({
      nombre: f?.nombre ?? '',
      abreviatura: f?.abreviatura ?? '',
      categoria: f?.categoria ?? 'COMPUTO',
      fijo: f?.fijo ?? false,
      descripcion: f?.descripcion ?? '',
    }),
    datos: (v) => ({ ...v, descripcion: texto(v.descripcion) }),
  },
  {
    clave: 'fabricantes',
    titulo: 'Fabricantes',
    grupo: 'Equipos',
    singular: 'fabricante',
    api: '/api/inventario/fabricantes',
    permisos: 'inventario.fabricantes',
    papelera: true,
    filtroEquipos: 'fabricante',
    campos: [
      { clave: 'nombre', etiqueta: 'Nombre', tipo: 'texto', placeholder: 'Lenovo', ancho: true },
      {
        clave: 'tipoActivos',
        etiqueta: 'Qué fabrica',
        tipo: 'varias',
        fuente: { api: '/api/inventario/tipo-activos/activos' },
        ancho: true,
        ayuda: 'Al registrar un equipo, solo salen los fabricantes de su tipo.',
      },
    ],
    nombre: (f) => String(f.nombre),
    detalle: (f) =>
      ((f.tipoActivos as { nombre: string }[] | undefined) ?? []).map((t) => t.nombre).join(', ') ||
      null,
    valores: (f) => ({
      nombre: f?.nombre ?? '',
      tipoActivos: ((f?.tipoActivos as { id: number }[] | undefined) ?? []).map((t) =>
        String(t.id),
      ),
    }),
    datos: (v) => ({ nombre: v.nombre, tipoActivos: (v.tipoActivos as string[]).map(Number) }),
  },
  {
    clave: 'modelos',
    titulo: 'Modelos',
    grupo: 'Equipos',
    singular: 'modelo',
    api: '/api/inventario/modelos',
    permisos: 'inventario.modelos',
    papelera: true,
    imagen: {
      forma: 'foto',
      url: (f) =>
        f.tieneImagen
          ? `/api/inventario/modelos/${f.id}/imagen?v=${encodeURIComponent(String(f.actualizadoEn ?? ''))}`
          : null,
      propia: (f) => !!f.tieneImagen,
      ruta: (id) => `/api/inventario/modelos/${id}/imagen`,
      parte: 'imagen',
    },
    filtroEquipos: 'modelo',
    campos: [
      {
        clave: 'tipoActivoId',
        etiqueta: 'Tipo',
        tipo: 'opcion',
        fuente: { api: '/api/inventario/tipo-activos/activos' },
      },
      {
        clave: 'fabricanteId',
        etiqueta: 'Fabricante',
        tipo: 'opcion',
        fuente: { api: '/api/inventario/fabricantes/activos' },
        segun: { campo: 'tipoActivoId', de: 'tipoActivos', falta: 'Elige el tipo primero' },
      },
      {
        clave: 'nombre',
        etiqueta: 'Nombre',
        tipo: 'texto',
        placeholder: 'V15 G3 IAP',
        ancho: true,
      },
      { clave: 'cpu', etiqueta: 'Procesador', tipo: 'texto' },
      { clave: 'ramGb', etiqueta: 'RAM (GB)', tipo: 'numero' },
      { clave: 'ssdGb', etiqueta: 'SSD (GB)', tipo: 'numero' },
      { clave: 'discoDuroGb', etiqueta: 'Disco duro (GB)', tipo: 'numero' },
      { clave: 'gpu', etiqueta: 'Tarjeta de video', tipo: 'texto' },
      { clave: 'precioReposicion', etiqueta: 'Precio de reposición', tipo: 'numero' },
      { clave: 'monedaReposicion', etiqueta: 'Moneda', tipo: 'opcion', fuente: MONEDAS },
    ],
    nombre: (f) => String(f.nombreCompleto ?? f.nombre),
    detalle: (f) =>
      unir([
        ref(f.tipoActivo)?.nombre,
        f.cpu,
        f.ramGb && `${f.ramGb} GB RAM`,
        f.ssdGb && `${f.ssdGb} GB SSD`,
        f.precioReposicion != null &&
          dinero(Number(f.precioReposicion), String(f.monedaReposicion ?? 'USD')),
      ]),
    valores: (f) => ({
      tipoActivoId: ref(f?.tipoActivo) ? String(ref(f?.tipoActivo)!.id) : '',
      fabricanteId: ref(f?.fabricante) ? String(ref(f?.fabricante)!.id) : '',
      nombre: f?.nombre ?? '',
      cpu: f?.cpu ?? '',
      ramGb: f?.ramGb ?? '',
      ssdGb: f?.ssdGb ?? '',
      discoDuroGb: f?.discoDuroGb ?? '',
      gpu: f?.gpu ?? '',
      precioReposicion: f?.precioReposicion ?? '',
      monedaReposicion: f?.monedaReposicion ?? 'USD',
    }),
    datos: (v) => ({
      tipoActivoId: numero(v.tipoActivoId),
      fabricanteId: numero(v.fabricanteId),
      nombre: v.nombre,
      cpu: texto(v.cpu),
      ramGb: numero(v.ramGb),
      ssdGb: numero(v.ssdGb),
      discoDuroGb: numero(v.discoDuroGb),
      gpu: texto(v.gpu),
      precioReposicion: numero(v.precioReposicion),
      monedaReposicion: numero(v.precioReposicion) == null ? null : v.monedaReposicion,
    }),
  },
  {
    clave: 'operadores',
    titulo: 'Operadores',
    grupo: 'Líneas',
    singular: 'operador',
    api: '/api/inventario/operadores',
    permisos: 'inventario.operadores',
    papelera: false,
    imagen: LOGO('/api/inventario/operadores'),
    campos: [
      { clave: 'nombre', etiqueta: 'Nombre', tipo: 'texto', placeholder: 'Claro' },
      { clave: 'ruc', etiqueta: 'RUC', tipo: 'texto', placeholder: '20467534026' },
    ],
    nombre: (f) => String(f.nombre),
    detalle: (f) => (f.ruc ? `RUC ${f.ruc}` : null),
    uso: (f) => ({
      texto: `${plural(Number(f.lineas), 'línea', 'líneas')} · ${plural(Number(f.planes), 'plan', 'planes')}`,
      cantidad: Number(f.lineas) + Number(f.planes),
    }),
    valores: (f) => ({ nombre: f?.nombre ?? '', ruc: f?.ruc ?? '' }),
    datos: (v) => ({ nombre: v.nombre, ruc: texto(v.ruc) ?? '' }),
  },
  {
    clave: 'planes',
    titulo: 'Planes',
    grupo: 'Líneas',
    singular: 'plan',
    api: '/api/inventario/planes-linea',
    permisos: 'inventario.planes-linea',
    papelera: false,
    campos: [
      {
        clave: 'operadorId',
        etiqueta: 'Operador',
        tipo: 'opcion',
        fuente: { api: '/api/inventario/operadores/activos' },
      },
      { clave: 'nombre', etiqueta: 'Nombre', tipo: 'texto', placeholder: 'Max 69.90' },
      { clave: 'cargoFijo', etiqueta: 'Cargo fijo', tipo: 'numero' },
      { clave: 'cargoConDescuento', etiqueta: 'Con descuento', tipo: 'numero' },
      { clave: 'moneda', etiqueta: 'Moneda', tipo: 'opcion', fuente: MONEDAS },
      { clave: 'datos', etiqueta: 'Datos', tipo: 'texto', placeholder: 'Ilimitado' },
      { clave: 'descripcion', etiqueta: 'Descripción', tipo: 'area', ancho: true },
    ],
    nombre: (f) => String(f.nombre),
    detalle: (f) =>
      unir([
        f.operador,
        f.cargoFijo != null && dinero(Number(f.cargoFijo), String(f.moneda ?? 'PEN')),
        f.datos,
      ]),
    uso: (f) => ({
      texto: plural(Number(f.lineas), 'línea', 'líneas'),
      cantidad: Number(f.lineas),
    }),
    valores: (f) => ({
      operadorId: f?.operadorId != null ? String(f.operadorId) : '',
      nombre: f?.nombre ?? '',
      cargoFijo: f?.cargoFijo ?? '',
      cargoConDescuento: f?.cargoConDescuento ?? '',
      moneda: f?.moneda ?? 'PEN',
      datos: f?.datos ?? '',
      descripcion: f?.descripcion ?? '',
    }),
    datos: (v) => ({
      ...v,
      operadorId: numero(v.operadorId),
      cargoFijo: numero(v.cargoFijo),
      cargoConDescuento: numero(v.cargoConDescuento),
      datos: texto(v.datos),
      descripcion: texto(v.descripcion),
    }),
  },
  {
    clave: 'contratos',
    titulo: 'Contratos',
    grupo: 'Líneas',
    singular: 'contrato',
    api: '/api/inventario/contratos-linea',
    permisos: 'inventario.contratos-linea',
    papelera: false,
    campos: [
      {
        clave: 'operadorId',
        etiqueta: 'Operador',
        tipo: 'opcion',
        fuente: { api: '/api/inventario/operadores/activos' },
      },
      {
        clave: 'empresaId',
        etiqueta: 'Empresa',
        tipo: 'opcion',
        fuente: { api: '/api/inventario/equipos/opciones', clave: 'empresas' },
      },
      { clave: 'codigo', etiqueta: 'Número de contrato', tipo: 'texto', ancho: true },
      { clave: 'fechaInicio', etiqueta: 'Desde', tipo: 'fecha' },
      { clave: 'fechaFin', etiqueta: 'Vence', tipo: 'fecha' },
      { clave: 'observaciones', etiqueta: 'Observaciones', tipo: 'area', ancho: true },
    ],
    nombre: (f) => String(f.codigo ?? f.nombre),
    detalle: (f) =>
      unir([f.operador, f.empresa, f.fechaFin && `vence ${fecha(String(f.fechaFin))}`]),
    uso: (f) => ({
      texto: plural(Number(f.lineas), 'línea', 'líneas'),
      cantidad: Number(f.lineas),
    }),
    valores: (f) => ({
      operadorId: f?.operadorId != null ? String(f.operadorId) : '',
      empresaId: f?.empresaId != null ? String(f.empresaId) : '',
      codigo: f?.codigo ?? '',
      fechaInicio: f?.fechaInicio ?? '',
      fechaFin: f?.fechaFin ?? '',
      observaciones: f?.observaciones ?? '',
    }),
    datos: (v) => ({
      operadorId: numero(v.operadorId),
      empresaId: numero(v.empresaId),
      codigo: v.codigo,
      fechaInicio: texto(v.fechaInicio),
      fechaFin: texto(v.fechaFin),
      observaciones: texto(v.observaciones),
    }),
  },
  {
    clave: 'firmas',
    titulo: 'Firmas de TI',
    grupo: 'Firmas',
    singular: 'firma',
    femenino: true,
    api: '/api/inventario/firmas-usuarios',
    permisos: 'inventario.firmas-usuarios',
    papelera: false,
    campos: [],
    especial: true,
    nombre: (f) => String(f.nombreMostrar),
    valores: () => ({}),
  },
  deSoporte('reportar', 'Qué se puede reportar', 'Soporte', 'categoría'),
  deSoporte('reparto', 'Reparto de tickets', 'Soporte', 'técnico'),
  deSoporte('tiempos', 'Tiempos de atención', 'Soporte', 'tiempo'),
  deSoporte(
    'respuestas',
    'Respuestas rápidas',
    'Soporte',
    'respuesta',
    'soporte.tickets.ver-todos',
  ),
  deSoporte('remoto', 'Acceso remoto', 'Soporte', 'programa'),
  deSoporte('pedidos', 'Qué se puede pedir', 'Solicitudes', 'opción'),
  deSoporte(
    'atienden',
    'Atención de solicitudes',
    'Solicitudes',
    'responsable',
    PUEDE_RESPONSABLES,
  ),
]

export const permisoDeVer = (c: Catalogo) => c.permisoDeVer ?? `${c.permisos}.ver`

export const catalogoDe = (clave: string | undefined) =>
  CATALOGOS.find((c) => c.clave === clave) ?? null

/** Los catálogos que la persona puede ver, en el orden del menú */
export const catalogosVisibles = (puede: (permiso: string) => boolean) =>
  CATALOGOS.filter((c) => puede(permisoDeVer(c)))

export interface BusquedaCatalogos {
  /** El catálogo elegido */
  c?: ClaveCatalogo
  q?: string
  pagina?: number
  /** La fila abierta; "nuevo" para crear */
  id?: number | 'nuevo'
  /** Personas: el usuario sin persona abierto */
  u?: number
  /** Personas: todas, con usuario, sin usuario o usuarios sin persona */
  vista?: 'con' | 'sin' | 'sinp'
  papelera?: boolean
}

export function validarBusquedaCatalogos(b: Record<string, unknown>): BusquedaCatalogos {
  const pagina = Number(b.pagina)
  const id = Number(b.id)
  return {
    c: catalogoDe(String(b.c))?.clave,
    q: typeof b.q === 'string' && b.q.trim() ? b.q : undefined,
    pagina: Number.isInteger(pagina) && pagina > 1 ? pagina : undefined,
    id: b.id === 'nuevo' ? 'nuevo' : Number.isInteger(id) && id > 0 ? id : undefined,
    papelera: b.papelera === true || b.papelera === 'true' ? true : undefined,
    u: Number.isInteger(Number(b.u)) && Number(b.u) > 0 ? Number(b.u) : undefined,
    vista: b.vista === 'con' || b.vista === 'sin' || b.vista === 'sinp' ? b.vista : undefined,
  }
}

/** Las opciones de una lista que vino de la API (un arreglo, o el arreglo de una propiedad) */
export function opcionesDe(
  fuente: Fuente,
  respuesta: unknown,
  segun?: { de: string; elegido: string; actual: string },
): Opcion[] {
  if ('fijas' in fuente) return fuente.fijas
  const lista = (
    fuente.clave ? (respuesta as Record<string, unknown> | undefined)?.[fuente.clave] : respuesta
  ) as Record<string, unknown>[] | undefined
  const visibles = segun
    ? (lista ?? []).filter(
        (o) =>
          String(o[fuente.valor ?? 'id']) === segun.actual ||
          ((o[segun.de] as { id: number }[] | undefined) ?? []).some(
            (x) => String(x.id) === segun.elegido,
          ),
      )
    : (lista ?? [])
  return visibles.map((o) => ({
    valor: String(o[fuente.valor ?? 'id']),
    titulo: String(o[fuente.titulo ?? 'nombre']),
  }))
}
