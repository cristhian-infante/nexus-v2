import { useEffect, useState } from 'react'
import { Search } from 'lucide-react'
import { InputGroup, InputGroupAddon, InputGroupInput } from '@/components/ui/input-group'
import { cn } from '@/lib/utils'

/* Piezas de las bandejas (tickets, solicitudes): lista con el detalle al lado */

export function Atajo({ teclas, texto }: { teclas: string[]; texto: string }) {
  return (
    <span className="inline-flex items-center gap-1">
      {teclas.map((t) => (
        <kbd
          key={t}
          className="rounded border bg-background px-1 font-mono text-[10px] text-muted-foreground"
        >
          {t}
        </kbd>
      ))}
      {texto}
    </span>
  )
}

/** Búsqueda con espera (no pide en cada tecla); un código ("TIC-0012", "SOL-0031") lo encuentra directo */
export function Buscador({
  ref,
  valor,
  alCambiar,
  etiqueta,
  ejemplo,
}: {
  ref: React.Ref<HTMLInputElement>
  valor: string
  alCambiar: (valor: string) => void
  /** Para lectores de pantalla: "Buscar tickets" */
  etiqueta: string
  /** El texto de ejemplo: "Buscar o ir a TIC-0012" */
  ejemplo: string
}) {
  const [texto, setTexto] = useState(valor)
  useEffect(() => {
    if (texto.trim() === valor) return
    const espera = setTimeout(() => alCambiar(texto.trim()), 300)
    return () => clearTimeout(espera)
  }, [texto]) // eslint-disable-line react-hooks/exhaustive-deps

  return (
    <InputGroup className="h-8 w-full sm:w-64">
      <InputGroupAddon>
        <Search aria-hidden />
      </InputGroupAddon>
      <InputGroupInput
        ref={ref}
        type="search"
        aria-label={etiqueta}
        placeholder={ejemplo}
        value={texto}
        onChange={(e) => setTexto(e.target.value)}
      />
      <InputGroupAddon align="inline-end" className={cn(texto && 'hidden')}>
        <kbd className="rounded border px-1 font-mono text-[10px] text-muted-foreground">/</kbd>
      </InputGroupAddon>
    </InputGroup>
  )
}
