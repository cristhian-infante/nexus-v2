import { useEffect, useRef, useState, type FormEvent } from 'react'
import {
  ArrowLeft,
  CameraOff,
  Flashlight,
  FlashlightOff,
  ImageIcon,
  Keyboard,
  X,
} from 'lucide-react'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { Sheet, SheetContent, SheetTitle } from '@/components/ui/sheet'
import { useCamara, type EstadoCamara } from '@/compartido/camara'
import { leerImagen } from '@/compartido/leer-imagen'
import { useVistaRapida } from '@/compartido/vista-rapida'
import { cn } from '@/lib/utils'
import { ErrorApi } from '@/nucleo/api'
import { buscarPorCodigo } from './buscar-codigo'

/** Un código que no es de ningún equipo no se vuelve a buscar en este tiempo, aunque siga frente a la cámara */
const MS_ENTRE_IGUALES = 4000
/** Lo que se ve el recuadro en verde antes de mostrar el equipo */
const MS_LEIDO = 450
/** Cuánto hay que bajar el dedo desde la cabecera para cerrar */
const PX_PARA_CERRAR = 60

const SIN_CAMARA: Partial<Record<EstadoCamara, { titulo: string; que: string }>> = {
  bloqueada: {
    titulo: 'La cámara está bloqueada',
    que: 'Permítela en los ajustes del navegador, escribe el código o usa una foto.',
  },
  sinHttps: {
    titulo: 'Aquí no se puede usar la cámara',
    que: 'El navegador solo la permite en direcciones https. Escribe el código o usa una foto.',
  },
  noHay: { titulo: 'No se encontró una cámara', que: 'Escribe el código o usa una foto.' },
  ocupada: {
    titulo: 'No se pudo abrir la cámara',
    que: 'Puede que otra aplicación la esté usando. Ciérrala y reintenta, o escribe el código.',
  },
}

/**
 * Escanear la etiqueta (o la serie o el IMEI de fábrica) de un equipo: lo muestra en su vista rápida. Un panel que sube
 * desde abajo, con la cámara en un recuadro.
 */
export function Escaner({ abierto, alCerrar }: { abierto: boolean; alCerrar: () => void }) {
  return (
    <Sheet open={abierto} onOpenChange={(a) => !a && alCerrar()}>
      <SheetContent
        side="bottom"
        showCloseButton={false}
        aria-describedby={undefined}
        // Que el foco vaya al panel y no al primer botón
        onOpenAutoFocus={(evento) => {
          evento.preventDefault()
          ;(evento.currentTarget as HTMLElement).focus()
        }}
        className="mx-auto max-h-[94dvh] max-w-md gap-0 overflow-y-auto overscroll-contain rounded-t-3xl p-4 pt-0 pb-[calc(1rem+env(safe-area-inset-bottom))] outline-none"
      >
        <Lectura alCerrar={alCerrar} />
      </SheetContent>
    </Sheet>
  )
}

type Aviso = { tipo: 'leido' | 'nada' | 'error'; texto: string } | null

