import { useEffect, useRef, useState, type FormEvent } from 'react'
import { Dialog } from 'radix-ui'
import { CameraOff, Flashlight, FlashlightOff, Keyboard, X } from 'lucide-react'
import { Button } from '@/components/ui/button'
import { useCamara, type EstadoCamara } from '@/compartido/camara'
import { useVistaRapida } from '@/compartido/vista-rapida'
import { cn } from '@/lib/utils'
import { ErrorApi } from '@/nucleo/api'
import { buscarPorCodigo } from './buscar-codigo'

/** Un código que no es de ningún equipo no se vuelve a buscar en este tiempo, aunque siga frente a la cámara */
const MS_ENTRE_IGUALES = 4000
/** Lo que se ve el recuadro en verde antes de mostrar el equipo */
const MS_LEIDO = 450

const SIN_CAMARA: Partial<Record<EstadoCamara, { titulo: string; que: string }>> = {
  bloqueada: {
    titulo: 'La cámara está bloqueada',
    que: 'Permítela para este sitio en los ajustes del navegador, o escribe el código.',
  },
  sinHttps: {
    titulo: 'Aquí no se puede usar la cámara',
    que: 'El navegador solo la permite en direcciones https. Mientras tanto, escribe el código.',
  },
  noHay: { titulo: 'No se encontró una cámara', que: 'Escribe el código de la etiqueta.' },
  ocupada: {
    titulo: 'No se pudo abrir la cámara',
    que: 'Puede que otra aplicación la esté usando. Ciérrala y reintenta, o escribe el código.',
  },
}

/** Escanear la etiqueta (o la serie o el IMEI de fábrica) de un equipo: lo muestra en su vista rápida */
export function Escaner({ abierto, alCerrar }: { abierto: boolean; alCerrar: () => void }) {
  return (
    <Dialog.Root open={abierto} onOpenChange={(a) => !a && alCerrar()}>
      <Dialog.Portal>
        <Dialog.Content
          aria-describedby={undefined}
          // Con el teclado cerrado al abrir: el foco va al panel, no al primer botón
          onOpenAutoFocus={(e) => e.preventDefault()}
          className="fixed inset-0 z-50 flex flex-col overflow-hidden bg-[#10151d] text-white outline-none data-open:animate-in data-open:fade-in-0"
        >
          <Lectura alCerrar={alCerrar} />
        </Dialog.Content>
      </Dialog.Portal>
    </Dialog.Root>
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

  const camara = useCamara(video, (leido) => {
    if (Date.now() - (vistos.current.get(leido.trim()) ?? 0) > MS_ENTRE_IGUALES) void buscar(leido)
  })
  const problema = SIN_CAMARA[camara.estado]

  const enviar = (evento: FormEvent) => {
    evento.preventDefault()
    void buscar(codigo)
  }

  return (
    <>
      <video
        ref={video}
        playsInline
        muted
        aria-hidden
        className={cn('absolute inset-0 size-full object-cover', problema && 'hidden')}
      />
      <header className="relative flex items-center bg-[#10151d]/70 pt-[env(safe-area-inset-top)] pr-2 pl-4">
        <Dialog.Title className="flex-1 py-4 text-base font-semibold">Escanear equipo</Dialog.Title>
        <button
          type="button"
          aria-label="Cerrar el escáner"
          onClick={alCerrar}
          className="grid size-11 place-items-center rounded-lg outline-none hover:bg-white/10 focus-visible:ring-2 focus-visible:ring-white"
        >
          <X className="size-5" aria-hidden />
        </button>
      </header>

      <div className="relative flex min-h-0 flex-1 flex-col items-center justify-center gap-5 p-6 text-center">
        {problema ? (
          <div className="flex max-w-72 flex-col items-center gap-2">
            <CameraOff className="size-7 text-white/80" aria-hidden />
            <p className="font-semibold">{problema.titulo}</p>
            <p className="text-sm text-pretty text-white/80">{problema.que}</p>
          </div>
        ) : (
          !escribiendo && (
            <div
              aria-hidden
              className={cn(
                'aspect-square w-[min(68vw,17rem)] rounded-2xl border-3 shadow-[0_0_0_100vmax_rgb(8_12_20/0.45)] transition-colors',
                aviso?.tipo === 'leido'
                  ? 'border-[#4fd18b]'
                  : aviso
                    ? 'border-[#f2b75c]'
                    : 'border-white',
              )}
            />
          )
        )}
        <p
          role="status"
          className={cn(
            'relative min-h-11 max-w-80 text-sm text-pretty',
            aviso && 'rounded-lg bg-[#10151d]/80 px-3 py-2',
          )}
        >
          {aviso?.tipo === 'leido' ? (
            <>
              <b className="font-semibold">{aviso.texto}</b> encontrado
            </>
          ) : aviso?.tipo === 'nada' ? (
            <>
              No hay ningún equipo con el código{' '}
              <b className="font-semibold break-all">{aviso.texto}</b>. Prueba con otro.
            </>
          ) : aviso ? (
            aviso.texto
          ) : problema || escribiendo ? null : camara.estado === 'abriendo' ? (
            'Abriendo la cámara…'
          ) : (
            'Apunta al QR de la etiqueta, o al código de barras de la serie o el IMEI'
          )}
        </p>
      </div>

      <footer className="relative flex flex-col gap-2.5 bg-[#10151d]/70 p-4 pb-[calc(1rem+env(safe-area-inset-bottom))]">
        {escribiendo ? (
          <form onSubmit={enviar} className="flex gap-2">
            <input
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
              className="h-11 min-w-0 flex-1 rounded-lg border border-white/40 bg-white px-3 text-base text-[#152238] outline-none placeholder:text-[#5b6b84] focus-visible:ring-2 focus-visible:ring-white"
            />
            <Button type="submit" className="h-11" disabled={!codigo.trim() || buscando}>
              {buscando ? 'Buscando…' : 'Buscar'}
            </Button>
          </form>
        ) : (
          <>
            {problema && camara.estado !== 'sinHttps' && (
              <BotonOscuro onClick={camara.reintentar}>Reintentar</BotonOscuro>
            )}
            {camara.linterna !== null && !problema && (
              <BotonOscuro
                aria-pressed={camara.linterna}
                onClick={() => void camara.alternarLinterna()}
              >
                {camara.linterna ? (
                  <FlashlightOff className="size-5" aria-hidden />
                ) : (
                  <Flashlight className="size-5" aria-hidden />
                )}
                {camara.linterna ? 'Apagar la linterna' : 'Linterna'}
              </BotonOscuro>
            )}
            <BotonOscuro
              onClick={() => {
                setAviso(null)
                setEscribiendo(true)
              }}
            >
              <Keyboard className="size-5" aria-hidden />
              Escribir el código
            </BotonOscuro>
          </>
        )}
      </footer>
    </>
  )
}

const BotonOscuro = (props: React.ComponentProps<'button'>) => (
  <button
    type="button"
    {...props}
    className="flex h-11 items-center justify-center gap-2 rounded-lg border border-white/45 bg-[#10151d]/50 text-sm font-medium outline-none hover:bg-white/10 focus-visible:ring-2 focus-visible:ring-white"
  />
)
