import { api, urlApi } from '@/nucleo/api'

export const API_FIRMAS = '/api/operaciones/firmas-correo'

/**
 * Firma de correo: la plantilla de la empresa (un fondo hecho en Illustrator con lo fijo) y encima los campos que
 * cambian por persona. Se dibuja en el navegador con los datos del momento: el editor de TI y "Mi firma de correo"
 * del dashboard usan el mismo dibujo, así lo que TI ve es lo que descarga cada persona.
 */

export type TipoCampo =
  'nombre' | 'cargo' | 'correo' | 'direccion' | 'telefono' | 'web' | 'celular' | 'texto' | 'icono'

/** "959745039" → "+51 959 745 039" (los celulares de Perú); otro formato queda como está */
export function formatearCelular(numero: string | null | undefined): string {
  const digitos = (numero ?? '').replace(/\D/g, '').replace(/^51(?=9\d{8}$)/, '')
  return /^9\d{8}$/.test(digitos)
    ? `+51 ${digitos.slice(0, 3)} ${digitos.slice(3, 6)} ${digitos.slice(6)}`
    : (numero ?? '').trim()
}

/** Dirección, teléfono y web para las sedes elegidas: cada persona recibe los de su sede */
export interface UbicacionFirma {
  id: string
  direccion: string | null
  telefono: string | null
  web: string | null
  sedeIds: number[]
}
export type FormatoTexto = 'tal-cual' | 'titulo' | 'mayusculas'

/** Un campo sobre el fondo, en píxeles del fondo; (x, y) es su esquina superior izquierda */
export interface CampoFirma {
  id: string
  tipo: TipoCampo
  /** Solo los de tipo texto: el teléfono, la web… */
  texto?: string | null
  x: number
  y: number
  /** El alto de la letra, en píxeles del fondo */
  tamano: number
  color: string
  negrita?: boolean | null
  subrayado?: boolean | null
  /** Color de resaltado detrás del texto (como el rosado del cargo); null sin resaltado */
  fondo?: string | null
  fuenteId?: number | null
  formato?: FormatoTexto | null
  /** Nombre: solo el primer nombre y los apellidos */
  soloPrimerNombre?: boolean | null
  /** Nombre: solo el primer apellido */
  soloPrimerApellido?: boolean | null
  /** Si el texto es más ancho, la letra se achica para que entre */
  anchoMaximo?: number | null
  /** Separación entre líneas (la dirección puede tener dos); 1.25 si no se indica */
  interlineado?: number | null
  /** Ícono a la izquierda del texto (teléfono, correo, web…); null sin ícono */
  icono?: IconoFirma | null
  /** Color del ícono (el del texto si no se indica) */
  iconoColor?: string | null
}

export type IconoFirma = 'telefono' | 'celular' | 'correo' | 'web' | 'ubicacion' | 'linkedin'

/** El "in" de LinkedIn en un círculo (lucide no trae logos de marcas) */
const LINKEDIN =
  '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round">' +
  '<circle cx="12" cy="12" r="10.4"/><path d="M8.3 10.6v5.6M11.4 16.2v-5.6M11.4 13c0-1.5 1-2.5 2.3-2.5s2.2.9 2.2 2.5v3.2"/>' +
  '<circle cx="8.3" cy="8" r=".4" fill="currentColor"/></svg>'

/** Los íconos que se pueden poner junto a un dato */
export const ICONOS_FIRMA: { id: IconoFirma; nombre: string; svg: string }[] = [
  {
    id: 'telefono',
    nombre: 'Teléfono',
    svg: '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M13.832 16.568a1 1 0 0 0 1.213-.303l.355-.465A2 2 0 0 1 17 15h3a2 2 0 0 1 2 2v3a2 2 0 0 1-2 2A18 18 0 0 1 2 4a2 2 0 0 1 2-2h3a2 2 0 0 1 2 2v3a2 2 0 0 1-.8 1.6l-.468.351a1 1 0 0 0-.292 1.233 14 14 0 0 0 6.392 6.384"/></svg>',
  },
  {
    id: 'celular',
    nombre: 'Celular',
    svg: '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><rect width="14" height="20" x="5" y="2" rx="2" ry="2"/><path d="M12 18h.01"/></svg>',
  },
  {
    id: 'correo',
    nombre: 'Correo',
    svg: '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="m22 7-8.991 5.727a2 2 0 0 1-2.009 0L2 7"/><rect x="2" y="4" width="20" height="16" rx="2"/></svg>',
  },
  {
    id: 'web',
    nombre: 'Web',
    svg: '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><circle cx="12" cy="12" r="10"/><path d="M12 2a14.5 14.5 0 0 0 0 20 14.5 14.5 0 0 0 0-20"/><path d="M2 12h20"/></svg>',
  },
  {
    id: 'ubicacion',
    nombre: 'Ubicación',
    svg: '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M20 10c0 4.993-5.539 10.193-7.399 11.799a1 1 0 0 1-1.202 0C9.539 20.193 4 14.993 4 10a8 8 0 0 1 16 0"/><circle cx="12" cy="10" r="3"/></svg>',
  },
  { id: 'linkedin', nombre: 'LinkedIn', svg: LINKEDIN },
]

