import { formatearMac } from '@/compartido/red'
import type { DatosCompra } from '@/modulos/operaciones/compras/compra-de-equipos'
import type { CategoriaActivo, OpcionesEquipo } from '../modelo'

/** Los que se registran de una vez (el mismo límite del servidor) */
export const MAXIMO_EQUIPOS = 200

/** El dominio de casi todas las computadoras: sale puesto y se puede cambiar */
export const DOMINIO_USUAL = 'osf.pe'

export interface EquipoNuevo {
  /** La serie, o el IMEI 1 de un celular */
  serie: string
  macWifi: string
  macEthernet: string
  imei2: string
}

/** Los equipos del mismo modelo y color que llegaron juntos */
export interface Grupo {
  modeloId: string
  color: string
  dominio: string
  sistemaOperativoId: string
  /** La serie ya leída que espera su segundo código (la MAC WiFi o el IMEI 2) */
  serieEnEspera: string
  equipos: EquipoNuevo[]
  precio: string
}

/** Todo lo que se va llenando: se guarda en el navegador para seguir si se cierra */
export interface Borrador {
  paso: 1 | 2 | 3
  empresaId: string
  sedeId: string
  actual: number
  grupos: Grupo[]
  compra: DatosCompra
}

/** Qué se lee después de la serie, según la categoría; lo demás se completa luego en Editar */
export const segundoCodigo = (categoria: CategoriaActivo) =>
  categoria === 'COMPUTO' ? 'mac' : categoria === 'MOVIL' ? 'imei' : null

const MAC_CON_SEPARADORES = /^(?:[0-9a-f]{2}[:-]){5}[0-9a-f]{2}$/i
const MAC = /^(?:[0-9a-f]{2}[:-]?){5}[0-9a-f]{2}$/i
/** "S/N", "Sin serie"…: el equipo no la tiene a la vista y no cuenta como repetida (la misma lista del servidor) */
const SIN_SERIE = /^(NA|SN|SINSERIE|NOVISIBLE|NOTIENE|NINGUNO|NINGUNA|SINNUMERO|NOLEGIBLE|0|)$/

const ENCABEZADO = /^(n[.°º]*\s*(de\s+)?|número de )?(serie|imei)\b/i

const soloLetrasYNumeros = (texto: string) =>
  texto
    .normalize('NFD')
    .toUpperCase()
    .replace(/[^A-Z0-9]/g, '')

export const nuevoEquipo = (serie: string): EquipoNuevo => ({
  serie,
  macWifi: '',
  macEthernet: '',
  imei2: '',
})

function errorDeSerie(serie: string, categoria: CategoriaActivo, otros: EquipoNuevo[]) {
  if (!serie) return 'Escanea o escribe el código.'
  if (MAC_CON_SEPARADORES.test(serie)) return 'Eso es una MAC. Primero va el número de serie.'
  if (SIN_SERIE.test(soloLetrasYNumeros(serie))) return null
  if (categoria === 'MOVIL' && !/^\d{15}$/.test(serie))
    return /^\d+$/.test(serie)
      ? `El IMEI tiene 15 números; este tiene ${serie.length}.`
      : 'El IMEI tiene 15 números, sin letras.'
  const igual = serie.toUpperCase()
  return otros.some((e) => e.serie.toUpperCase() === igual || e.imei2 === serie)
    ? 'Ese código ya está en la lista.'
    : null
}

const errorDeImei2 = (imei: string, serie: string, otros: EquipoNuevo[]) =>
  !/^\d{15}$/.test(imei)
    ? 'El IMEI 2 tiene 15 números.'
    : imei === serie
      ? 'Es el mismo IMEI 1. Escanea el otro, o marca que no tiene.'
      : otros.some((e) => e.serie === imei || e.imei2 === imei)
        ? 'Ese código ya está en la lista.'
        : null

function errorDeMacNueva(mac: string, otros: EquipoNuevo[]) {
  if (!MAC.test(mac)) return 'La MAC tiene 12 caracteres, como AA:BB:CC:DD:EE:FF.'
  const limpia = formatearMac(mac)
  return otros.some((e) => e.macWifi === limpia || e.macEthernet === limpia)
    ? 'Esa MAC ya está en la lista.'
    : null
}

export type Lectura = { error: string } | { espera: string } | { equipo: EquipoNuevo }

/**
 * Un código escaneado o escrito: la serie primero y, si el tipo lo lleva, el segundo después. `otros` son todos los ya
 * agregados, también los de los otros modelos.
 */
export function leerCodigo(
  leido: string,
  serieEnEspera: string,
  categoria: CategoriaActivo,
  otros: EquipoNuevo[],
): Lectura {
  const codigo = leido.trim()
  const segundo = segundoCodigo(categoria)
  if (!serieEnEspera) {
    const error = errorDeSerie(codigo, categoria, otros)
    if (error) return { error }
    return segundo ? { espera: codigo } : { equipo: nuevoEquipo(codigo) }
  }
  if (segundo === 'imei') {
    const error = errorDeImei2(codigo, serieEnEspera, otros)
    return error ? { error } : { equipo: { ...nuevoEquipo(serieEnEspera), imei2: codigo } }
  }
  const error = errorDeMacNueva(codigo, otros)
  return error
    ? { error }
    : { equipo: { ...nuevoEquipo(serieEnEspera), macWifi: formatearMac(codigo) } }
}

/**
 * Las columnas copiadas de Excel: serie, MAC WiFi y MAC Ethernet (o IMEI 1 e IMEI 2). Una fila con problemas no se
 * agrega y dice por qué; el encabezado se ignora.
 */
