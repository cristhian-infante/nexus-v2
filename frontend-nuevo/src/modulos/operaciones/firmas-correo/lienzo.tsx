import { useEffect, type RefObject } from 'react'
import { useQuery } from '@tanstack/react-query'
import { toast } from 'sonner'
import {
  cargarRecursos,
  copiarPng,
  descargarPng,
  dibujarFirma,
  nombreDelArchivo,
  precargarIconos,
  type CajaCampo,
  type CampoFirma,
  type DatosFirma,
  type PlantillaFirma,
  type UbicacionFirma,
} from './firma'

/** El fondo de la plantilla con sus fuentes ya registradas (null: no tiene fondo) */
export function useFondo(plantilla: PlantillaFirma | null | undefined) {
  return useQuery({
    queryKey: [
      'firma-recursos',
      plantilla?.empresaId,
      plantilla?.fondoUrl,
      plantilla?.actualizadoEn,
      plantilla?.fuentes.map((f) => f.id).join(),
    ],
    queryFn: () => cargarRecursos(plantilla!),
    enabled: !!plantilla,
    staleTime: Infinity,
    retry: 1,
  })
}

/** La firma dibujada; se vuelve a dibujar con cada cambio */
export function LienzoDeFirma({
  ref,
  fondo,
  campos,
  datos,
  ubicaciones,
  limiteTexto,
  titulo,
  alDibujar,
}: {
  ref: RefObject<HTMLCanvasElement | null>
  fondo: HTMLImageElement
  campos: CampoFirma[]
  datos: DatosFirma | null
  ubicaciones: UbicacionFirma[]
  limiteTexto: number | null
  titulo: string
  /** Dónde quedó cada dato (para el editor) */
  alDibujar?: (cajas: CajaCampo[]) => void
}) {
  useEffect(() => {
    let vigente = true
    const dibujar = () => {
      if (!vigente || !ref.current) return
      // En dos pasos: con ?.( ) y sin alDibujar, el dibujo ni se haría
      const cajas = dibujarFirma(ref.current, fondo, campos, datos, ubicaciones, limiteTexto)
      alDibujar?.(cajas)
    }
    dibujar()
    // Los íconos llegan aparte, cada uno en su color: al tenerlos se dibuja con ellos
    void precargarIconos(campos).then(dibujar, dibujar)
    return () => {
      vigente = false
    }
  }, [ref, fondo, campos, datos, ubicaciones, limiteTexto, alDibujar])
  return <canvas ref={ref} role="img" aria-label={titulo} className="block h-auto w-full" />
}

async function conAviso(accion: Promise<void>, aviso: string) {
  try {
    await accion
    toast.success(aviso)
  } catch (e) {
    toast.error(
      e instanceof DOMException
        ? 'El navegador no dejó copiar la imagen: descárgala.'
        : e instanceof Error
          ? e.message
          : 'No se pudo armar la imagen.',
    )
  }
}

type Lienzo = HTMLCanvasElement | null
type Ancho = number | null | undefined

/** Descargar lo dibujado, del ancho con que se ve en el correo */
export const descargarFirma = (lienzo: Lienzo, datos: DatosFirma | null, ancho: Ancho) =>
  lienzo && conAviso(descargarPng(lienzo, nombreDelArchivo(datos), ancho), 'Firma descargada.')

/** Dejarla en el portapapeles, para pegarla en Outlook */
export const copiarFirma = (lienzo: Lienzo, ancho: Ancho) =>
  lienzo &&
  conAviso(copiarPng(lienzo, ancho), 'Imagen copiada: pégala en la firma de Outlook con Ctrl + V.')