const iconosCargados = new Map<string, HTMLImageElement>()

/** El ícono ya cargado en ese color (para dibujarlo); null si aún no está */
function iconoListo(icono: IconoFirma, color: string): HTMLImageElement | null {
  return iconosCargados.get(`${icono}|${color}`) ?? null
}

/** Carga los íconos que usan los campos (cada uno en su color) antes de dibujar */
export async function precargarIconos(campos: CampoFirma[]): Promise<void> {
  await Promise.all(
    campos
      .filter((campo) => campo.icono)
      .map(async (campo) => {
        const color = campo.iconoColor || campo.color
        const clave = `${campo.icono}|${color}`
        const svg = ICONOS_FIRMA.find((i) => i.id === campo.icono)?.svg
        if (!svg || iconosCargados.has(clave)) {
          return
        }
        const imagen = new Image()
        imagen.src =
          'data:image/svg+xml;charset=utf-8,' +
          encodeURIComponent(
            svg.replace(/currentColor/g, color).replace('<svg ', '<svg width="96" height="96" '),
          )
        await imagen.decode()
        iconosCargados.set(clave, imagen)
      }),
  )
}

export interface FuenteFirma {
  id: number
  nombre: string
  url: string
}

export interface PlantillaFirma {
  empresaId: number
  empresa: string
  fondoUrl: string | null
  fuentes: FuenteFirma[]
  campos: CampoFirma[]
  /** El ancho con que se ve la firma en el correo (el de Illustrator, p. ej. 540 px): la descarga sale de ese ancho */
  anchoFinal: number | null
  ubicaciones: UbicacionFirma[]
  /** Las sedes para elegir en cada dirección */
  sedes: { id: number; nombre: string }[]
  /** Hasta dónde llegan los textos (px del fondo): lo que pase se achica. Null: sin límite */
  limiteTexto: number | null
  actualizadoEn: string | null
}

export interface DatosFirma {
  personaId: number
  nombres: string | null
  apellidos: string | null
  cargo: string | null
  correo: string | null
  direccion: string | null
  sede: string | null
  empresa: string | null
  empresaId: number | null
  /** El nombre que la persona eligió para su firma; null, el de RR.HH. */
  nombreFirma: string | null
  sedeId: number | null
  /** El número de la línea que tiene asignada (959745039) */
  celular: string | null
  /** Lo que TI ajustó solo para su firma: ganan a los de su sede (null o ausente: los de su sede) */
  telefono?: string | null
  web?: string | null
  direccionFirma?: string | null
}

/** Lo que va en el dashboard de cada persona */
export interface MiFirma {
  disponible: boolean
  motivo: string | null
  plantilla: PlantillaFirma | null
  datos: DatosFirma | null
}

/** Los campos que se pueden poner, con lo que muestran mientras no se elige una persona */
export const TIPOS_CAMPO: { tipo: TipoCampo; nombre: string; ejemplo: string }[] = [
  { tipo: 'nombre', nombre: 'Nombre', ejemplo: 'Nombre Apellido Apellido' },
  { tipo: 'cargo', nombre: 'Cargo', ejemplo: 'Cargo de la persona' },
  { tipo: 'correo', nombre: 'Correo', ejemplo: 'nombre.apellido@empresa.pe' },
  {
    tipo: 'direccion',
    nombre: 'Dirección (según su sede)',
    ejemplo: 'Dirección de la sede\nCiudad, País',
  },
  { tipo: 'telefono', nombre: 'Teléfono (según su sede)', ejemplo: '+51 000 0000' },
  { tipo: 'web', nombre: 'Web (según su sede)', ejemplo: 'www.empresa.pe' },
  { tipo: 'celular', nombre: 'Celular (su línea)', ejemplo: '+51 999 999 999' },
  { tipo: 'texto', nombre: 'Texto fijo', ejemplo: 'Texto' },
  { tipo: 'icono', nombre: 'Ícono suelto (LinkedIn…)', ejemplo: '' },
]

