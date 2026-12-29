import { hoyLocal, parteJson } from '@/compartido/formulario'

/** El informe técnico de una devolución por avería (formato OSFC-TI-FT-01), en su asignación */
export const apiInforme = (asignacionId: number) =>
  `/api/inventario/asignaciones/${asignacionId}/informe-tecnico`
export const apiSinInforme = (asignacionId: number) =>
  `/api/inventario/asignaciones/${asignacionId}/sin-informe-tecnico`

export interface DatosInforme {
  fecha: string | null
  /** null = las del modelo del equipo */
  caracteristicas: string | null
  resumen: string | null
  descripcion: string | null
  actividades: string[] | null
  actividadesOtro: string | null
  programas: string[] | null
  programasOtro: string | null
  softwareReciente: string | null
  ultimoUsoFecha: string | null
  ultimoUsoHora: string | null
}

export interface InformeGuardado {
  id: number
  origen: 'REDACTADO' | 'SUBIDO'
  fecha: string
  encargado: string | null
  /** Solo si se redactó aquí */
  datos: DatosInforme | null
  /** El redactado lo firma la persona; el PDF subido no (null) */
  validacion: 'PENDIENTE' | 'VALIDADO' | 'RECHAZADO' | null
  motivoRechazo: string | null
}

export interface CabeceraInforme {
  usuarioNombre: string | null
  usuarioDocumento: string | null
  tipo: string | null
  marca: string | null
  modelo: string | null
  serie: string | null
  caracteristicas: string | null
}

/** GET {asignacion}/informe-tecnico */
export interface VistaInforme {
  cabecera: CabeceraInforme
  informe: InformeGuardado | null
}

export const ACTIVIDADES: Record<string, string> = {
  TRABAJO: 'Trabajo de oficina',
  NAVEGACION: 'Navegación web',
  CORREO: 'Correo electrónico',
  JUEGOS: 'Juegos',
}
export const PROGRAMAS: Record<string, string> = {
  OFFICE: 'Microsoft Office',
  CHROME: 'Google Chrome',
  FIREFOX: 'Mozilla Firefox',
}

/** Lo que se está llenando: redactarlo o subir su PDF */
export interface Borrador {
  modo: 'REDACTAR' | 'SUBIR'
  archivo: File | null
  datos: DatosInforme
}

/** En blanco, o con lo ya redactado para corregirlo */
export function borradorDe(informe: InformeGuardado | null): Borrador {
  return {
    modo: informe?.origen === 'SUBIDO' ? 'SUBIR' : 'REDACTAR',
    archivo: null,
    datos: informe?.datos ?? {
      fecha: hoyLocal(),
      caracteristicas: null,
      resumen: 'Este informe técnico examina el equipo mencionado anteriormente.',
      descripcion: '',
      actividades: [],
      actividadesOtro: '',
      programas: [],
      programasOtro: '',
      softwareReciente: '',
      ultimoUsoFecha: '',
      ultimoUsoHora: '',
    },
  }
}

/** Pone el informe en el envío; devuelve el error si falta el PDF o el diagnóstico */
export function agregarInforme(
  envio: FormData,
  { modo, archivo, datos }: Borrador,
): Record<string, string> | null {
  if (modo === 'SUBIR') {
    if (!archivo) return { informePdf: 'Elige el PDF del informe.' }
    envio.append('informePdf', archivo)
    return null
  }
  if ((datos.descripcion ?? '').trim().length < 10) {
    return { informeDescripcion: 'Describe el problema y el diagnóstico.' }
  }
  // Lo que quedó vacío va como null
  const limpios = Object.entries(datos).map(([campo, valor]) => [
    campo,
    typeof valor === 'string' ? valor.trim() || null : valor,
  ])
  envio.append('informe', parteJson(Object.fromEntries(limpios)))
  return null
}

/** Lo que se puede hacer con el informe según cómo está el acta de devolución (igual que en el servidor) */
export function accionesDelInforme(
  estadoDelActa: string,
  {
    informe,
    falta,
    sinInforme,
  }: { informe: InformeGuardado | null; falta: boolean; sinInforme: boolean },
) {
  const firmada = estadoDelActa === 'APROBADO' || estadoDelActa === 'EN_REVISION'
  const anulada = estadoDelActa === 'ANULADO'
  // Con el acta firmada, el informe que la persona firmó (o el PDF) queda como está
  const porFirmar = informe?.validacion === 'PENDIENTE' || informe?.validacion === 'RECHAZADO'
  return {
    hacer: !anulada && !informe && (falta || (sinInforme && !firmada)),
    corregir: !anulada && !!informe && (!firmada || porFirmar),
    quitar: !anulada && !!informe && !firmada,
    seguirSin: !anulada && falta,
    volverAEsperar: !anulada && sinInforme && !firmada,
  }
}
