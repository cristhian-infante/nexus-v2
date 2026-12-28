import { useRef, useState } from 'react'
import { Button } from '@/components/ui/button'
import { useCamara } from '@/compartido/camara'

/** Los códigos vistos por la cámara que se ofrecen: en una caja hay varios y la persona elige */
const CODIGOS_VISTOS = 4

const PROBLEMA_DE_CAMARA = {
  bloqueada: 'La cámara está bloqueada. Permítela para este sitio en los ajustes del navegador.',
  sinHttps: 'El navegador solo permite la cámara en direcciones https. Escribe el código.',
  noHay: 'No se encontró una cámara. Escribe el código.',
  ocupada: 'No se pudo abrir la cámara: puede que otra aplicación la esté usando.',
} as const

/** La cámara a la vista; en la caja hay varios códigos (serie, MAC, IMEI…), así que se toca el que corresponde */
export function CamaraDeCodigos({
  pide,
  alElegir,
}: {
  pide: string
  alElegir: (codigo: string) => void
}) {
  const video = useRef<HTMLVideoElement>(null)
  const [vistos, setVistos] = useState<string[]>([])
  const { estado } = useCamara(video, (leido) => {
    const codigo = leido.trim()
    if (codigo) setVistos((v) => (v.includes(codigo) ? v : [codigo, ...v].slice(0, CODIGOS_VISTOS)))
  })
  if (estado !== 'abriendo' && estado !== 'lista')
    return <p className="text-sm text-muted-foreground">{PROBLEMA_DE_CAMARA[estado]}</p>
  return (
    <div className="flex flex-col gap-2">
      <video
        ref={video}
        playsInline
        muted
        aria-hidden
        className="h-44 w-full rounded-lg bg-black object-cover"
      />
      <p className="text-sm text-muted-foreground">
        {vistos.length ? `Toca el que es: ${pide}` : 'Acerca el código de barras de la caja.'}
      </p>
      {vistos.length > 0 && (
        <div className="flex flex-wrap gap-2">
          {vistos.map((codigo) => (
            <Button
              key={codigo}
              type="button"
              variant="secondary"
              className="h-10 max-w-full font-mono"
              onClick={() => {
                setVistos((v) => v.filter((x) => x !== codigo))
                alElegir(codigo)
              }}
            >
              <span className="truncate">{codigo}</span>
            </Button>
          ))}
        </div>
      )}
    </div>
  )
}
