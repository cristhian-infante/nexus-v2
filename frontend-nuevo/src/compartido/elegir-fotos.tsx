import { useEffect, useId, useLayoutEffect, useRef, useState } from 'react'
import { Camera, ImagePlus } from 'lucide-react'
import { cn } from '@/lib/utils'
import { ACEPTA, problemaDeFoto } from './fotos'

/**
 * Zona para elegir fotos: arrastrarlas, pegarlas (Ctrl+V) o elegirlas; en el celular, además, abrir la cámara.
 * Entrega solo las que sirven y avisa de las que no.
 */
export function ElegirFotos({
  alElegir,
  alRechazar,
  deshabilitado,
  compacto,
}: {
  alElegir: (archivos: File[]) => void
  alRechazar: (motivo: string) => void
  deshabilitado?: boolean
  compacto?: boolean
}) {
  const id = useId()
  const [encima, setEncima] = useState(false)
  const camara = useRef<HTMLInputElement>(null)
  const recibir = useRef<(archivos: File[]) => void>(() => {})

  useLayoutEffect(() => {
    recibir.current = (archivos: File[]) => {
      if (deshabilitado || archivos.length === 0) {
        return
      }
      const problema = archivos.map(problemaDeFoto).find(Boolean)
      if (problema) {
        alRechazar(problema)
      }
      const buenas = archivos.filter((a) => !problemaDeFoto(a))
      if (buenas.length) {
        alElegir(buenas)
      }
    }
  })

  // Pegar una captura o una foto copiada (Ctrl+V) mientras la zona está a la vista
  useEffect(() => {
    const alPegar = (evento: ClipboardEvent) => {
      const archivos = Array.from(evento.clipboardData?.files ?? []).filter((a) =>
        a.type.startsWith('image/'),
      )
      if (archivos.length) {
        evento.preventDefault()
        recibir.current(archivos)
      }
    }
    window.addEventListener('paste', alPegar)
    return () => window.removeEventListener('paste', alPegar)
  }, [])

  const tomar = (entrada: HTMLInputElement) => {
    recibir.current(Array.from(entrada.files ?? []))
    entrada.value = ''
  }

  return (
    <div
      onDragOver={(e) => {
        e.preventDefault()
        setEncima(true)
      }}
      onDragLeave={() => setEncima(false)}
      onDrop={(e) => {
        e.preventDefault()
        setEncima(false)
        recibir.current(Array.from(e.dataTransfer.files))
      }}
      className={cn(
        'flex flex-col items-center gap-2 rounded-lg border-2 border-dashed text-center text-sm text-muted-foreground transition-colors',
        compacto ? 'p-3' : 'p-5',
        encima && 'border-primary bg-primary/5 text-foreground',
        deshabilitado && 'pointer-events-none opacity-60',
      )}
    >
      <ImagePlus className="size-5" aria-hidden />
      <p className="text-pretty">
        Arrastra fotos aquí, pégalas (Ctrl+V) o{' '}
        <label htmlFor={id} className="cursor-pointer font-medium text-primary hover:underline">
          elígelas
        </label>
      </p>
      <input
        id={id}
        type="file"
        multiple
        accept={ACEPTA}
        className="sr-only"
        onChange={(e) => tomar(e.currentTarget)}
      />
      {/* La cámara: en el celular abre la cámara trasera directamente */}
      <button
        type="button"
        className="inline-flex items-center gap-1.5 rounded-md border bg-background px-3 py-1.5 text-xs font-medium text-foreground sm:hidden"
        onClick={() => camara.current?.click()}
      >
        <Camera className="size-3.5" aria-hidden />
        Tomar foto
      </button>
      <input
        ref={camara}
        type="file"
        accept="image/*"
        capture="environment"
        className="sr-only"
        tabIndex={-1}
        aria-hidden
        onChange={(e) => tomar(e.currentTarget)}
      />
    </div>
  )
}
