import { useEffect, useRef, useState, type RefObject } from 'react'

/** QR de nuestras etiquetas y los códigos de fábrica: series (Code 128, 39 y 93), IMEI y Data Matrix */
const FORMATOS_NATIVOS = ['qr_code', 'code_128', 'code_39', 'code_93', 'data_matrix']
const MS_ENTRE_BUSQUEDAS = 120

/** El lector del navegador (Chrome y Android): TypeScript no lo trae */
interface LectorNativo {
  detect(fuente: HTMLVideoElement | HTMLCanvasElement): Promise<{ rawValue: string }[]>
}
type ConstructorLectorNativo = (new (opciones: { formats: string[] }) => LectorNativo) & {
  getSupportedFormats(): Promise<string[]>
}

/** El lector del navegador, o null donde no lo hay (iPhone) o no lee QR */
export async function lectorNativo(): Promise<LectorNativo | null> {
  const Nativo = (window as { BarcodeDetector?: ConstructorLectorNativo }).BarcodeDetector
  const soportados = (await Nativo?.getSupportedFormats().catch(() => [])) ?? []
  const formatos = FORMATOS_NATIVOS.filter((f) => soportados.includes(f))
  return Nativo && formatos.includes('qr_code') ? new Nativo({ formats: formatos }) : null
}

export async function lectorZxing() {
  const { BarcodeFormat, BrowserMultiFormatReader, DecodeHintType } = await import('@zxing/library')
  return new BrowserMultiFormatReader(
    new Map<number, unknown>([
      [
        DecodeHintType.POSSIBLE_FORMATS,
        [
          BarcodeFormat.QR_CODE,
          BarcodeFormat.CODE_128,
          BarcodeFormat.CODE_39,
          BarcodeFormat.CODE_93,
          BarcodeFormat.DATA_MATRIX,
        ],
      ],
      [DecodeHintType.TRY_HARDER, true],
    ]),
    MS_ENTRE_BUSQUEDAS,
  )
}

export type EstadoCamara = 'abriendo' | 'lista' | 'sinHttps' | 'bloqueada' | 'noHay' | 'ocupada'

const porError = (error: unknown): EstadoCamara => {
  const nombre = error instanceof Error ? error.name : ''
  if (nombre === 'NotAllowedError') return 'bloqueada'
  return nombre === 'NotFoundError' ? 'noHay' : 'ocupada'
}

/**
 * La cámara trasera leyendo códigos mientras el componente esté montado; al salir se apaga. Usa el lector del navegador
 * y, donde no lo hay (iPhone), zxing. Llama a `alLeer` con cada código visto, también si sigue siendo el mismo.
 * Con `encendida` en false se apaga sin desmontar nada.
 */
export function useCamara(
  video: RefObject<HTMLVideoElement | null>,
  alLeer: (t: string) => void,
  encendida = true,
) {
  const [estado, setEstado] = useState<EstadoCamara>('abriendo')
  /** null: la cámara no tiene linterna */
  const [linterna, setLinterna] = useState<boolean | null>(null)
  const [intento, setIntento] = useState(0)
  const pista = useRef<MediaStreamTrack | null>(null)
  const leer = useRef(alLeer)
  useEffect(() => {
    leer.current = alLeer
  })

  useEffect(() => {
    if (!encendida) return
    let activa = true
    let flujo: MediaStream | null = null
    let espera: ReturnType<typeof setTimeout> | undefined
    let detenerZxing: (() => void) | undefined

    const conNativo = (lector: LectorNativo, imagen: HTMLVideoElement) => {
      const buscar = async () => {
        if (!activa) return
        try {
          if (imagen.readyState >= 2) {
            for (const codigo of await lector.detect(imagen)) {
              if (activa) leer.current(codigo.rawValue)
            }
          }
        } catch {
          // Un cuadro que no se pudo analizar: se sigue con el próximo
        }
        espera = setTimeout(buscar, MS_ENTRE_BUSQUEDAS)
      }
      void buscar()
    }

    const conZxing = async (imagen: HTMLVideoElement, corriente: MediaStream) => {
      const lector = await lectorZxing()
      if (!activa) return
      detenerZxing = () => lector.reset()
      await lector.decodeFromStream(corriente, imagen, (resultado) => {
        const texto = resultado?.getText()
        if (texto && activa) leer.current(texto)
      })
    }

    const abrir = async () => {
      if (!navigator.mediaDevices?.getUserMedia) {
        setEstado('sinHttps')
        return
      }
      setEstado('abriendo')
      try {
        flujo = await navigator.mediaDevices.getUserMedia({
          // Buena resolución: los códigos de barras de fábrica son finos
          video: {
            facingMode: { ideal: 'environment' },
            width: { ideal: 1920 },
            height: { ideal: 1080 },
          },
          audio: false,
        })
        const imagen = video.current
        if (!activa || !imagen) {
          flujo.getTracks().forEach((t) => t.stop())
          return
        }
        pista.current = flujo.getVideoTracks()[0] ?? null
        const puede = (pista.current?.getCapabilities?.() ?? {}) as {
          focusMode?: string[]
          torch?: boolean
        }
        if (puede.focusMode?.includes('continuous')) {
          void pista.current
            ?.applyConstraints({
              advanced: [{ focusMode: 'continuous' } as MediaTrackConstraintSet],
            })
            .catch(() => undefined)
        }
        setLinterna(puede.torch ? false : null)

        const nativo = await lectorNativo()
        if (!activa) return
        setEstado('lista')
        if (nativo) {
          imagen.srcObject = flujo
          await imagen.play().catch(() => undefined)
          conNativo(nativo, imagen)
        } else {
          await conZxing(imagen, flujo)
        }
      } catch (error) {
        flujo?.getTracks().forEach((t) => t.stop())
        if (activa) setEstado(porError(error))
      }
    }
    void abrir()

    return () => {
      activa = false
      clearTimeout(espera)
      detenerZxing?.()
      flujo?.getTracks().forEach((t) => t.stop())
      pista.current = null
    }
  }, [video, intento, encendida])

  const alternarLinterna = async () => {
    const prender = !linterna
    try {
      await pista.current?.applyConstraints({
        advanced: [{ torch: prender } as MediaTrackConstraintSet],
      })
      setLinterna(prender)
    } catch {
      setLinterna(null)
    }
  }

  return { estado, linterna, alternarLinterna, reintentar: () => setIntento((n) => n + 1) }
}