const PALABRAS_MENORES = new Set([
  'de',
  'del',
  'la',
  'las',
  'los',
  'el',
  'y',
  'e',
  'en',
  'a',
  'al',
  'o',
  'u',
  'con',
  'por',
  'para',
])

/** "AUXILIAR DE TESORERIA" → "Auxiliar de Tesoreria": las palabras cortas (de, la, y…) van en minúscula salvo la primera */
export function mayusculasIniciales(texto: string): string {
  return texto
    .toLocaleLowerCase('es')
    .split(/(\s+)/)
    .map((palabra, i) =>
      i > 0 && PALABRAS_MENORES.has(palabra)
        ? palabra
        : palabra.charAt(0).toLocaleUpperCase('es') + palabra.slice(1),
    )
    .join('')
}

/** Siglas de áreas, puestos, sedes y empresas que no se pasan a minúsculas */
const SIGLAS = new Set(
  'ABC AC CD CFO CS CSO DIB DYC FFWW FT HP OC OSF PCP PDP PHR PLX PPTT PT RRHH SST TAC TI'.split(
    ' ',
  ),
)

/** Mayúsculas iniciales, sin tocar las siglas: "ASISTENTE DE TI" → "Asistente de TI" */
export function tituloConSiglas(texto: string): string {
  const originales = texto.split(/(\s+)/)
  return mayusculasIniciales(texto)
    .split(/(\s+)/)
    .map((palabra, i) => {
      const original = originales[i]
      // "S.A.C." y "RR.HH." van como están; "ADM." no: solo tiene un punto al final
      const conPuntos = /\.\S/.test(original)
      return conPuntos || SIGLAS.has(original.replace(/[^\p{L}\p{N}]/gu, '')) ? original : palabra
    })
    .join('')
}

function conFormato(texto: string, formato: FormatoTexto | null | undefined): string {
  switch (formato) {
    case 'titulo':
      return texto
        .split('\n')
        .map((linea) => mayusculasIniciales(linea))
        .join('\n')
    case 'mayusculas':
      return texto.toLocaleUpperCase('es')
    default:
      return texto
  }
}

/** Lo que dice el campo para esa persona (sin persona, un ejemplo para acomodar la plantilla) */
export function textoDelCampo(
  campo: CampoFirma,
  datos: DatosFirma | null,
  ubicaciones: UbicacionFirma[] = [],
): string {
  // La dirección, el teléfono y la web salen de la de su sede; sin persona, de la primera (para acomodar)
  const ubicacion = datos
    ? ubicaciones.find((u) => datos.sedeId != null && u.sedeIds.includes(datos.sedeId))
    : ubicaciones[0]
  const ejemplo = TIPOS_CAMPO.find((t) => t.tipo === campo.tipo)?.ejemplo ?? ''
  let texto: string
  switch (campo.tipo) {
    case 'nombre': {
      if (datos?.nombreFirma) {
        // El que la persona eligió para su firma (un nombre y un apellido, p. ej.)
        texto = datos.nombreFirma
        break
      }
      const nombres = (datos?.nombres ?? '').trim()
      const apellidos = (datos?.apellidos ?? '').trim()
      const primero = campo.soloPrimerNombre ? nombres.split(/\s+/)[0] : nombres
      const apellido = campo.soloPrimerApellido ? apellidos.split(/\s+/)[0] : apellidos
      texto = datos ? `${primero} ${apellido}`.replace(/\s+/g, ' ').trim() : ejemplo
      break
    }
    case 'icono':
      return ''
    case 'cargo':
      texto = datos ? (datos.cargo ?? '') : ejemplo
      break
    case 'correo':
      // Un correo siempre en minúsculas
      return datos ? (datos.correo ?? '').toLowerCase() : ejemplo
    case 'direccion':
      texto =
        datos?.direccionFirma || ubicacion?.direccion || (datos ? (datos.direccion ?? '') : ejemplo)
      break
    case 'telefono':
      texto = datos?.telefono || ubicacion?.telefono || (datos ? '' : ejemplo)
      break
    case 'web':
      texto = datos?.web || ubicacion?.web || (datos ? '' : ejemplo)
      break
    case 'celular':
      // El de la línea que tiene asignada; sin línea, no sale
      return datos ? formatearCelular(datos.celular) : ejemplo
    default:
      texto = campo.texto ?? ''
  }

  // Solo el puesto lleva siglas; en un nombre, un apellido corto se confundiría con una
  if (campo.tipo === 'cargo' && campo.formato === 'titulo') return tituloConSiglas(texto)
  return conFormato(texto, campo.formato)
}