function Lectura({ alCerrar }: { alCerrar: () => void }) {
  const { abrir } = useVistaRapida()
  const video = useRef<HTMLVideoElement>(null)
  const [aviso, setAviso] = useState<Aviso>(null)
  const [escribiendo, setEscribiendo] = useState(false)
  const [codigo, setCodigo] = useState('')
  const [buscando, setBuscando] = useState(false)
  const [leyendoFoto, setLeyendoFoto] = useState(false)
  const foto = useRef<HTMLInputElement>(null)
  const inicioDelGesto = useRef(0)
  const ocupado = useRef(false)
  const vistos = useRef(new Map<string, number>())
  const cierre = useRef<ReturnType<typeof setTimeout>>(undefined)
  const montado = useRef(true)
  useEffect(() => {
    montado.current = true
    return () => {
      montado.current = false
      clearTimeout(cierre.current)
    }
  }, [])

  const buscar = async (leido: string) => {
    const texto = leido.trim()
    if (!texto || ocupado.current) return
    ocupado.current = true
    setBuscando(true)
    let encontrado = false
    try {
      const etiqueta = await buscarPorCodigo(texto)
      if (!montado.current) return
      if (etiqueta) {
        encontrado = true
        navigator.vibrate?.(60)
        setAviso({ tipo: 'leido', texto: etiqueta })
        cierre.current = setTimeout(() => {
          alCerrar()
          abrir('equipo', etiqueta, { escaneado: true })
        }, MS_LEIDO)
      } else {
        setAviso({ tipo: 'nada', texto })
      }
    } catch (error) {
      if (montado.current) setAviso({ tipo: 'error', texto: ErrorApi.desde(error).message })
    } finally {
      vistos.current.set(texto, Date.now())
      setBuscando(false)
      // Encontrado: ya no se lee nada más
      ocupado.current = encontrado
    }
  }

  const buscarEnFoto = async (archivo: File) => {
    if (ocupado.current) return
    ocupado.current = true
    setAviso(null)
    setLeyendoFoto(true)
    let leido: string | null = null
    try {
      leido = await leerImagen(archivo)
      if (montado.current && !leido) {
        setAviso({
          tipo: 'error',
          texto: 'No se ve ningún código en la foto. Prueba con una más cerca y nítida.',
        })
      }
    } catch {
      if (montado.current) setAviso({ tipo: 'error', texto: 'No se pudo abrir esa imagen.' })
    } finally {
      ocupado.current = false
      setLeyendoFoto(false)
    }
    if (leido && montado.current) await buscar(leido)
  }

  const camara = useCamara(
    video,
    (leido) => {
      if (Date.now() - (vistos.current.get(leido.trim()) ?? 0) > MS_ENTRE_IGUALES)
        void buscar(leido)
    },
    // Al escribir se oculta y se apaga
    !escribiendo,
  )
  const problema = SIN_CAMARA[camara.estado]

  const enviar = (evento: FormEvent) => {
    evento.preventDefault()
    void buscar(codigo)
  }

  const color =
    aviso?.tipo === 'leido' ? 'border-[#4fd18b]' : aviso ? 'border-[#f2b75c]' : 'border-[#5b9bff]'
  const mensaje = leyendoFoto ? (
    'Leyendo la foto…'
  ) : aviso?.tipo === 'leido' ? (
    <>
      <b className="font-semibold">{aviso.texto}</b> encontrado
    </>
  ) : aviso?.tipo === 'nada' ? (
    <>
      Ningún equipo tiene el código <b className="font-semibold break-all">{aviso.texto}</b>. Prueba
      con otro.
    </>
  ) : (
    aviso?.texto
  )
  const enPausa = !!aviso || camara.estado === 'abriendo'

  return (
    <>
      <header
        className="touch-none"
        onTouchStart={(e) => {
          inicioDelGesto.current = e.touches[0].clientY
        }}
        onTouchEnd={(e) => {
          if (e.changedTouches[0].clientY - inicioDelGesto.current > PX_PARA_CERRAR) alCerrar()
        }}
      >
        <span aria-hidden className="mx-auto mt-2.5 block h-1 w-10 rounded-full bg-foreground/20" />
        <div className="flex items-center justify-between py-2">
          <SheetTitle className="text-lg font-semibold">Escanear equipo</SheetTitle>
          <Button
            variant="secondary"
            aria-label="Cerrar el escáner"
            onClick={alCerrar}
            className="size-11 rounded-full"
          >
            <X className="size-5" aria-hidden />
          </Button>
        </div>
      </header>

      {!escribiendo && (
        <div className="relative h-[min(88vw,22rem,58dvh)] shrink-0 overflow-hidden rounded-3xl bg-[#141b27] text-white">
          <video
            ref={video}
            playsInline
            muted
            aria-hidden
            className={cn('absolute inset-0 size-full object-cover', problema && 'hidden')}
          />
          {problema ? (
            <div className="absolute inset-0 flex flex-col items-center justify-center gap-2 overflow-y-auto p-5 text-center">
              <CameraOff className="size-7 shrink-0 text-white/80" aria-hidden />
              <p className="font-semibold">{problema.titulo}</p>
              {!aviso && !leyendoFoto && (
                <p className="max-w-72 text-sm text-pretty text-white/80">{problema.que}</p>
              )}
            </div>
          ) : (
            <div
              aria-hidden
              className="absolute top-9 bottom-18 left-1/2 aspect-square -translate-x-1/2 *:absolute *:transition-colors"
            >
              {ESQUINAS.map((esquina) => (
                <span key={esquina} className={cn('size-8', esquina, color)} />
              ))}
              {!enPausa && (
                <span className="inset-x-3 top-0 h-full animate-[escaner-linea_2.2s_ease-in-out_infinite_alternate] border-t-2 border-[#5b9bff] motion-reduce:animate-none" />
              )}
            </div>
          )}
          {camara.linterna !== null && !problema && (
            <button
              type="button"
              aria-label="Linterna"
              aria-pressed={camara.linterna}
              onClick={() => void camara.alternarLinterna()}
              className="absolute top-3 right-3 grid size-11 place-items-center rounded-full bg-black/45 outline-none focus-visible:ring-2 focus-visible:ring-white aria-pressed:bg-white aria-pressed:text-[#152238]"
            >
              {camara.linterna ? (
                <FlashlightOff className="size-5" aria-hidden />
              ) : (
                <Flashlight className="size-5" aria-hidden />
              )}
            </button>
          )}
          <div className="absolute inset-x-3 bottom-3 flex justify-center">
            <p
              role="status"
              className={cn(
                'max-w-full rounded-2xl px-3 py-1.5 text-center text-sm text-pretty',
                (!problema || aviso || leyendoFoto) && 'bg-black/60',
              )}
            >
              {mensaje ??
                (problema
                  ? null
                  : camara.estado === 'abriendo'
                    ? 'Abriendo la cámara…'
                    : 'Apunta al QR o al código de barras')}
            </p>
          </div>
        </div>
      )}

      {problema && camara.estado !== 'sinHttps' && !escribiendo && (
        <Button className="mt-3 h-12 rounded-full" onClick={camara.reintentar}>
          Reintentar
        </Button>
      )}
      {escribiendo ? (
        <form onSubmit={enviar} className="flex flex-wrap gap-2 pt-1">
          <Button
            type="button"
            variant="secondary"
            aria-label="Volver"
            className="size-12 shrink-0 rounded-full"
            onClick={() => {
              setAviso(null)
              setEscribiendo(false)
            }}
          >
            <ArrowLeft className="size-5" aria-hidden />
          </Button>
          <Input
            autoFocus
            value={codigo}
            onChange={(e) => {
              setCodigo(e.target.value)
              setAviso(null)
            }}
            aria-label="Etiqueta, serie o IMEI"
            placeholder="Etiqueta, serie o IMEI"
            autoCapitalize="characters"
            autoComplete="off"
            autoCorrect="off"
            spellCheck={false}
            enterKeyHint="search"
            className="h-12 min-w-0 flex-1 rounded-full px-4 text-base"
          />
          <Button
            type="submit"
            className="h-12 rounded-full px-5"
            disabled={!codigo.trim() || buscando}
          >
            {buscando ? 'Buscando…' : 'Buscar'}
          </Button>
          <p
            role="status"
            className={cn(
              'min-h-10 w-full px-1 pt-1 text-sm text-pretty',
              !aviso && 'text-muted-foreground',
            )}
          >
            {mensaje ?? 'La etiqueta está pegada en el equipo; la serie y el IMEI, en su caja.'}
          </p>
        </form>
      ) : (
        <div className="mt-3 grid grid-cols-2 gap-2.5">
          <Button
            variant="secondary"
            className="h-12 rounded-full"
            onClick={() => {
              setAviso(null)
              setEscribiendo(true)
            }}
          >
            <Keyboard className="size-5" aria-hidden />
            Escribir código
          </Button>
          <Button
            variant="secondary"
            className="h-12 rounded-full"
            disabled={leyendoFoto}
            onClick={() => foto.current?.click()}
          >
            <ImageIcon className="size-5" aria-hidden />
            Usar una foto
          </Button>
        </div>
      )}
      <input
        ref={foto}
        type="file"
        accept="image/*"
        aria-label="Foto con el código"
        hidden
        onChange={(e) => {
          const archivo = e.target.files?.[0]
          // Que se pueda elegir otra vez la misma
          e.target.value = ''
          if (archivo) void buscarEnFoto(archivo)
        }}
      />
    </>
  )
}

const ESQUINAS = [
  'top-0 left-0 rounded-tl-2xl border-t-3 border-l-3',
  'top-0 right-0 rounded-tr-2xl border-t-3 border-r-3',
  'bottom-0 left-0 rounded-bl-2xl border-b-3 border-l-3',
  'right-0 bottom-0 rounded-br-2xl border-r-3 border-b-3',
]
