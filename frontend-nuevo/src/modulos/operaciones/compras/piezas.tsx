import { useRef } from 'react'
import { Upload } from 'lucide-react'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { normalizar } from '@/modulos/inventario/calidad/modelo'

const SUGERENCIAS = 6

/** El proveedor, con los ya usados a un clic (para no escribir el mismo de dos maneras) */
export function EntradaProveedor({
  id,
  valor,
  alCambiar,
  proveedores,
  invalido,
}: {
  id: string
  valor: string
  alCambiar: (valor: string) => void
  proveedores: string[]
  invalido?: boolean
}) {
  const buscado = normalizar(valor)
  const sugeridos = proveedores
    .filter((p) => normalizar(p).includes(buscado) && p !== valor.trim())
    .slice(0, SUGERENCIAS)
  return (
    <>
      <Input
        id={id}
        autoComplete="off"
        maxLength={255}
        value={valor}
        aria-invalid={invalido || undefined}
        onChange={(e) => alCambiar(e.target.value)}
      />
      {sugeridos.length > 0 && (
        <div className="flex flex-wrap gap-1" role="group" aria-label="Proveedores ya usados">
          {sugeridos.map((p) => (
            <button
              key={p}
              type="button"
              className="rounded-full border px-2.5 py-0.5 text-left text-xs text-muted-foreground hover:bg-muted hover:text-foreground"
              onClick={() => alCambiar(p)}
            >
              {p}
            </button>
          ))}
        </div>
      )}
    </>
  )
}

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