/** El nombre con el que se registra cada fuente en el navegador */
export function familiaDeFuente(fuenteId: number): string {
  return `firma-fuente-${fuenteId}`
}

/** Dónde quedó cada campo, en píxeles del fondo (para poder elegirlo y moverlo en el editor) */
export interface CajaCampo {
  id: string
  x: number
  y: number
  ancho: number
  alto: number
}

function fuenteCss(campo: CampoFirma, tamano: number): string {
  const familia = campo.fuenteId ? `"${familiaDeFuente(campo.fuenteId)}", ` : ''
  return `${campo.negrita ? 'bold ' : ''}${tamano}px ${familia}Arial, Helvetica, sans-serif`
}

/**
 * Dibuja la firma en el canvas, del tamaño del fondo. Devuelve dónde quedó cada campo. Con anchoMaximo, la letra se
 * achica hasta que la línea más larga entre.
 */
export function dibujarFirma(
  canvas: HTMLCanvasElement,
  fondo: HTMLImageElement,
  campos: CampoFirma[],
  datos: DatosFirma | null,
  ubicaciones: UbicacionFirma[] = [],
  limiteTexto: number | null = null,
): CajaCampo[] {
  canvas.width = fondo.naturalWidth
  canvas.height = fondo.naturalHeight
  const ctx = canvas.getContext('2d')
  if (!ctx) {
    return []
  }
  ctx.clearRect(0, 0, canvas.width, canvas.height)
  ctx.drawImage(fondo, 0, 0)
  ctx.textBaseline = 'top'

  return campos.map((campo) => {
    const lineas = textoDelCampo(campo, datos, ubicaciones).split('\n')
    let tamano = campo.tamano
    ctx.font = fuenteCss(campo, tamano)
    const anchoDe = () => Math.max(0, ...lineas.map((linea) => ctx.measureText(linea).width))
    // El texto no pasa de su ancho máximo ni del límite de la plantilla (para no montarse sobre la barra o el logo)
    const inicioTexto = campo.x + (campo.icono ? campo.tamano * 1.6 : 0)
    const hastaElLimite = limiteTexto && campo.tipo !== 'icono' ? limiteTexto - inicioTexto : null
    const maximo = Math.min(
      campo.anchoMaximo || Infinity,
      hastaElLimite && hastaElLimite > 0 ? hastaElLimite : Infinity,
    )
    if (maximo !== Infinity && anchoDe() > maximo) {
      tamano = Math.max(4, (tamano * maximo) / anchoDe())
      ctx.font = fuenteCss(campo, tamano)
    }
    const alto = tamano * (campo.interlineado || 1.25)
    // Con ícono, el texto empieza después de él
    const ladoIcono = campo.icono ? tamano * 1.15 : 0
    const xTexto = campo.x + (campo.icono ? ladoIcono + tamano * 0.45 : 0)
    // Un ícono suelto (LinkedIn…) no lleva texto: su caja es la del ícono
    const ancho = campo.tipo === 'icono' ? ladoIcono : anchoDe() + (xTexto - campo.x)
    // Un dato vacío (la sede sin teléfono, p. ej.) no deja su ícono solo
    const vacio = campo.tipo !== 'icono' && !lineas.some((linea) => linea.trim())
    if (campo.icono && !vacio) {
      const icono = iconoListo(campo.icono, campo.iconoColor || campo.color)
      if (icono) {
        ctx.drawImage(icono, campo.x, campo.y - tamano * 0.05, ladoIcono, ladoIcono)
      }
    }

    lineas.forEach((linea, i) => {
      const y = campo.y + i * alto
      const anchoLinea = ctx.measureText(linea).width
      if (campo.fondo && linea) {
        ctx.fillStyle = campo.fondo
        ctx.fillRect(
          xTexto - tamano * 0.15,
          y - tamano * 0.1,
          anchoLinea + tamano * 0.3,
          tamano * 1.25,
        )
      }
      ctx.fillStyle = campo.color
      ctx.fillText(linea, xTexto, y)
      if (campo.subrayado && linea) {
        ctx.fillRect(xTexto, y + tamano * 1.05, anchoLinea, Math.max(1, tamano / 14))
      }
    })

    return {
      id: campo.id,
      x: campo.x,
      y: campo.y,
      ancho: Math.max(ancho, 10),
      alto: Math.max(alto * lineas.length, tamano),
    }
  })
}