export function leerDeExcel(texto: string, categoria: CategoriaActivo, otros: EquipoNuevo[]) {
  const equipos: EquipoNuevo[] = []
  const problemas: string[] = []
  const filas = texto.split(/\r?\n/).filter((f) => f.trim())
  filas.forEach((fila, i) => {
    const [serie = '', b = '', c = ''] = fila.split(/\t|;|,/).map((celda) => celda.trim())
    if (i === 0 && filas.length > 1 && ENCABEZADO.test(serie)) return
    const todos = [...otros, ...equipos]
    const equipo = nuevoEquipo(serie)
    let error = errorDeSerie(serie, categoria, todos)
    if (!error && categoria === 'MOVIL' && b) {
      error = errorDeImei2(b, serie, todos)
      equipo.imei2 = b
    } else if (!error && categoria !== 'MOVIL') {
      if (!b && categoria === 'COMPUTO') error = 'Falta la MAC WiFi.'
      if (!error && b) error = errorDeMacNueva(b, todos)
      if (!error && c) error = errorDeMacNueva(c, todos)
      equipo.macWifi = b && formatearMac(b)
      equipo.macEthernet = c && formatearMac(c)
      if (!error && c && equipo.macWifi === equipo.macEthernet) error = 'Las dos MAC son iguales.'
    }
    if (error) problemas.push(`Fila ${i + 1}${serie ? ` (${serie})` : ''}: ${error}`)
    else equipos.push(equipo)
  })
  return { equipos, problemas }
}

/** "PLXCMP0425" + 2 → "PLXCMP0427" */
export function etiquetaMas(etiqueta: string, cuantos: number): string {
  const partes = /^(.*?)(\d+)$/.exec(etiqueta)
  if (!partes) return etiqueta
  return partes[1] + String(Number(partes[2]) + cuantos).padStart(partes[2].length, '0')
}

export const equiposDe = (grupos: Grupo[]) => grupos.flatMap((g) => g.equipos)

export const cuantosEquipos = (n: number) => `${n} ${n === 1 ? 'equipo' : 'equipos'}`

/** Lo que se envía de un grupo: el modelo ya dice su fabricante y su tipo */
export function grupoParaEnviar(
  grupo: Grupo,
  borrador: { empresaId: string; sedeId: string },
  opciones: OpcionesEquipo,
) {
  const modelo = opciones.modelos.find((m) => String(m.id) === grupo.modeloId)
  const categoria = categoriaDe(grupo, opciones)
  const conSistema = categoria === 'COMPUTO'
  return {
    tipoActivoId: modelo?.tipoActivoId ?? null,
    fabricanteId: modelo?.fabricanteId ?? null,
    modeloId: modelo?.id ?? null,
    empresaId: Number(borrador.empresaId) || null,
    sedeId: Number(borrador.sedeId) || null,
    color: grupo.color.trim(),
    dominio: conSistema ? grupo.dominio.trim() : null,
    sistemaOperativoId: conSistema ? Number(grupo.sistemaOperativoId) || null : null,
    equipos: grupo.equipos.map((e) => ({
      numeroSerie: e.serie,
      macWifi: e.macWifi || null,
      macEthernet: e.macEthernet || null,
      imei2: e.imei2 || null,
    })),
  }
}

export function categoriaDe(grupo: Grupo, opciones: OpcionesEquipo): CategoriaActivo {
  const modelo = opciones.modelos.find((m) => String(m.id) === grupo.modeloId)
  return opciones.tiposActivo.find((t) => t.id === modelo?.tipoActivoId)?.categoria ?? 'PERIFERICO'
}

/** Lo que falta elegir antes de leer los códigos */
export function faltaEnGrupo(
  grupo: Grupo,
  { empresaId, sedeId }: { empresaId: string; sedeId: string },
  opciones: OpcionesEquipo,
): Record<string, string> {
  const faltan: Record<string, string> = {}
  if (!grupo.modeloId) faltan.modeloId = 'Elige el modelo.'
  if (!empresaId) faltan.empresaId = 'Elige la empresa.'
  if (!sedeId) faltan.sedeId = 'Elige la sede.'
  if (!grupo.color.trim()) faltan.color = 'Escribe el color.'
  if (categoriaDe(grupo, opciones) === 'COMPUTO') {
    if (!grupo.dominio.trim()) faltan.dominio = 'Escribe el dominio.'
    if (!grupo.sistemaOperativoId) faltan.sistemaOperativoId = 'Elige el sistema operativo.'
  }
  return faltan
}

export const grupoNuevo = (opciones: OpcionesEquipo): Grupo => ({
  modeloId: '',
  color: '',
  dominio: DOMINIO_USUAL,
  sistemaOperativoId: String(
    opciones.sistemasOperativos?.find((s) => /windows 11 pro/i.test(s.nombre))?.id ?? '',
  ),
  serieEnEspera: '',
  equipos: [],
  precio: '',
})

/** Cada persona, el suyo: en una computadora compartida no se mezclan */
const claveBorrador = (usuarioId: number) => `registro-de-equipos.${usuarioId}`

export function leerBorrador(usuarioId: number): Borrador | null {
  try {
    const guardado = JSON.parse(localStorage.getItem(claveBorrador(usuarioId)) ?? 'null')
    return guardado?.grupos?.length && guardado.compra ? (guardado as Borrador) : null
  } catch {
    return null
  }
}

/** Solo si ya hay un modelo elegido: antes no hay nada que recuperar */
export function guardarBorrador(usuarioId: number, borrador: Borrador | null) {
  try {
    if (borrador?.grupos.some((g) => g.modeloId))
      localStorage.setItem(claveBorrador(usuarioId), JSON.stringify(borrador))
    else localStorage.removeItem(claveBorrador(usuarioId))
  } catch {
    // Sin almacenamiento (modo privado): solo no se recupera al cerrar
  }
}
