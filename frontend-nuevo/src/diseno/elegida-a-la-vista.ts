import { type RefObject, useEffect } from 'react'

const ELEGIDA = 'nav > [aria-current="page"], [role="tablist"] > [aria-selected="true"]'

/**
 * En el celular, las vistas van en una fila que se desliza: la elegida se lleva al centro cuando cambia, para que
 * siempre se vea cuál está puesta. Solo cuando cambia: si no, le movería la fila a quien la está deslizando.
 */
export function useElegidaALaVista(contenido: RefObject<HTMLElement | null>) {
  useEffect(() => {
    // Con el encabezado: algunas pantallas ponen ahí sus vistas
    const raiz = contenido.current?.parentElement
    if (!raiz) return
    const centradas = new WeakMap<Element, Element>()
    const centrar = () => {
      for (const elegida of raiz.querySelectorAll(ELEGIDA)) {
        const fila = elegida.parentElement!
        if (fila.scrollWidth <= fila.clientWidth || centradas.get(fila) === elegida) continue
        centradas.set(fila, elegida)
        const f = fila.getBoundingClientRect()
        const e = elegida.getBoundingClientRect()
        fila.scrollLeft += e.left - f.left - (f.width - e.width) / 2
      }
    }
    centrar()
    const observador = new MutationObserver(centrar)
    observador.observe(raiz, {
      subtree: true,
      childList: true,
      attributeFilter: ['aria-current', 'aria-selected'],
    })
    return () => observador.disconnect()
  }, [contenido])
}
