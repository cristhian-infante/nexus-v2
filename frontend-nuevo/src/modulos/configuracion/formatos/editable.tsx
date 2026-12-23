import { useLayoutEffect, useRef } from 'react'
import { cn } from '@/lib/utils'
import { aHtml, aTexto, escapar } from './texto'

/**
 * Un texto que se escribe directamente en la hoja. Mientras se escribe manda el navegador; solo se vuelve a dibujar si el
 * texto cambió por otro lado (deshacer, mover el bloque…), para no perder el cursor.
 *
 * @param nombres los datos que se pueden insertar; sin ellos es texto simple
 */
export function TextoEditable({
  etiqueta,
  valor,
  nombres,
  alEscribir,
  alDarEnter,
  className,
}: {
  etiqueta: string
  valor: string
  nombres?: Record<string, string>
  alEscribir: (texto: string) => void
  /** En los textos de una línea: qué hace Enter */
  alDarEnter?: () => void
  className?: string
}) {
  const caja = useRef<HTMLSpanElement>(null)
  const escrito = useRef<string | null>(null)

  useLayoutEffect(() => {
    if (!caja.current || escrito.current === valor) return
    caja.current.innerHTML = nombres ? aHtml(valor, nombres) : escapar(valor)
    escrito.current = valor
  }, [valor, nombres])

  return (
    <span
      ref={caja}
      role="textbox"
      tabIndex={0}
      aria-label={etiqueta}
      aria-multiline={!!nombres}
      contentEditable
      spellCheck
      data-con-datos={nombres ? '' : undefined}
      className={cn(
        'block min-h-[1.2em] cursor-text whitespace-pre-wrap outline-none empty:before:text-slate-400 empty:before:content-["Escribe_aquí"]',
        '[&_[data-dato]]:rounded [&_[data-dato]]:bg-sky-100 [&_[data-dato]]:px-1 [&_[data-dato]]:whitespace-nowrap [&_[data-dato]]:text-sky-900',
        className,
      )}
      onInput={(e) => {
        const texto = nombres
          ? aTexto(e.currentTarget)
          : (e.currentTarget.textContent ?? '').replace(/\u00a0/g, ' ')
        // El navegador deja un salto suelto al borrar todo: así vuelve a verse "Escribe aquí"
        if (!texto.trim() && !e.currentTarget.textContent) e.currentTarget.innerHTML = ''
        escrito.current = texto === '\n' ? '' : texto
        alEscribir(escrito.current)
      }}
      onKeyDown={(e) => {
        if (e.key !== 'Enter' || e.nativeEvent.isComposing) return
        e.preventDefault()
        if (nombres) document.execCommand('insertLineBreak')
        else alDarEnter?.()
      }}
      onPaste={(e) => {
        e.preventDefault()
        const texto = e.clipboardData.getData('text/plain')
        document.execCommand('insertText', false, nombres ? texto : texto.replace(/\s+/g, ' '))
      }}
    />
  )
}