async function pedir(ruta: string): Promise<Response> {
  const respuesta = await fetch(urlApi(ruta), { credentials: 'include' })
  if (!respuesta.ok) {
    throw new Error('No se pudo cargar la plantilla.')
  }
  return respuesta
}

/**
 * Trae el fondo y registra las fuentes de la plantilla (los pide con la sesión, por eso no se usan directo en un img).
 * Devuelve la imagen del fondo lista para dibujar.
 */
export async function cargarRecursos(plantilla: PlantillaFirma): Promise<HTMLImageElement | null> {
  await Promise.all(
    plantilla.fuentes.map(async (fuente) => {
      const familia = familiaDeFuente(fuente.id)
      if ([...document.fonts].some((f) => f.family === familia)) {
        return
      }
      const datos = await (await pedir(fuente.url)).arrayBuffer()
      const cara = new FontFace(familia, datos)
      await cara.load()
      document.fonts.add(cara)
    }),
  )
  if (!plantilla.fondoUrl) {
    return null
  }
  const blob = await (await pedir(plantilla.fondoUrl)).blob()
  const imagen = new Image()
  const url = URL.createObjectURL(blob)
  imagen.src = url
  await imagen.decode()
  URL.revokeObjectURL(url)

  return imagen
}

/**
 * Lo dibujado, achicado al ancho final de la firma (el tamaño con que se ve en el correo). Se achica a la mitad
 * varias veces para que la letra quede nítida.
 */
export function alAnchoFinal(
  canvas: HTMLCanvasElement,
  anchoFinal: number | null | undefined,
): HTMLCanvasElement {
  if (!anchoFinal || anchoFinal >= canvas.width) {
    return canvas
  }
  let actual = canvas
  while (actual.width / 2 >= anchoFinal) {
    actual = copia(actual, Math.round(actual.width / 2))
  }

  return copia(actual, anchoFinal)
}

function copia(origen: HTMLCanvasElement, ancho: number): HTMLCanvasElement {
  const destino = document.createElement('canvas')
  destino.width = ancho
  destino.height = Math.round((origen.height * ancho) / origen.width)
  const ctx = destino.getContext('2d')!
  ctx.imageSmoothingEnabled = true
  ctx.imageSmoothingQuality = 'high'
  ctx.drawImage(origen, 0, 0, destino.width, destino.height)

  return destino
}

/** Lo dibujado como PNG, del ancho final de la firma si la plantilla lo tiene */
async function aPng(dibujo: HTMLCanvasElement, anchoFinal?: number | null): Promise<Blob> {
  const canvas = alAnchoFinal(dibujo, anchoFinal)
  const blob = await new Promise<Blob | null>((listo) => canvas.toBlob(listo, 'image/png'))
  if (!blob) {
    throw new Error('No se pudo armar la imagen.')
  }
  return blob
}

export async function descargarPng(
  dibujo: HTMLCanvasElement,
  nombreArchivo: string,
  anchoFinal?: number | null,
): Promise<void> {
  const url = URL.createObjectURL(await aPng(dibujo, anchoFinal))
  const enlace = document.createElement('a')
  enlace.href = url
  enlace.download = nombreArchivo
  enlace.click()
  setTimeout(() => URL.revokeObjectURL(url), 10_000)
}

/** La deja en el portapapeles, para pegarla en Outlook */
export async function copiarPng(
  dibujo: HTMLCanvasElement,
  anchoFinal?: number | null,
): Promise<void> {
  if (!navigator.clipboard?.write || typeof ClipboardItem === 'undefined') {
    throw new Error('Este navegador no deja copiar imágenes: descárgala.')
  }
  // La promesa va dentro: Safari exige pedirlo en el mismo clic
  await navigator.clipboard.write([new ClipboardItem({ 'image/png': aPng(dibujo, anchoFinal) })])
}

