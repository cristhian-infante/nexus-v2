import { useRef } from 'react'
import { Upload } from 'lucide-react'
import { Button } from '@/components/ui/button'

/** Botón que elige PDF del equipo */
export function SubirPdf({
  subiendo,
  varios,
  alElegir,
}: {
  subiendo: boolean
  varios?: boolean
  alElegir: (archivos: File[]) => void
}) {
  const entrada = useRef<HTMLInputElement>(null)
  return (
    <>
      <Button
        type="button"
        variant="outline"
        size="sm"
        disabled={subiendo}
        onClick={() => entrada.current?.click()}
      >
        <Upload aria-hidden />
        {subiendo ? 'Subiendo…' : 'Subir PDF'}
      </Button>
      <input
        ref={entrada}
        type="file"
        accept="application/pdf,.pdf"
        multiple={varios}
        className="hidden"
        aria-label="Elegir PDF"
        onChange={(e) => {
          const archivos = Array.from(e.target.files ?? [])
          e.target.value = ''
          if (archivos.length) alElegir(archivos)
        }}
      />
    </>
  )
}