/** "firma-dahallana-alvarez.png" */
export function nombreDelArchivo(datos: DatosFirma | null): string {
  const base =
    `${(datos?.nombres ?? '').split(/\s+/)[0]} ${(datos?.apellidos ?? '').split(/\s+/)[0]}`
      .normalize('NFD')
      .replace(/[\u0300-\u036f]/g, '')
      .trim()
      .toLowerCase()
      .replace(/[^a-z0-9]+/g, '-')

  return `firma-${base || 'correo'}.png`
}

export const consultaPlantilla = (empresaId: number) => ({
  queryKey: ['firmas', 'plantilla', empresaId],
  queryFn: () => api.get<PlantillaFirma>(`${API_FIRMAS}/plantillas/${empresaId}`),
})

export interface EmpresaConPlantilla {
  empresaId: number
  empresa: string
  tieneFondo: boolean
  campos: number
  actualizadoEn: string | null
}

/** Lo que TI ajusta en la firma de una persona; null = el dato de siempre */
export type Ajustes = Record<ClaveDeAjuste, string | null>
export type ClaveDeAjuste =
  'nombre' | 'cargo' | 'correo' | 'celular' | 'telefono' | 'web' | 'direccion'

export interface FirmaDePersona {
  firma: MiFirma
  ajustes: Ajustes
  originales: DatosFirma
}

export const DATOS_DE_LA_FIRMA: { clave: ClaveDeAjuste; nombre: string; ejemplo: string }[] = [
  { clave: 'nombre', nombre: 'Nombre', ejemplo: 'Nombre Apellido' },
  { clave: 'cargo', nombre: 'Cargo', ejemplo: 'Asistente Comercial' },
  { clave: 'correo', nombre: 'Correo', ejemplo: 'nombre.apellido@empresa.pe' },
  { clave: 'celular', nombre: 'Celular', ejemplo: '959 745 039' },
  { clave: 'telefono', nombre: 'Teléfono', ejemplo: '+51 716 6601' },
  { clave: 'web', nombre: 'Web', ejemplo: 'www.empresa.pe' },
  { clave: 'direccion', nombre: 'Dirección', ejemplo: 'Dirección de la sede' },
]

export const SIN_ESCRIBIR: Record<ClaveDeAjuste, string> = {
  nombre: '',
  cargo: '',
  correo: '',
  celular: '',
  telefono: '',
  web: '',
  direccion: '',
}

/**
 * Con qué se dibuja: lo escrito gana al dato de siempre de la persona. Sin persona y sin nada escrito, null (la
 * plantilla con sus ejemplos).
 */
export function datosParaDibujar(
  escrito: Record<ClaveDeAjuste, string>,
  originales: DatosFirma | null,
): DatosFirma | null {
  const v = (clave: ClaveDeAjuste) => escrito[clave].trim() || null
  if (!originales && !DATOS_DE_LA_FIRMA.some(({ clave }) => v(clave))) {
    return null
  }
  return {
    personaId: originales?.personaId ?? 0,
    // Sin persona, el archivo toma su nombre de lo escrito
    nombres: originales?.nombres ?? v('nombre'),
    apellidos: originales?.apellidos ?? (v('nombre')?.split(/\s+/).slice(1).join(' ') || null),
    cargo: v('cargo') ?? originales?.cargo ?? null,
    correo: v('correo') ?? originales?.correo ?? null,
    direccion: originales?.direccion ?? null,
    sede: originales?.sede ?? null,
    empresa: originales?.empresa ?? null,
    empresaId: originales?.empresaId ?? null,
    nombreFirma: v('nombre'),
    sedeId: originales?.sedeId ?? null,
    celular: v('celular') ?? originales?.celular ?? null,
    telefono: v('telefono'),
    web: v('web'),
    direccionFirma: v('direccion'),
  }
}

/** El dato de siempre de la persona (RR.HH., su línea, su cuenta o su sede): se muestra en gris */
export function datoDeSiempre(
  clave: ClaveDeAjuste,
  o: DatosFirma,
  ubicaciones: UbicacionFirma[],
): string {
  const sede = ubicaciones.find((u) => o.sedeId != null && u.sedeIds.includes(o.sedeId))
  switch (clave) {
    case 'nombre':
      return `${o.nombres ?? ''} ${o.apellidos ?? ''}`.trim()
    case 'celular':
      return formatearCelular(o.celular)
    case 'telefono':
    case 'web':
      return sede?.[clave] ?? ''
    case 'direccion':
      return sede?.direccion || o.direccion || ''
    default:
      return o[clave] ?? ''
  }
}

// ── Acomodar los datos en la plantilla ──

/** Con qué ícono empieza cada dato (se cambia o se quita) */
const ICONO_INICIAL: Partial<Record<TipoCampo, IconoFirma>> = {
  icono: 'linkedin',
  telefono: 'telefono',
  web: 'web',
  celular: 'celular',
  correo: 'correo',
}

/** Un dato nuevo, debajo del último; si ya no entra, arriba para moverlo */
export function campoNuevo(
  tipo: TipoCampo,
  fondo: { ancho: number; alto: number },
  cajas: CajaCampo[],
  fuenteId: number | null,
): CampoFirma {
  const tamano = Math.max(12, Math.round(fondo.alto / 18))
  const ultimo = Math.max(0, ...cajas.map((c) => c.y + c.alto))
  const y = cajas.length ? ultimo + tamano * 0.6 : fondo.alto * 0.1
  return {
    id: crypto.randomUUID(),
    tipo,
    texto: tipo === 'texto' ? '+51 000 0000' : null,
    x: Math.round(fondo.ancho * 0.05),
    y: Math.round(y + tamano * 2 > fondo.alto ? fondo.alto * 0.05 : y),
    tamano: tipo === 'nombre' || tipo === 'icono' ? tamano * 2 : tamano,
    color: tipo === 'nombre' ? '#13304F' : tipo === 'icono' ? '#999999' : '#333333',
    negrita: tipo === 'nombre',
    formato: tipo === 'nombre' || tipo === 'cargo' ? 'titulo' : 'tal-cual',
    fuenteId,
    icono: ICONO_INICIAL[tipo] ?? null,
  }
}

/** ¿El dato, puesto en (x, y), queda encima de otro? Tocarse borde con borde no cuenta */
export function chocaConOtro(cajas: CajaCampo[], id: string, x: number, y: number): boolean {
  const propia = cajas.find((c) => c.id === id)
  const margen = 2
  return (
    !!propia &&
    cajas.some(
      (otra) =>
        otra.id !== id &&
        x + margen < otra.x + otra.ancho &&
        x + propia.ancho - margen > otra.x &&
        y + margen < otra.y + otra.alto &&
        y + propia.alto - margen > otra.y,
    )
  )
}

export interface Alineado {
  x: number
  y: number
  guiaX: number | null
  guiaY: number | null
}

/** Cerca de otro dato se pega a su borde, a su altura o a su centro, y dice qué línea guía mostrar */
export function alinear(
  cajas: CajaCampo[],
  id: string,
  x: number,
  y: number,
  umbral: number,
): Alineado {
  const alto = cajas.find((c) => c.id === id)?.alto ?? 0
  const resultado: Alineado = { x, y, guiaX: null, guiaY: null }
  let distanciaX = umbral
  let distanciaY = umbral
  for (const otra of cajas) {
    if (otra.id === id) {
      continue
    }
    for (const borde of [otra.x, otra.x + otra.ancho]) {
      if (Math.abs(x - borde) < distanciaX) {
        distanciaX = Math.abs(x - borde)
        resultado.x = borde
        resultado.guiaX = borde
      }
    }
    for (const opcion of [
      { y: otra.y, guia: otra.y },
      { y: otra.y + otra.alto / 2 - alto / 2, guia: otra.y + otra.alto / 2 },
    ]) {
      if (Math.abs(y - opcion.y) < distanciaY) {
        distanciaY = Math.abs(y - opcion.y)
        resultado.y = opcion.y
        resultado.guiaY = opcion.guia
      }
    }
  }
  return resultado
}

export interface BusquedaFirmas {
  empresa?: number
}

export function validarBusquedaFirmas(b: Record<string, unknown>): BusquedaFirmas {
  const id = Number(b.empresa)
  return { empresa: Number.isInteger(id) && id > 0 ? id : undefined }
}
